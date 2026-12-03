import type { Answers, StoredResponse, Question } from './domain';
import { formatCsv, isRecord, optionsFor } from './domain';
import { dateLabel, download } from './ui';

export type ValidResponse = StoredResponse & { answers: Answers };
export type Metric = { label: string; value: number | string };
export type ExportFormat = 'csv' | 'json' | 'xlsx' | 'pptx';

export function answerLabel(value: Answers[string] | undefined, question?: Question): string {
  if (isRecord(value)) return Object.entries(value).map(([key, item]) => {
    const labels = question?.kind === 'points' ? optionsFor(question) : question?.rows;
    return (labels?.[Number(key)] || 'Item ' + (Number(key) + 1)) + ': ' + answerLabel(item);
  }).join(' · ');
  return Array.isArray(value) ? value.join(' | ') : value === undefined ? '' : String(value);
}
export async function exportResults(format: ExportFormat, title: string, questions: Question[], responses: ValidResponse[], metrics: Metric[]) {
  const name = title.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'pesquisa';
  const headers = ['Data do envio', 'Canal', 'Duração (s)', ...questions.map(question => question.title)];
  const rows = responses.map(row => [dateLabel(row.date), row.channel, Math.round(row.durationMs / 1000), ...questions.map(q => answerLabel(row.answers[q.id], q))]);
  if (format === 'csv') {
    download(name + '.csv', new Blob([formatCsv([headers, ...rows])], { type: 'text/csv;charset=utf-8' }));
  } else if (format === 'json') {
    const output = { title, questions: questions.map(q => ({ id: q.id, title: q.title })), responses: responses.map(row => ({
      submittedAt: new Date(row.date).toISOString(), channel: row.channel, durationMs: row.durationMs, answers: row.answers
    })) };
    download(name + '.json', new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' }));
  } else if (format === 'xlsx') {
    const { default: Excel } = await import('exceljs');
    const book = new Excel.Workbook();
    const summary = book.addWorksheet('Indicadores');
    summary.addRows([['Pesquisa', title], ['Indicador', 'Valor'], ...metrics.map(metric => [metric.label, metric.value])]);
    summary.columns.forEach(column => { column.width = 32; });
    const sheet = book.addWorksheet('Respostas', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.addRows([headers, ...rows]);
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2639' } };
    sheet.autoFilter = { from: 'A1', to: { row: 1, column: headers.length } };
    sheet.columns.forEach(column => { column.width = 28; });
    const data = await book.xlsx.writeBuffer();
    download(name + '.xlsx', new Blob([new Uint8Array(data)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } else {
    const { default: Pptx } = await import('pptxgenjs');
    const presentation = new Pptx();
    presentation.layout = 'LAYOUT_WIDE';
    presentation.title = title;
    const first = presentation.addSlide();
    first.background = { color: '111216' };
    first.addText('INTERNACIONAL DE LIMEIRA', { x: .8, y: .65, w: 11.8, h: .35, fontSize: 14, color: 'BCC3D1' });
    first.addText(title, { x: .8, y: 1.25, w: 11.8, h: 1.4, fontSize: 38, bold: true, color: 'FFFFFF', fit: 'shrink' });
    metrics.forEach((metric, index) => {
      const x = .8 + index * 4.1;
      first.addText(String(metric.value), { x, y: 3.55, w: 3.85, h: .85, fontSize: 36, bold: true, color: '9DCCFF' });
      first.addText(metric.label, { x, y: 4.55, w: 3.85, h: .45, fontSize: 16, color: 'FFFFFF' });
    });
    const channels = new Map<string, number>();
    for (const row of responses) channels.set(row.channel, (channels.get(row.channel) ?? 0) + 1);
    const second = presentation.addSlide();
    second.addText('Participação por canal', { x: .8, y: .65, w: 11.8, h: .65, fontSize: 31, bold: true, color: '1B2639' });
    second.addChart(presentation.ChartType.bar, [{ name: 'Respostas', labels: [...channels.keys()], values: [...channels.values()] }], {
      x: .8, y: 1.6, w: 11.7, h: 4.9, showLegend: false, chartColors: ['1765BB'], showValue: true, valAxisMinVal: 0
    });
    await presentation.writeFile({ fileName: name + '.pptx' });
  }
}
