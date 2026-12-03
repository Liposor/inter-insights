import { useMemo, useState } from 'react';
import { calculateNps, isCrossChoice, isRecord, optionsFor, orderedQuestions, readAnswers } from './domain';
import { textKinds } from './catalog';
import type { Question, StoredResponse } from './domain';
import { answerLabel, exportResults } from './exports';
import type { ExportFormat, ValidResponse } from './exports';
import { fetchSurvey, loadResponses, publishReport, versions } from './repository';
import { chartQuestions } from './decks';
import type { Version } from './repository';
import { absoluteLink, ActionLink, Busy, dateLabel, Empty, ErrorNotice, message, numberLabel, PageHead, useResource } from './ui';

function counts(values: string[]) {
  const result = new Map<string, number>();
  for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
  return [...result.entries()].sort((a, b) => b[1] - a[1]);
}
function Bars({ values }: { values: [string, number][] }) {
  const max = Math.max(1, ...values.map(([, total]) => total));
  return values.length ? <ul className="bars">{values.map(([label, total]) => <li key={label}>
    <span>{label}</span><strong>{numberLabel(total)}</strong><i aria-hidden="true"><b style={{ width: `${100 * total / max}%` }} /></i>
  </li>)}</ul> : <p className="muted">Sem valores no recorte.</p>;
}

function CrossTable({ questions, rows }: { questions: Question[]; rows: ValidResponse[] }) {
  const choices = questions.filter(question => isCrossChoice(question.kind));
  const [rowKey, setRowKey] = useState('');
  const [colKey, setColKey] = useState('channel');
  const rowQuestion = choices.find(question => question.id === rowKey);
  const colQuestion = choices.find(question => question.id === colKey);
  const columns = colQuestion ? optionsFor(colQuestion) : [...new Set(rows.map(row => row.channel))];
  return <details className="card">
    <summary>Cruzamento de respostas</summary>
    {!choices.length ? <p className="muted">Adicione uma pergunta de escolha para habilitar o cruzamento.</p> : <>
      <div className="form-row">
        <label>Linhas<select aria-label="Linhas" value={rowKey} onChange={event => setRowKey(event.target.value)}><option value="">Selecione uma pergunta</option>{choices.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}</select></label>
        <label>Colunas<select aria-label="Colunas" value={colKey} onChange={event => setColKey(event.target.value)}><option value="channel">Canal de participação</option>
          {choices.filter(q => q.id !== rowKey || colKey === rowKey).map(q => <option key={q.id} value={q.id}>{q.title}</option>)}</select></label>
      </div>
      {rowQuestion && <div className="table-wrap"><table><thead><tr><th>{rowQuestion.title}</th>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{optionsFor(rowQuestion).map(option => <tr key={option}><th scope="row">{option}</th>{columns.map(column =>
          <td key={column}>{rows.filter(row => row.answers[rowKey] === option && (colQuestion ? row.answers[colKey] : row.channel) === column).length}</td>
        )}</tr>)}</tbody></table></div>}
    </>}
  </details>;
}

function ResultsData({ surveyId, version, canShare }: { surveyId: string; version: Version; canShare: boolean }) {
  const allQuestions = orderedQuestions(version);
  const initial = useResource(() => loadResponses(surveyId, version.id), version.id);
  const [extra, setExtra] = useState<StoredResponse[]>([]);
  const [extraCursor, setExtraCursor] = useState<NonNullable<typeof initial.data>['cursor']>(undefined);
  const [loadedExtra, setLoadedExtra] = useState(false);
  const [channel, setChannel] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [published, setPublished] = useState('');
  const chartable = chartQuestions(version);
  const [chartId,setChartId] = useState(chartable[0]?.id ?? '');
  const chart = chartable.find(q => q.id === chartId);

  const allRows = useMemo(() => [...(initial.data?.rows ?? []), ...extra], [initial.data, extra]);
  const sample = allRows.filter(row => (!channel || row.channel === channel) &&
    (!dateFrom || row.date >= new Date(dateFrom + 'T00:00:00').getTime()));
  const rows = sample.flatMap(row => {
    const answers = readAnswers(row, allQuestions);
    return answers ? [{ ...row, answers }] : [];
  });
  const npsQuestion = version.questions.find(question => question.kind === 'nps');
  const nps = calculateNps(npsQuestion ? rows.flatMap(row => {
    const score = row.answers[npsQuestion.id];
    return typeof score === 'number' ? [score] : [];
  }) : []);
  const averageSeconds = rows.length ? Math.round(rows.reduce((sum, row) => sum + row.durationMs, 0) / rows.length / 1000) : 0;
  const metrics = [
    { label: 'Respostas válidas', value: rows.length },
    { label: 'Tempo médio', value: rows.length ? `${averageSeconds} s` : '—' },
    { label: 'NPS', value: nps ?? '—' }
  ];
  const cursor = loadedExtra ? extraCursor : initial.data?.cursor;
  async function perform(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError('');
    try { await action(); }
    catch (error) { setError(message(error)); }
    finally { setBusy(''); }
  }
  if (initial.error) return <ErrorNotice>{initial.error} <button onClick={initial.reload}>Tentar novamente</button></ErrorNotice>;
  if (!initial.data) return <Busy />;
  return <div className="stack">
    <section className="card grid-filter">
      <label>Canal<select aria-label="Canal" value={channel} onChange={event => setChannel(event.target.value)}>
        <option value="">Todos os canais</option>{[...new Set(allRows.map(row => row.channel))].map(item => <option key={item}>{item}</option>)}
      </select></label>
      <label>Enviadas a partir de<input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} /></label>
      <p className="muted">{allRows.length} respostas carregadas{cursor ? ' · há mais respostas' : ''}.</p>
    </section>
    <div className="card metrics">{metrics.map(item => <div key={item.label}><small>{item.label}</small><strong>{item.value}</strong></div>)}</div>
    {chart && <section className="card stack"><h2>Distribuição das respostas</h2>
      <label>Pergunta do gráfico<select value={chartId} onChange={e => setChartId(e.target.value)}>{chartable.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}</select></label>
      <Bars values={counts(rows.flatMap(row => {
        const v = row.answers[chart.id]; return Array.isArray(v) ? v : typeof v === 'string' || typeof v === 'number' ? [String(v)] : [];
      }))} /></section>}
    {sample.length !== rows.length && <p className="notice">{sample.length - rows.length} respostas foram excluídas dos cálculos por dados inválidos.</p>}
    <div className="two-col">
      <section className="card"><h2>Respostas por canal</h2><Bars values={counts(rows.map(row => row.channel))} /></section>
      <section className="card"><h2>Evolução por dia</h2><Bars values={counts(rows.map(row => new Date(row.date).toLocaleDateString('pt-BR'))).reverse().sort((a,b) => a[0].split('/').reverse().join('').localeCompare(b[0].split('/').reverse().join(''))).slice(-14)} /></section>
    </div>
    {allQuestions.map(question => {
      const values = rows.map(row => row.answers[question.id]).filter(value => value !== undefined);
      const numeric = values.filter(value => typeof value === 'number');
      const summary = question.kind === 'nps' ? calculateNps(numeric) : numeric.length ? Math.round(numeric.reduce((sum, value) => sum + value, 0) / numeric.length * 10) / 10 : null;
      return <details className="card" key={question.id}>
        <summary>{question.title} <span className="muted">· {values.length} respostas</span></summary>
        {summary !== null && <p>{question.kind === 'nps' ? 'NPS' : 'Média'}: <strong>{summary}</strong></p>}
        {textKinds.includes(question.kind) || values.some(isRecord) || ['dateRange','range'].includes(question.kind)
          ? <ul className="comment-list">{values.slice(0, 20).map((value, i) => <li key={i}>{answerLabel(value, question)}</li>)}</ul>
          : <Bars values={counts(values.flatMap(value => Array.isArray(value) ? value : [String(value)]))} />}
      </details>;
    })}
    <CrossTable questions={allQuestions} rows={rows} />
    <details className="card">
      <summary>Respostas individuais</summary>
      {rows.length === 0 ? <p className="muted">Nenhuma resposta neste recorte.</p> : <div className="table-wrap"><table>
        <thead><tr><th>Envio</th><th>Canal</th><th>Tempo</th>{allQuestions.map(q => <th key={q.id}>{q.title}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><td>{dateLabel(row.date)}</td><td>{row.channel}</td><td>{Math.round(row.durationMs / 1000)} s</td>
          {allQuestions.map(q => <td key={q.id}>{answerLabel(row.answers[q.id], q) || '—'}</td>)}</tr>)}</tbody>
      </table></div>}
      {cursor && <button disabled={!!busy} onClick={() => void perform('Carregando…', async () => {
        const next = await loadResponses(surveyId, version.id, cursor);
        setExtra(previous => [...previous, ...next.rows]);
        setExtraCursor(next.cursor);
        setLoadedExtra(true);
      })}>Carregar mais</button>}
    </details>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {busy && <p role="status">{busy}</p>}
    <section className="card stack"><h2>Exportar recorte</h2>
      <div className="actions">{([['csv','CSV'],['json','JSON'],['xlsx','Excel'],['pptx','PowerPoint']] as [ExportFormat, string][]).map(([format, label]) =>
        <button key={format} disabled={!!busy || !rows.length} onClick={() => void perform(`Gerando ${label}…`, () => exportResults(format, version.title, allQuestions, rows, metrics))}>{label}</button>)}</div>
    </section>
    {canShare && <section className="card stack">
      <h2>Compartilhar resultados agregados</h2>
      <p className="muted">O relatório inclui contagem, duração média e NPS. A publicação exige cinco respostas válidas no recorte.</p>
      <form className="form-row" onSubmit={event => {
        event.preventDefault();
        const days = Number(new FormData(event.currentTarget).get('days'));
        void perform('Publicando relatório…', async () => setPublished(absoluteLink('/r/' + await publishReport(surveyId, version, {
          count: rows.length, averageSeconds, nps: npsQuestion && rows.filter(row => typeof row.answers[npsQuestion.id] === 'number').length >= 5 ? nps : null
        }, days))));
      }}>
        <label>Validade em dias<input name="days" type="number" min={1} max={30} defaultValue={7} required /></label>
        <button className="primary" disabled={!!busy || rows.length < 5}>Publicar relatório</button>
      </form>
      {published && <div className="stack"><input aria-label="Endereço do relatório" readOnly value={published} onFocus={event => event.currentTarget.select()} />
        <a href={published} target="_blank" rel="noreferrer">Abrir relatório publicado</a></div>}
      <ActionLink to="/compartilhamentos">Gerenciar links de resultados</ActionLink>
    </section>}
  </div>;
}

export default function SurveyResults({ id, canShare }: { id: string; canShare: boolean }) {
  const resource = useResource(async () => { await fetchSurvey(id); return versions(id); }, id);
  const [selected, setSelected] = useState('');
  if (resource.error) return <ErrorNotice>{resource.error}</ErrorNotice>;
  if (!resource.data) return <Busy />;
  const version = resource.data.find(item => item.id === selected) ?? resource.data[0];
  if (!version) return <Empty title="Pesquisa ainda sem publicação"><ActionLink to={'/pesquisas/' + id + '/publicacao'}>Ir para publicação</ActionLink></Empty>;
  return <>
    <PageHead title="Resultados" description={version.title} actions={<><ActionLink to={'/slides/nova/' + id}>Criar apresentação</ActionLink><ActionLink to={'/pesquisas/' + id + '/publicacao'}>Publicação</ActionLink></>} />
    <label className="version-picker">Versão publicada<select value={version.id} onChange={event => setSelected(event.target.value)}>
      {resource.data.map((item, index) => <option key={item.id} value={item.id}>Versão {resource.data!.length - index} · {dateLabel(item.publishedAt)}</option>)}
    </select></label>
    <ResultsData key={version.id} surveyId={id} version={version} canShare={canShare} />
  </>;
}
