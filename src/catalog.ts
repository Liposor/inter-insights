export const questionGroups = {
  'Avaliação': {
    rating: 'Avaliação numérica', stars: 'Estrelas', emoji: 'Sentimentos', thumbs: 'Positivo ou negativo',
    slider: 'Barra deslizante', hearts: 'Corações', nps: 'NPS (0 a 10)', csat: 'Satisfação (CSAT)', ces: 'Esforço (CES)'
  },
  'Seleção': {
    single: 'Escolha única', multiple: 'Múltipla escolha', dropdown: 'Lista suspensa', tags: 'Seleção por etiquetas',
    yesno: 'Sim ou não', toggle: 'Interruptor', segments: 'Escolha segmentada', other: 'Escolha com opção Outros',
    pair: 'Comparação em pares', top: 'Top N', auto: 'Autocompletar', scenario: 'Cenário', consent: 'Consentimento'
  },
  'Escalas': {
    likert: 'Concordância', frequency: 'Frequência', semantic: 'Diferencial semântico', importance: 'Importância',
    probability: 'Probabilidade', stapel: 'Stapel', analog: 'Escala visual contínua', agreement: 'Concordância contínua',
    range: 'Faixa numérica'
  },
  'Preenchimento': {
    text: 'Texto curto', paragraph: 'Texto longo', number: 'Número', email: 'E-mail', phone: 'Telefone',
    date: 'Data', time: 'Horário', dateRange: 'Intervalo de datas', currency: 'Valor monetário',
    percent: 'Percentual', url: 'Endereço web', color: 'Seletor de cor', blanks: 'Completar frase',
    equation: 'Expressão matemática', code: 'Trecho de código', words: 'Associação de palavras', estimate: 'Estimativa'
  },
  'Matrizes e ordenação': {
    matrix: 'Matriz de avaliação', matrixChecks: 'Matriz de seleção', matrixText: 'Matriz de preenchimento',
    rank: 'Ordenação por prioridade', points: 'Distribuição de pontos', bestWorst: 'Melhor e pior alternativa',
    fields: 'Múltiplos campos', timeline: 'Linha do tempo'
  }
} as const;

type Groups = typeof questionGroups;
export type QuestionKind = { [K in keyof Groups]: keyof Groups[K] }[keyof Groups];
export const questionKinds = Object.assign({}, ...Object.values(questionGroups)) as Record<QuestionKind, string>;
export const dataChoices: QuestionKind[] = ['single','multiple','dropdown','tags','yesno','toggle','segments','other','pair','top','auto','scenario','consent','likert','frequency','importance','timeline'];
export const manyChoices: QuestionKind[] = ['multiple','tags','top'];
export const withOptions: QuestionKind[] = ['single','multiple','dropdown','tags','segments','other','pair','top','auto','scenario','timeline','rank','points','bestWorst','matrix','matrixChecks'];
export const withRows: QuestionKind[] = ['matrix','matrixChecks','matrixText','fields'];
export const withRange: QuestionKind[] = ['number','currency','percent','estimate','slider','analog','agreement','range'];
export const textKinds: QuestionKind[] = ['text','paragraph','email','phone','url','blanks','equation','code','words','color','date','time'];
export const fileKinds = ['Envio de arquivo', 'Resposta em áudio ou vídeo', 'Captura de foto', 'Assinatura manuscrita'];
