import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, serverTimestamp, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

const id = () => randomUUID().replaceAll('-', '');
const org = 'qa-' + id().slice(0, 8);
const survey = 'arena';
const active = id(), expired = id(), revoked = id(), report = id();
const definition = {
  title: 'Teste de regras', description: '', mode: 'classic',
  questions: [{ id: 'nota', title: 'Nota', kind: 'nps', required: true, options: [], condition: null }],
  questionIds: ['nota']
};
let env;
let guest, author, viewer, other;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-inter-insights',
    firestore: { host: '127.0.0.1', port: 8080, rules: await readFile('firestore.rules', 'utf8') }
  });
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const batch = writeBatch(db);
    const now = Timestamp.fromMillis(Date.now() - 2500);
    const future = Timestamp.fromMillis(Date.now() + 3600000);
    batch.set(doc(db,'orgs',org,'members','autor'), { role: 'editor', name: 'Editor', updatedAt: now });
    batch.set(doc(db,'orgs',org,'members','leitor'), { role: 'viewer', name: 'Leitor', updatedAt: now });
    batch.set(doc(db,'orgs',org,'surveys',survey), { ...definition, status:'active', createdAt:now, updatedAt:now, createdBy:'autor' });
    batch.set(doc(db,'orgs',org,'surveys',survey,'versions','v1'), { ...definition, publishedAt:now });
    for (const [key, expiration, revokedValue] of [[active,future,false],[expired,now,false],[revoked,future,true]]) {
      batch.set(doc(db,'publicLinks',key), { ...definition, orgId:org, surveyId:survey, versionId:'v1', channel:'teste', startsAt:now, expiresAt:expiration, revoked:revokedValue });
    }
    batch.set(doc(db,'reportLinks',report), { orgId:org, surveyId:survey, versionId:'v1', title:definition.title, count:5,
      averageSeconds:12, nps:null, startsAt:now, expiresAt:future, revoked:false });
    await batch.commit();
  });
  guest = env.authenticatedContext('respondente', { firebase:{ sign_in_provider:'anonymous' } }).firestore();
  author = env.authenticatedContext('autor', { firebase:{ sign_in_provider:'password' } }).firestore();
  viewer = env.authenticatedContext('leitor', { firebase:{ sign_in_provider:'password' } }).firestore();
  other = env.unauthenticatedContext().firestore();
});
after(async () => { await env?.cleanup(); });

test('prazo, reabertura e lixeira controlam o link e a resposta já iniciada', async () => {
  const sid = id(), lid = id(), path = ['orgs',org,'surveys',sid];
  const root = doc(author,...path);
  await setDoc(root,{ ...definition,status:'draft',createdBy:'autor',createdAt:serverTimestamp(),updatedAt:serverTimestamp() });
  const update = fields => updateDoc(root,{ ...fields,updatedAt:serverTimestamp() });
  await update({status:'active',goal:2});
  await setDoc(doc(author,...path,'versions','v1'),{...definition,publishedAt:serverTimestamp()});
  await setDoc(doc(author,'publicLinks',lid),{...definition,orgId:org,surveyId:sid,versionId:'v1',channel:'arena',
    startsAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+600000),revoked:false});
  const link = doc(other,'publicLinks',lid);
  await assertSucceeds(getDoc(link));
  async function respond() {
    const batch = writeBatch(guest);
    batch.set(doc(guest,...path,'responses','respondente'),{linkId:lid,versionId:'v1',channel:'arena',submittedAt:serverTimestamp(),durationMs:1000,payload:'{"nota":9}',answerIds:['nota']});
    batch.set(doc(guest,...path,'receipts','respondente'),{linkId:lid,submittedAt:serverTimestamp()});
    return batch.commit();
  }
  await update({closesAt:Timestamp.fromMillis(Date.now()-1000)});
  await assertFails(getDoc(link)); await assertFails(respond());
  await update({closesAt:Timestamp.fromMillis(Date.now()+600000)});
  await assertSucceeds(getDoc(link));
  await update({status:'closed'}); await assertFails(getDoc(link));
  await update({status:'active'}); await assertSucceeds(respond());
  await assertFails(deleteDoc(root)); await update({bin:'trash'}); await assertFails(getDoc(link));
  await update({bin:'live'}); await assertSucceeds(getDoc(link));
  await update({bin:'trash'}); await update({bin:'purging'});
  await assertFails(update({bin:'live'}));
  for (const kind of ['versions','responses','receipts']) {
    const docs = await getDocs(collection(author,...path,kind)); assert.equal(docs.size,1);
    await assertSucceeds(deleteDoc(docs.docs[0].ref));
  }
  await assertSucceeds(deleteDoc(doc(author,'publicLinks',lid))); await assertSucceeds(deleteDoc(root));
});

test('o público só pode abrir links vigentes conhecidos e não enumera pesquisas', async () => {
  await assertSucceeds(getDoc(doc(other,'publicLinks',active)));
  await assertFails(getDoc(doc(other,'publicLinks',expired)));
  await assertFails(getDoc(doc(other,'publicLinks',revoked)));
  await assertFails(getDocs(collection(other,'publicLinks')));
  await assertFails(getDoc(doc(other,'orgs',org,'surveys',survey)));
});
test('resposta e recibo exigem escrita atômica e a identidade anônima não pode duplicar ou ler as respostas', async () => {
  const parent = ['orgs',org,'surveys',survey];
  await assertFails(setDoc(doc(guest,...parent,'receipts','respondente'), { linkId:active, submittedAt:serverTimestamp() }));
  async function submit(linkId, payload = '{"nota":10}', answerIds = ['nota']) {
    const batch = writeBatch(guest);
    batch.set(doc(guest,...parent,'responses','respondente'), { linkId, versionId:'v1', channel:'teste', submittedAt:serverTimestamp(), durationMs:2000, payload, answerIds });
    batch.set(doc(guest,...parent,'receipts','respondente'), { linkId, submittedAt:serverTimestamp() });
    return batch.commit();
  }
  await assertFails(submit(expired));
  await assertFails(submit(revoked));
  await assertFails(submit(active, '{"nota":10}', ['outro']));
  await assertSucceeds(submit(active));
  await assertSucceeds(getDoc(doc(guest,...parent,'receipts','respondente')));
  await assertFails(getDoc(doc(guest,...parent,'responses','respondente')));
  await assertFails(submit(active));
  await assertSucceeds(getDoc(doc(viewer,...parent,'responses','respondente')));
});
test('leitor não altera pesquisa, editor não promove permissões e revogar bloqueia acesso público', async () => {
  await assertFails(updateDoc(doc(viewer,'orgs',org,'surveys',survey), { status:'paused', updatedAt:serverTimestamp() }));
  await assertFails(setDoc(doc(author,'orgs',org,'members','outra-conta'), { role:'admin', name:'Terceiro', updatedAt:serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(author,'publicLinks',active), { revoked:true }));
  await assertFails(getDoc(doc(other,'publicLinks',active)));
});
test('relatório público expõe apenas o documento agregado conhecido', async () => {
  await assertSucceeds(getDoc(doc(other,'reportLinks',report)));
  await assertFails(getDocs(collection(other,'reportLinks')));
  await assertFails(updateDoc(doc(author,'reportLinks',report), { revoked:true }));
});
test('apresentações ficam restritas à equipe e exigem perfil de edição', async () => {
  const key = ['orgs', org, 'decks', id()];
  const slide = { id: id(), name: 'Capa', background: '', blocks: [] };
  const draft = { title:'Apresentação de teste', theme:'alvinegro', surveyId:'', versionId:'', channel:'', slides:[slide], updatedAt:serverTimestamp() };
  await assertFails(setDoc(doc(viewer, ...key), draft));
  await assertSucceeds(setDoc(doc(author, ...key), draft));
  await assertSucceeds(getDoc(doc(viewer, ...key)));
  await assertFails(getDoc(doc(other, ...key)));
  await assertFails(setDoc(doc(author, ...key), { ...draft, file: 'arquivo' }));
});
test('link público mantém a imagem e as opções da versão publicada', async () => {
  const versionId = id();
  const reference = doc(author, 'orgs', org, 'surveys', survey, 'versions', versionId);
  const cover = { src: 'limeirao', alt: 'Arquibancada' };
  const customized = { ...definition, cover, opening: true, showProgress: false, finalMessage: 'Obrigado.' };
  await assertSucceeds(setDoc(reference, { ...customized, publishedAt:serverTimestamp() }));
  const link = { ...customized, orgId:org, surveyId:survey, versionId, channel:'Teste',
    startsAt:serverTimestamp(), expiresAt:Timestamp.fromMillis(Date.now() + 3600000), revoked:false };
  await assertFails(setDoc(doc(author, 'publicLinks', id()), { ...link, cover: { ...cover, src:'editorial' } }));
  await assertFails(setDoc(doc(author, 'publicLinks', id()), { ...link, cover: { ...cover, src:'data:image/png;base64,aaa' } }));
  await assertSucceeds(setDoc(doc(author, 'publicLinks', id()), link));
});
