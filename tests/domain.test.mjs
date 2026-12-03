import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateNps, formatCsv, orderedQuestions, prepareAnswers, readAnswers, validImage, validateAnswer, validateSurvey, visibleQuestions } from '../src/domain.ts';

const questions = [
  { id: 'setor', title: 'Em qual setor?', kind: 'single', required: true, options: ['Casa','Visitante'], condition: null },
  { id: 'nota', title: 'Qual sua nota?', kind: 'nps', required: true, options: [], condition: { questionId: 'setor', answer: 'Casa' } },
  { id: 'texto', title: 'Sugestões?', kind: 'text', required: false, options: [], condition: null }
];
const sample = { title: 'Experiência', description: '', mode: 'conversational', questions };

test('o rascunho pode estar vazio e a versão publicada requer perguntas válidas', () => {
  assert.equal(validateSurvey(sample), null);
  assert.equal(validateSurvey({ ...sample, questions: [] }, false), null);
  assert.match(validateSurvey({ ...sample, questions: [] }), /30 perguntas/);
  assert.match(validateSurvey({ ...sample, questions: [questions[1], questions[0]] }), /pergunta anterior/);
});
test('a lógica condicional exige a nota apenas no recorte correspondente', () => {
  assert.deepEqual(visibleQuestions(questions, { setor: 'Visitante' }).map(q => q.id), ['setor', 'texto']);
  assert.deepEqual(prepareAnswers(questions, { setor: 'Visitante', nota: 10 }).answers, { setor: 'Visitante' });
  assert.ok(prepareAnswers(questions, { setor: 'Casa' }).errors.nota);
});
test('respostas malformadas, fora da faixa e com chaves inesperadas são excluídas dos cálculos', () => {
  const row = payload => ({ payload });
  assert.equal(readAnswers(row('{"setor":"Casa","nota":100}'), questions), null);
  assert.equal(readAnswers(row('{"setor":"Casa","nota":9,"x":1}'), questions), null);
  assert.deepEqual(readAnswers(row('{"setor":"Casa","nota":9}'), questions), { setor:'Casa', nota:9 });
});
test('NPS usa promotores menos detratores e apresenta ausência de amostra', () => {
  assert.equal(calculateNps([10, 9, 8, 0]), 25);
  assert.equal(calculateNps([]), null);
});
test('CSV escapa aspas e protege comentários interpretáveis como fórmulas', () => {
  assert.match(formatCsv([['São Paulo', 'a"b', '  =2+3']]), /"São Paulo";"a""b";"'  =2\+3"/);
});
test('condições seguem a ordem das seções e a capa requer formato publicável', () => {
  const sectioned = { ...sample, mode: 'sections', sections: [
    { id: 'avaliacao', title: 'Avaliação', description: '' },
    { id: 'comentarios', title: 'Comentários', description: '' }
  ], questions: [{ ...questions[2], section: 'comentarios' }, questions[0], { ...questions[1], section: 'avaliacao' }] };
  assert.deepEqual(orderedQuestions(sectioned).map(q => q.id), ['setor', 'nota', 'texto']);
  assert.equal(validateSurvey(sectioned), null);
  assert.equal(validImage('https://interdelimeira.com/capa.png', ['interdelimeira.com']), true);
  assert.equal(validImage('https://interdelimeira.com@externo.test/capa.png', ['interdelimeira.com']), false);
  assert.equal(validImage('data:image/png;base64,aaaa'), false);
});
test('matrizes, ranking e pontos preservam estrutura e rejeitam seleções inválidas', () => {
  const base = { ...questions[0], rows: ['Entrada','Saída'] };
  assert.equal(validateAnswer({ ...base, kind: 'matrix' }, { 0:'Casa', 1:'Visitante' }), null);
  assert.ok(validateAnswer({ ...base, kind: 'matrix' }, { 0:'Casa', 2:'Visitante' }));
  assert.ok(validateAnswer({ ...base, kind: 'rank' }, ['Casa','Casa']));
  assert.equal(validateAnswer({ ...base, kind: 'points', total: 50 }, { 0:20, 1:30 }), null);
  assert.ok(validateAnswer({ ...base, kind: 'points', total: 50 }, { 0:20, 1:20 }));
});
