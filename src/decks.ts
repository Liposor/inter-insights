import { calculateNps, isChoice, orderedQuestions, readAnswers, scoreKinds } from './domain';
import type { StoredResponse } from './domain';
import { loadResponses, token } from './repository';
import type { Version } from './repository';

export const blockKinds = { title: 'Título', text: 'Texto', metrics: 'Indicadores', chart: 'Gráfico', table: 'Tabela', image: 'Imagem', quote: 'Depoimento' } as const;
export const layoutNames = { cover: 'Capa', content: 'Texto', metrics: 'Indicadores', chart: 'Gráfico', comparison: 'Comparação', table: 'Tabela', image: 'Fotografia e texto', quote: 'Depoimento', closing: 'Encerramento', blank: 'Em branco' } as const;
export const themes = {
  alvinegro: { label: 'Alvinegro', bg: '111216', text: 'F5F5F5', accent: 'DEBD86', panel: '20242D' },
  editorial: { label: 'Editorial claro', bg: 'F4F2ED', text: '111216', accent: '295996', panel: 'FFFFFF' },
  estadio: { label: 'Azul noturno', bg: '102031', text: 'F1F8FF', accent: '69CCEA', panel: '1B334A' }
} as const;
export type Theme = keyof typeof themes;
export type Layout = keyof typeof layoutNames;
export type BlockKind = keyof typeof blockKinds;
export type Block = {
  id: string; kind: BlockKind; x: number; y: number; w: number; h: number; text: string;
  size: number; align: 'left' | 'center' | 'right'; color: string;
  source: string; style: 'bar' | 'column' | 'line'; image: string;
};
export type Slide = { id: string; name: string; background: string; blocks: Block[] };
export type Deck = { title: string; theme: Theme; surveyId: string; versionId: string; channel: string; slides: Slide[] };
export type DeckSummary = Deck & { id: string; updatedAt: number };
export type DeckData = { version: Version; rows: NonNullable<ReturnType<typeof readAnswers>>[]; raw: StoredResponse[]; channels: string[]; limited: boolean };

export const block = (kind: BlockKind, settings: Partial<Block> = {}): Block => ({
  id: token(), kind, x: 7, y: 30, w: 86, h: 50, text: '', size: kind === 'title' ? 44 : 20, align: 'left', color: '',
  source: 'channels', style: 'bar', image: 'crest', ...settings
});

export function makeSlide(layout: Layout, name: string = layoutNames[layout], content = ''): Slide {
  const title = (text = name) => block('title', { y: 8, h: 15, text });
  const blocks: Record<Layout, () => Block[]> = {
    cover: () => [block('image', { x: 7, y: 10, w: 12, h: 24 }), block('title', { y: 37, h: 27, w: 86, text: name, size: 53 }), block('text', { y: 71, h: 14, text: content || 'Internacional de Limeira' })],
    content: () => [title(), block('text', { y: 29, h: 58, text: content || 'Adicione os pontos principais aqui.' })],
    metrics: () => [title(), block('metrics', { y: 35, h: 36 }), block('text', { y: 83, h: 10, text: content, size: 14 })],
    chart: () => [title(), block('chart', { y: 26, h: 65 })],
    comparison: () => [title(), block('text', { y: 25, w: 42, h: 8, text: 'Por canal', size: 17 }),
      block('text', { x: 51, y: 25, w: 42, h: 8, text: 'Evolução diária', size: 17 }),
      block('chart', { y: 36, w: 42, h: 54 }), block('chart', { x: 51, y: 36, w: 42, h: 54, source: 'dates', style: 'line' })],
    table: () => [title(), block('table', { y: 28, h: 61 })],
    image: () => [title(), block('image', { x: 7, y: 27, w: 47, h: 63, image: 'limeirao' }), block('text', { x: 58, y: 32, w: 35, h: 58, text: content || 'Descreva a imagem e o contexto.' })],
    quote: () => [title(), block('quote', { y: 31, x: 12, w: 76, h: 47, size: 31, text: content || 'Insira um depoimento autorizado.' })],
    closing: () => [block('image', { x: 45, y: 16, w: 10, h: 24 }), block('title', { y: 48, h: 22, text: name, align: 'center' }), block('text', { y: 74, h: 13, text: content || 'Internacional de Limeira', align: 'center' })],
    blank: () => []
  };
  return { id: token(), name: name.slice(0, 100), background: '', blocks: blocks[layout]() };
}

export function emptyDeck(): Deck {
  return { title: 'Apresentação sem título', theme: 'alvinegro', surveyId: '', versionId: '', channel: '', slides: [makeSlide('cover', 'Apresentação sem título')] };
}
export function generatedSlides(version: Version) {
  const question = chartQuestions(version)[0];
  const questionSlide = question && makeSlide('chart', question.title);
  if (questionSlide) questionSlide.blocks[1] = { ...questionSlide.blocks[1], source: 'q:' + question.id };
  return [
    makeSlide('cover', version.title), makeSlide('content', 'Objetivo', version.description),
    makeSlide('content', 'Metodologia', 'Pesquisa voluntária. A apresentação usa as respostas válidas da versão e do canal selecionados.'),
    makeSlide('metrics', 'Indicadores principais'), makeSlide('comparison', 'Participação e evolução'),
    ...(questionSlide ? [questionSlide] : []), makeSlide('table', 'Resumo por canal'),
    makeSlide('content', 'Limitações', 'A participação foi voluntária. Interprete os resultados considerando o tamanho e a composição da amostra.'),
    makeSlide('closing', 'Conclusões e próximos passos', 'Registre as ações acordadas a partir dos resultados.')
  ];
}
export const chartQuestions = (version: Version) => orderedQuestions(version).filter(question =>
  (isChoice(question.kind) && !['other','consent'].includes(question.kind)) || scoreKinds.includes(question.kind));

export async function deckData(surveyId: string, version: Version): Promise<DeckData> {
  const raw: StoredResponse[] = [];
  const rows: DeckData['rows'] = [];
  let result = await loadResponses(surveyId, version.id);
  const questions = orderedQuestions(version);
  for (let page = 0; page < 10; page++) {
    for (const entry of result.rows) {
      const answers = readAnswers(entry, questions);
      if (answers) { raw.push(entry); rows.push(answers); }
    }
    if (!result.cursor || page === 9) break;
    result = await loadResponses(surveyId, version.id, result.cursor);
  }
  return { version, rows, raw, channels: [...new Set(raw.map(row => row.channel))], limited: !!result.cursor };
}
export function dataset(deck: Deck, data?: DeckData) {
  const indexes = (data?.raw ?? []).flatMap((row, i) => !deck.channel || row.channel === deck.channel ? [i] : []);
  const nps = data?.version.questions.find(question => question.kind === 'nps');
  const scores = nps && data ? indexes.map(i => data.rows[i][nps.id]).filter(value => typeof value === 'number') : [];
  const seconds = data && indexes.length ? Math.round(indexes.reduce((sum, index) => sum + data.raw[index].durationMs, 0) / indexes.length / 1000) : 0;
  const metrics = [['Respostas válidas', String(indexes.length)], ['Tempo médio', indexes.length ? seconds + ' s' : '—'], ['NPS', String(calculateNps(scores) ?? '—')]];
  return {
    metrics,
    series(source: string): [string, number][] {
      const counts = new Map<string, number>();
      const add = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!data) return [];
      const dateLabels = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
      const question = chartQuestions(data.version).find(question => source === 'q:' + question.id);
      for (const index of source === 'dates' ? [...indexes].reverse() : indexes) {
        const row = data.raw[index];
        if (source === 'dates') add(dateLabels.format(row.date));
        else if (source === 'channels') add(row.channel);
        else if (question) {
          const answer = data.rows[index][question.id];
          if (Array.isArray(answer)) answer.forEach(add);
          else if (typeof answer === 'string' || typeof answer === 'number') add(String(answer));
        }
      }
      const items = [...counts.entries()];
      return source === 'dates' ? items.slice(-12) : items.sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0],'pt-BR')).slice(0,12);
    }
  };
}

export function readLocalImage(id: string) {
  return imageStore('readonly', store => store.get(id)).then(value => typeof value === 'string' ? value : undefined);
}
export const saveLocalImage = (id: string, image: string) => imageStore('readwrite', store => store.put(image, id));

async function imageStore(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('inter-insights-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('images');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('images', mode);
      const request = action(transaction.objectStore('images'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  } finally { db.close(); }
}
