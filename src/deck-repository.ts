import { collection, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db, orgId } from './firebase';
import { token } from './repository';
import type { Deck, DeckSummary } from './decks';

const path = () => collection(db, 'orgs', orgId, 'decks');
export async function presentationList() {
  const data = await getDocsFromServer(query(path(), orderBy('updatedAt','desc'), limit(60)));
  return data.docs.map(item => ({
    id: item.id, title: item.data().title as string, updatedAt: item.data().updatedAt.toMillis() as number, count: item.data().slides.length as number
  }));
}
export async function loadDeck(id: string): Promise<DeckSummary> {
  const data = await getDocFromServer(doc(path(), id));
  if (!data.exists()) throw new Error('Apresentação não encontrada.');
  return { ...(data.data() as Deck), id, updatedAt: data.data().updatedAt.toMillis() };
}
export async function saveDeck(value: Deck, existing?: DeckSummary) {
  const { title, theme, surveyId, versionId, channel, slides } = value;
  if (!title.trim() || title.length > 100 || !slides.length || slides.length > 30 || slides.some(slide => slide.blocks.length > 15) ||
      new TextEncoder().encode(JSON.stringify(slides)).length > 450_000) throw new Error('Confira o título e o tamanho da apresentação.');
  const reference = doc(path(), existing?.id ?? token());
  await runTransaction(db, async tx => {
    if (existing) {
      const current = await tx.get(reference);
      if (!current.exists() || current.data().updatedAt.toMillis() !== existing.updatedAt)
        throw new Error('A apresentação mudou em outra sessão. Reabra a versão salva antes de continuar.');
    }
    tx.set(reference, { title: title.trim(), theme, surveyId, versionId, channel, slides, updatedAt: serverTimestamp() });
  });
  return reference.id;
}
