import { dataChoices, manyChoices, questionKinds, withOptions, withRange, withRows } from './catalog.ts';
import type { QuestionKind } from './catalog.ts';
export { questionGroups, questionKinds, withOptions, withRange, withRows } from './catalog.ts';
export type { QuestionKind } from './catalog.ts';

export type Cell = string | number | string[];
export type Answer = Cell | Record<string, Cell>;
export type Answers = Record<string, Answer>;
export type Role = 'admin' | 'editor' | 'analyst' | 'viewer';
export type SurveyMode = 'conversational' | 'classic' | 'sections';
export type Cover = { src: string; alt: string };
export type Section = { id: string; title: string; description: string };
export type Question = {
  id: string; title: string; kind: QuestionKind; required: boolean; options: string[];
  condition: { questionId: string; answer: string } | null;
  section?: string; help?: string; placeholder?: string; rows?: string[];
  min?: number; max?: number; selectionMin?: number; selectionMax?: number; total?: number;
  lowLabel?: string; highLabel?: string; errorText?: string; shuffle?: boolean;
};
export type SurveyContent = {
  title: string; description: string; mode: SurveyMode; questions: Question[];
  cover?: Cover; sections?: Section[]; finalMessage?: string; opening?: boolean; showProgress?: boolean;
};
export type StoredResponse = { id: string; versionId: string; channel: string; date: number; durationMs: number; payload: string };

export const isChoice = (kind: QuestionKind) => dataChoices.includes(kind);
export const isMany = (kind: QuestionKind) => manyChoices.includes(kind);
export const isCrossChoice = (kind: QuestionKind) => isChoice(kind) && !isMany(kind) && kind !== 'consent' && kind !== 'other';
export const isRecord = (value: Answer | undefined): value is Record<string, Cell> => typeof value === 'object' && value !== null && !Array.isArray(value);

const fixedOptions: Partial<Record<QuestionKind, string[]>> = {
  yesno: ['Sim', 'Não'], toggle: ['Sim', 'Não'], consent: ['Concordo'],
  likert: ['Discordo totalmente', 'Discordo', 'Neutro', 'Concordo', 'Concordo totalmente'],
  frequency: ['Nunca', 'Raramente', 'Às vezes', 'Frequentemente', 'Sempre'],
  importance: ['Sem importância', 'Pouco importante', 'Moderada', 'Importante', 'Essencial']
};
export const optionsFor = (question: Question) => fixedOptions[question.kind] ?? question.options;
export function rangeFor(question: Question) {
  const defaults: Partial<Record<QuestionKind, [number, number]>> = {
    nps: [0, 10], thumbs: [0, 1], probability: [0, 10], ces: [1, 7], semantic: [-3, 3], stapel: [-5, 5],
    analog: [0, 100], agreement: [0, 100], percent: [0, 100], slider: [0, 10], range: [0, 100],
    number: [-1e12, 1e12], currency: [0, 1e12], estimate: [0, 1e12]
  };
  const [min, max] = defaults[question.kind] ?? [1, 5];
  return [question.min ?? min, question.max ?? max];
}
export const scoreKinds: QuestionKind[] = ['rating','stars','emoji','thumbs','slider','hearts','nps','csat','ces','semantic','probability','stapel','analog','agreement'];
export const numericInputs: QuestionKind[] = ['number','currency','percent','estimate'];
export const canCondition = (kind: QuestionKind) => isChoice(kind) && !['other','consent'].includes(kind);
export const imageLibrary = {
  limeirao: 'Arquibancada alvinegra',
  editorial: 'Retrato editorial do Leão'
} as const;
export function validImage(src: string, hosts?: string[]) {
  if (Object.hasOwn(imageLibrary, src) || /^\/media\/[a-f0-9]{32}\.(webp|png|jpg)$/.test(src)) return true;
  try {
    const url = new URL(src);
    return src.length <= 450 && url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (!hosts || hosts.some(host => url.hostname === host));
  } catch { return false; }
}
export function orderedQuestions(survey: SurveyContent) {
  if (survey.mode !== 'sections') return survey.questions;
  const groups = ['', ...(survey.sections ?? []).map(section => section.id)];
  return groups.flatMap(id => survey.questions.filter(question => (question.section ?? '') === id));
}
export function visibleQuestions(questions: Question[], answers: Answers) {
  const visible: Question[] = [];
  for (const question of questions) {
    if (question.condition) {
      const { questionId, answer } = question.condition;
      const actual = answers[questionId];
      if (!visible.some(previous => previous.id === questionId) ||
          !(Array.isArray(actual) ? actual.includes(answer) : actual === answer)) continue;
    }
    visible.push(question);
  }
  return visible;
}

const validLabels = (items: string[], min = 2, max = 20) => Array.isArray(items) && items.length >= min && items.length <= max &&
  items.every(item => typeof item === 'string' && item.trim() && item.length <= 80) && new Set(items).size === items.length;
const validKey = (id: string) => /^[a-z0-9]{1,36}$/.test(id);
const integer = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const validDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
};

export function validateSurvey(survey: SurveyContent, publishing = true) {
  if (!survey.title.trim() || survey.title.length > 100) return 'Informe um título com até 100 caracteres.';
  if (survey.description.length > 1200) return 'A descrição aceita até 1.200 caracteres.';
  if (survey.finalMessage && survey.finalMessage.length > 400) return 'A mensagem final aceita até 400 caracteres.';
  if (survey.cover && (!validImage(survey.cover.src) || !survey.cover.alt.trim() || survey.cover.alt.length > 160)) return 'Escolha uma imagem válida e escreva seu texto alternativo.';
  if (survey.questions.length > 30 || (publishing && !survey.questions.length)) return 'A pesquisa deve ter de 1 a 30 perguntas.';
  const sections = new Set<string>();
  for (const section of survey.sections ?? []) {
    if (!validKey(section.id) || sections.has(section.id) || !section.title.trim() || section.title.length > 80 ||
        section.description.length > 400 || sections.size >= 12) return 'Crie até 12 seções com títulos de até 80 caracteres.';
    sections.add(section.id);
  }

  const seen = new Map<string, Question>();
  for (const [i, question] of orderedQuestions(survey).entries()) {
    const label = `Pergunta ${i + 1}`;
    if (!validKey(question.id) || seen.has(question.id)) return `${label}: identificador inválido.`;
    if (!question.title.trim() || question.title.length > 200) return `${label}: escreva um título com até 200 caracteres.`;
    if (!Object.hasOwn(questionKinds, question.kind)) return `${label}: tipo indisponível.`;
    if (withOptions.includes(question.kind) && !validLabels(question.options, 2, question.kind === 'pair' ? 2 : 20)) return `${label}: confira a quantidade de opções, os nomes e as duplicatas.`;
    if (withRows.includes(question.kind) && !validLabels(question.rows ?? [], 1, 12)) return `${label}: cadastre de 1 a 12 linhas ou campos distintos.`;
    if (withRange.includes(question.kind)) {
      const [min, max] = rangeFor(question);
      if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max || Math.abs(min) > 1e12 || Math.abs(max) > 1e12)
        return `${label}: o limite mínimo deve ser menor que o máximo.`;
    }
    if (isMany(question.kind)) {
      const min = selectionMin(question), max = selectionMax(question);
      if (!integer(min, 0, question.options.length) || !integer(max, 1, question.options.length) || min > max)
        return `${label}: ajuste os limites de seleção ao número de alternativas.`;
    }
    if (question.kind === 'points' && !integer(question.total ?? 100, 1, 10000)) return `${label}: informe um total de 1 a 10.000 pontos.`;
    if (question.condition) {
      const parent = seen.get(question.condition.questionId);
      if (!parent || !canCondition(parent.kind) || !optionsFor(parent).includes(question.condition.answer))
        return `${label}: a condição precisa usar uma opção de uma pergunta anterior na ordem de exibição.`;
    }
    seen.set(question.id, question);
  }
  if (seen.size !== survey.questions.length) return 'Há perguntas vinculadas a uma seção que não existe.';
  return null;
}

export const selectionMin = (q: Question) => q.selectionMin ?? (q.required ? 1 : 0);
export const selectionMax = (q: Question) => q.selectionMax ?? (q.kind === 'top' ? Math.min(3, q.options.length) : q.options.length);

function recordValid(question: Question, value: Answer) {
  if (!isRecord(value)) return false;
  const pairs = Object.entries(value);
  const labels = question.kind === 'points' ? optionsFor(question) : question.rows ?? [];
  const rows = new Set(labels.map((_, index) => String(index)));
  if (!pairs.length || pairs.some(([key]) => !rows.has(key))) return false;
  if ((question.required || question.kind === 'points') && pairs.length !== rows.size) return false;
  if (question.kind === 'points') return pairs.every(([, item]) => integer(item, 0, question.total ?? 100)) &&
    pairs.reduce((count, [, item]) => count + Number(item), 0) === (question.total ?? 100);
  if (question.kind === 'matrix') return pairs.every(([, item]) => typeof item === 'string' && optionsFor(question).includes(item));
  if (question.kind === 'matrixChecks') return pairs.every(([, item]) => Array.isArray(item) && !!item.length &&
    new Set(item).size === item.length && item.every(option => optionsFor(question).includes(option)));
  return pairs.every(([, item]) => typeof item === 'string' && !!item.trim() && item.length <= 200);
}

export function emptyAnswer(value: Answer | undefined) {
  return value === undefined || (typeof value === 'string' && !value.trim()) ||
    (Array.isArray(value) && !value.length) || (isRecord(value) && !Object.keys(value).length);
}

export function validateAnswer(q: Question, value: Answer | undefined): string | null {
  const error = validateValue(q, value);
  return error ? q.errorText?.trim() || error : null;
}

function validateValue(q: Question, value: Answer | undefined): string | null {
  if (emptyAnswer(value)) return q.required ? 'Responda a esta pergunta.' : null;
  if (value === undefined || value === null) return 'Informe uma resposta válida.';
  const kind = q.kind;
  const options = optionsFor(q);
  if (isMany(kind)) return Array.isArray(value) && value.every(item => options.includes(item)) &&
    value.length === new Set(value).size && value.length >= selectionMin(q) && value.length <= selectionMax(q) ? null :
    `Selecione de ${selectionMin(q)} a ${selectionMax(q)} alternativas válidas.`;
  if (kind === 'other') return typeof value === 'string' && (options.includes(value) || (/^Outro: .{1,160}$/u.test(value) && !!value.slice(7).trim())) ? null : 'Selecione uma opção ou preencha Outros.';
  if (isChoice(kind)) return typeof value === 'string' && options.includes(value) ? null : 'Selecione uma alternativa válida.';
  if (numericInputs.includes(kind) || scoreKinds.includes(kind)) {
    const [min, max] = rangeFor(q);
    const continuous = [...numericInputs, 'analog', 'agreement'].includes(kind);
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max &&
      (continuous || Number.isInteger(value) || kind === 'slider') && (kind !== 'stapel' || value !== 0) ? null : `Informe um número entre ${min} e ${max}.`;
  }
  if (withRows.includes(kind) || kind === 'points') return recordValid(q, value) ? null :
    kind === 'points' ? `Distribua exatamente ${q.total ?? 100} pontos.` : 'Preencha as linhas com valores válidos.';
  if (kind === 'rank' || kind === 'bestWorst')
    return Array.isArray(value) && value.length === (kind === 'rank' ? options.length : 2) && new Set(value).size === value.length &&
      value.every(item => options.includes(item)) ? null : 'Selecione alternativas distintas para todas as posições.';
  if (kind === 'dateRange') return Array.isArray(value) && value.length === 2 && value.every(validDate) && value[0] <= value[1] ?
    null : 'Informe as duas datas em ordem.';
  if (kind === 'range') {
    const [min, max] = rangeFor(q);
    return Array.isArray(value) && value.length === 2 && value.every(item => /^-?\d+(\.\d+)?$/.test(item) && Number(item) >= min && Number(item) <= max) &&
      Number(value[0]) <= Number(value[1]) ? null : 'Informe os dois limites em ordem.';
  }
  if (typeof value !== 'string' || value.length > (['paragraph','code'].includes(kind) ? 1200 : 200)) return 'Confira o limite de texto.';
  if (kind === 'date') return validDate(value) ? null : 'Informe uma data válida.';
  if (kind === 'time') return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : 'Informe um horário válido.';
  if (kind === 'color') return /^#[\da-f]{6}$/i.test(value) ? null : 'Selecione uma cor válida.';
  if (kind === 'email') return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/u.test(value) ? null : 'Informe um e-mail válido.';
  if (kind === 'phone') return /^[+\d\s().-]+$/.test(value) && value.replace(/\D/g, '').length >= 8 && value.replace(/\D/g, '').length <= 15 ? null : 'Informe um telefone válido.';
  if (kind === 'url') {
    try { const url = new URL(value); if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return null; }
    catch { /* Endereço inválido. */ }
    return 'Informe um endereço web completo.';
  }
  return null;
}

export function prepareAnswers(questions: Question[], answers: Answers) {
  const result: Answers = {};
  const errors: Record<string, string> = {};
  for (const question of visibleQuestions(questions, answers)) {
    const value = answers[question.id];
    const error = validateAnswer(question, value);
    if (error) errors[question.id] = error;
    else if (!emptyAnswer(value)) result[question.id] = value;
  }
  return { answers: result, errors };
}

export function readAnswers(response: StoredResponse, questions: Question[]): Answers | null {
  try {
    const payload: unknown = JSON.parse(response.payload);
    if (!payload || Array.isArray(payload) || typeof payload !== 'object') return null;
    const verified = prepareAnswers(questions, payload as Answers);
    if (Object.keys(verified.errors).length || Object.keys(verified.answers).length !== Object.keys(payload).length) return null;
    return verified.answers;
  } catch { return null; }
}

export function calculateNps(values: number[]) {
  if (!values.length) return null;
  return Math.round(100 * (values.filter(value => value >= 9).length - values.filter(value => value <= 6).length) / values.length);
}

export function safeCell(value: string) {
  return /^[\s\uFEFF]*[=+\-@]/u.test(value) ? `'${value}` : value;
}

export function formatCsv(rows: (string | number)[][]) {
  return '\uFEFF' + rows.map(row => row.map(value => `"${String(typeof value === 'string' ? safeCell(value) : value).replaceAll('"', '""')}"`).join(';')).join('\r\n');
}
