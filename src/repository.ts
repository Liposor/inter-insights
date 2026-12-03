import { signInAnonymously } from 'firebase/auth';
import {
  Timestamp, collection, doc, getCountFromServer, getDocFromServer, getDocsFromServer, limit,
  orderBy, query, runTransaction, serverTimestamp, startAfter, updateDoc, where, writeBatch, setDoc, deleteDoc
} from 'firebase/firestore';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { db, orgId, respondentFirebase } from './firebase';
import { validateSurvey } from './domain';
import type { Answers, Role, StoredResponse, SurveyContent } from './domain';

export type SurveyStatus = 'draft' | 'active' | 'paused' | 'closed' | 'archived';
type Bin = 'live' | 'trash' | 'purging';
export type Survey = SurveyContent & { id: string; status: SurveyStatus; updatedAt: number; goal: number; closesAt: number; folder: string; bin: Bin };
export type Version = SurveyContent & { id: string; publishedAt: number };
export type Member = { id: string; name: string; role: Role };
type LinkTime = { startsAt: Timestamp; expiresAt: Timestamp; revoked: boolean };
export type PublicLink = SurveyContent & LinkTime & { id: string; orgId: string; surveyId: string; versionId: string; channel: string };
export type ReportLink = LinkTime & {
  id: string; orgId: string; surveyId: string; versionId: string; title: string; count: number; averageSeconds: number; nps: number | null;
};
export const statusNames = { draft: 'Rascunho', active: 'Ativa', paused: 'Pausada', closed: 'Encerrada', archived: 'Arquivada' };
export const effectiveStatus = (s: Survey): SurveyStatus => s.status === 'active' && s.closesAt > 0 && s.closesAt <= Date.now() ? 'closed' : s.status;
export const roleNames = { admin: 'Administrador', editor: 'Editor', analyst: 'Analista', viewer: 'Leitor' };
export const token = () => crypto.randomUUID().replaceAll('-', '');

const surveysPath = () => collection(db, 'orgs', orgId, 'surveys');
const surveyRef = (id: string) => doc(surveysPath(), id);
const versionCollection = (id: string) => collection(surveyRef(id), 'versions');
const memberCollection = () => collection(db, 'orgs', orgId, 'members');
const millis = (timestamp: Timestamp | undefined) => timestamp?.toMillis() ?? 0;
const timeFields = (days: number) => ({
  startsAt: serverTimestamp(),
  expiresAt: Timestamp.fromMillis(Date.now() + days * 86400000),
  revoked: false
});

function content(snapshot: DocumentData): SurveyContent {
  const { title, description, mode, questions, cover, sections, finalMessage, opening, showProgress } = snapshot;
  return { title, description, mode, questions, ...(cover ? { cover } : {}), ...(sections ? { sections } : {}),
    ...(finalMessage ? { finalMessage } : {}), ...(typeof opening === 'boolean' ? { opening } : {}),
    ...(typeof showProgress === 'boolean' ? { showProgress } : {}) };
}

export async function membership(uid: string) {
  const result = await getDocFromServer(doc(memberCollection(), uid));
  return result.exists() ? ({ id: uid, ...result.data() } as Member) : null;
}

function readSurvey(id: string, data: DocumentData): Survey {
  return { id, ...content(data), status: data.status, updatedAt: millis(data.updatedAt), goal: data.goal ?? 0,
    closesAt: millis(data.closesAt), folder: data.folder ?? '', bin: data.bin ?? 'live' };
}
export async function surveys() {
  const result = await getDocsFromServer(query(surveysPath(), orderBy('updatedAt', 'desc')));
  return result.docs.map(item => readSurvey(item.id, item.data()));
}

export async function fetchSurvey(id: string) {
  const item = await getDocFromServer(surveyRef(id));
  if (!item.exists() || (item.data().bin ?? 'live') !== 'live') throw new Error('Pesquisa indisponível. Consulte a lixeira.');
  return readSurvey(item.id, item.data());
}

export async function saveSurvey(value: SurveyContent, uid: string, previous?: Survey) {
  const error = validateSurvey(value, false);
  if (error) throw new Error(error);
  const clean = { ...content(value), title: value.title.trim(), description: value.description.trim(), questionIds: value.questions.map(q => q.id) };
  if (!previous) {
    const reference = surveyRef(token());
    await setDoc(reference, { ...clean, status: 'draft', createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return reference.id;
  }
  await runTransaction(db, async transaction => {
    const reference = surveyRef(previous.id);
    const original = await transaction.get(reference);
    if (!original.exists() || millis(original.data().updatedAt) !== previous.updatedAt) {
      throw new Error('A pesquisa foi alterada em outra sessão. Recarregue antes de salvar.');
    }
    const { goal = 0, closesAt = null, folder = '', bin = 'live' } = original.data();
    if (bin !== 'live') throw new Error('Restaure a pesquisa antes de editar.');
    transaction.set(reference, { ...clean, goal, closesAt, folder, bin, createdAt: original.data().createdAt, createdBy: original.data().createdBy,
      status: original.data().status, updatedAt: serverTimestamp() });
  });
  return previous.id;
}

export async function changeStatus(id: string, status: SurveyStatus) {
  const survey = await fetchSurvey(id);
  await updateSettings(survey, { status, ...(status === 'active' && survey.closesAt <= Date.now() ? { closesAt: 0 } : {}) });
}

export async function updateSettings(survey: Survey, fields: Partial<Pick<Survey,'goal'|'closesAt'|'folder'|'status'|'bin'>>) {
  const ref = surveyRef(survey.id);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists() || millis(snap.data().updatedAt) !== survey.updatedAt) throw new Error('A pesquisa mudou. Reabra as configurações para atualizar os dados.');
    tx.update(ref, { ...fields, ...(fields.closesAt !== undefined ? { closesAt: fields.closesAt ? Timestamp.fromMillis(fields.closesAt) : null } : {}), updatedAt: serverTimestamp() });
  });
}
const folderCollection = () => collection(db, 'orgs', orgId, 'folders');
export async function folders() {
  const result = await getDocsFromServer(query(folderCollection(), orderBy('name')));
  return result.docs.map(d => ({ id: d.id, name: String(d.data().name) }));
}
export async function createFolder(name: string) {
  const id = token();
  await setDoc(doc(folderCollection(), id), { name: name.trim() });
  return id;
}
export async function purgeSurvey(survey: Survey) {
  if (survey.bin === 'live') throw new Error('Mova a pesquisa para a lixeira primeiro.');
  const parent = surveyRef(survey.id);
  const exists = await runTransaction(db, async tx => {
    const current = await tx.get(parent);
    if (!current.exists()) return false;
    if (current.data().bin === 'purging') return true;
    if (current.data().bin !== 'trash' || millis(current.data().updatedAt) !== survey.updatedAt) throw new Error('A pesquisa mudou. Reabra a lixeira para verificar.');
    tx.update(parent,{bin:'purging',updatedAt:serverTimestamp()});
    return true;
  });
  if (!exists) return;
  const sources = [
    ...['publicLinks','reportLinks'].map(kind => query(collection(db, kind), where('orgId','==',orgId), where('surveyId','==',survey.id))),
    ...['versions','responses','receipts'].map(kind => collection(parent, kind))
  ];
  for (const source of sources) {
    for (;;) {
      const page = await getDocsFromServer(query(source, limit(200)));
      if (page.empty) break;
      const batch = writeBatch(db);
      page.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(parent);
}

export async function publishSurvey(id: string, channel: string, days: number, publishedVersionId?: string) {
  const versionId = publishedVersionId || token();
  const linkId = token();
  const versionRef = doc(versionCollection(id), versionId);
  await runTransaction(db, async transaction => {
    const source = await transaction.get(surveyRef(id));
    if (!source.exists()) throw new Error('Pesquisa não encontrada.');
    if (source.data().status === 'archived') throw new Error('Restaure a pesquisa antes de publicar.');
    if ((source.data().bin ?? 'live') !== 'live' || ['closed','paused'].includes(source.data().status) ||
        (source.data().closesAt && millis(source.data().closesAt) <= Date.now())) throw new Error('Reabra a pesquisa ou adie o encerramento antes de publicar.');
    const selected = publishedVersionId ? await transaction.get(versionRef) : source;
    if (!selected.exists()) throw new Error('Versão publicada não encontrada.');
    const definition = content(selected.data());
    const error = validateSurvey(definition);
    if (error) throw new Error(error);
    const snapshot = { ...definition, questionIds: definition.questions.map(q => q.id) };
    if (!publishedVersionId) transaction.set(versionRef, { ...snapshot, publishedAt: serverTimestamp() });
    transaction.set(doc(db, 'publicLinks', linkId), {
      ...snapshot, ...timeFields(days), orgId, surveyId: id, versionId, channel: channel.trim()
    });
    transaction.update(surveyRef(id), { status: 'active', updatedAt: serverTimestamp() });
  });
  return linkId;
}

export async function versions(id: string): Promise<Version[]> {
  const result = await getDocsFromServer(query(versionCollection(id), orderBy('publishedAt', 'desc')));
  return result.docs.map(item => ({ id: item.id, ...content(item.data()), publishedAt: millis(item.data().publishedAt) }));
}
export async function recordVersion(survey: Survey) {
  const version = doc(versionCollection(survey.id),token());
  await runTransaction(db, async tx => {
    const current = await tx.get(surveyRef(survey.id));
    if (!current.exists() || millis(current.data().updatedAt) !== survey.updatedAt || (current.data().bin ?? 'live') !== 'live')
      throw new Error('Reabra a pesquisa para registrar a versão atual.');
    const definition = content(current.data());
    const issue = validateSurvey(definition);
    if (issue) throw new Error(issue);
    tx.set(version,{ ...definition, questionIds:definition.questions.map(q => q.id), publishedAt:serverTimestamp() });
  });
}

export async function listLinks<T extends PublicLink | ReportLink>(kind: 'publicLinks' | 'reportLinks', surveyId?: string): Promise<T[]> {
  const constraints = [where('orgId', '==', orgId), ...(surveyId ? [where('surveyId', '==', surveyId)] : []), limit(150)];
  const result = await getDocsFromServer(query(collection(db, kind), ...constraints));
  return result.docs.map(item => ({ id: item.id, ...item.data() } as T)).sort((a, b) => b.startsAt.toMillis() - a.startsAt.toMillis());
}
export const revokeLink = (kind: 'publicLinks' | 'reportLinks', id: string) => updateDoc(doc(db, kind, id), { revoked: true });

export async function publicSurvey(id: string): Promise<PublicLink> {
  const result = await getDocFromServer(doc(respondentFirebase().db, 'publicLinks', id));
  if (!result.exists()) throw new Error('Pesquisa indisponível.');
  return { id, ...result.data() } as PublicLink;
}

export async function submitResponse(link: PublicLink, answers: Answers, durationMs: number) {
  const payload = JSON.stringify(answers);
  if (payload.length > 12000) throw new Error('A resposta excede o limite de tamanho. Reduza os textos e tente novamente.');
  const { auth, db } = respondentFirebase();
  await auth.authStateReady();
  const person = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const parent = doc(db, 'orgs', link.orgId, 'surveys', link.surveyId);
  const receipt = doc(collection(parent, 'receipts'), person.uid);
  if ((await getDocFromServer(receipt)).exists()) return 'existing';
  const batch = writeBatch(db);
  batch.set(doc(collection(parent, 'responses'), person.uid), {
    linkId: link.id, versionId: link.versionId, channel: link.channel, submittedAt: serverTimestamp(),
    durationMs: Math.max(0, Math.min(durationMs, 86400000)), payload, answerIds: Object.keys(answers)
  });
  batch.set(receipt, { linkId: link.id, submittedAt: serverTimestamp() });
  try {
    await batch.commit();
    return 'sent';
  } catch (error) {
    if ((await getDocFromServer(receipt).catch(() => undefined))?.exists()) return 'existing';
    if ((error as {code?: string}).code === 'permission-denied') {
      try { await publicSurvey(link.id); }
      catch (check) {
        if ((check as {code?: string}).code === 'permission-denied') throw new Error('A coleta foi encerrada ou este link foi desativado. A resposta não foi enviada.');
      }
    }
    throw error;
  }
}

export async function countResponses(id: string) {
  return (await getCountFromServer(collection(surveyRef(id), 'responses'))).data().count;
}

export async function loadResponses(surveyId: string, versionId: string, cursor?: QueryDocumentSnapshot<DocumentData>) {
  const constraints = [where('versionId', '==', versionId), orderBy('submittedAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(100)];
  const result = await getDocsFromServer(query(collection(surveyRef(surveyId), 'responses'), ...constraints));
  const rows: StoredResponse[] = result.docs.map(item => {
    const data = item.data();
    return { id: item.id, versionId: data.versionId, channel: data.channel, date: millis(data.submittedAt), durationMs: data.durationMs, payload: data.payload };
  });
  return { rows, cursor: result.docs.length === 100 ? result.docs.at(-1) : undefined };
}

export async function publishReport(surveyId: string, version: Version, metrics: Pick<ReportLink, 'count' | 'averageSeconds' | 'nps'>, days: number) {
  const id = token();
  await setDoc(doc(db, 'reportLinks', id), { orgId, surveyId, versionId: version.id, title: version.title, ...metrics, ...timeFields(days) });
  return id;
}

export async function publicReport(id: string) {
  const result = await getDocFromServer(doc(respondentFirebase().db, 'reportLinks', id));
  if (!result.exists()) throw new Error('Relatório indisponível.');
  return { id, ...result.data() } as ReportLink;
}

export async function members() {
  const result = await getDocsFromServer(query(memberCollection(), orderBy('name'), limit(150)));
  return result.docs.map(item => ({ id: item.id, ...item.data() } as Member));
}
export const saveMember = (uid: string, name: string, role: Role) => setDoc(doc(memberCollection(), uid), { name, role, updatedAt: serverTimestamp() });
export const removeMember = (uid: string) => deleteDoc(doc(memberCollection(), uid));
