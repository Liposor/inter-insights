import { useEffect, useRef, useState } from 'react';
import { orderedQuestions, prepareAnswers, validateAnswer, visibleQuestions } from './domain';
import type { Answers, Question, Section } from './domain';
import { imageSource } from './media';
import { LoadingCue, Opening } from './opening';
import { QuestionInput } from './question-input';
import { publicReport, publicSurvey, submitResponse } from './repository';
import type { PublicLink } from './repository';
import { Busy, Crest, dateLabel, Empty, ErrorNotice, message, numberLabel, useResource } from './ui';

function previousDraft(key: string): { answers: Answers; step: number; consent: boolean; startedAt: number } | undefined {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (data && typeof data.answers === 'object' && data.answers && Number.isInteger(data.step) && data.step >= 0 &&
      typeof data.startedAt === 'number' && data.startedAt <= Date.now()) return data;
  } catch { /* O rascunho continua em memória. */ }
  return undefined;
}
type Stage = { section?: Section; questions: Question[] };

function Questionnaire({ link }: { link: PublicLink }) {
  const key = 'inter-insights-draft:' + link.id;
  const [stored] = useState(() => previousDraft(key));
  const [intro, setIntro] = useState(link.opening !== false && !stored);
  const [begun, setBegun] = useState(!!stored);
  const [answers, setAnswers] = useState<Answers>(stored?.answers ?? {});
  const [step, setStep] = useState(stored?.step ?? 0);
  const [consent, setConsent] = useState(!!stored?.consent);
  const [error, setError] = useState('');
  const [result, setResult] = useState<'sent' | 'existing'>();
  const [pending, setPending] = useState(false);
  const [sendOpening, setSendOpening] = useState(false);
  const [brokenCover, setBrokenCover] = useState(false);
  const start = useRef(stored?.startedAt ?? Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const allQuestions = orderedQuestions(link);
  const questions = visibleQuestions(allQuestions, answers);
  const classic = link.mode === 'classic';
  const sections = link.sections ?? [];
  const groups: Stage[] = classic ? [{ questions }] : link.mode === 'sections' ?
    [{ section: undefined, questions: questions.filter(question => !question.section) }, ...sections.map(section => ({
      section, questions: questions.filter(question => question.section === section.id)
    }))].filter(group => group.questions.length) : questions.map(question => ({ questions: [question] }));
  const current = Math.max(0, Math.min(step, groups.length - 1));
  const group = groups[current];
  const last = current >= groups.length - 1;
  useEffect(() => {
    try {
      if (result) sessionStorage.removeItem(key);
      else if (begun) sessionStorage.setItem(key, JSON.stringify({ answers, step, consent, startedAt: start.current }));
    } catch { /* A participação continua em memória quando o armazenamento local está desativado. */ }
  }, [answers, key, result, step, consent, begun]);

  function move(next: number) {
    setStep(next);
    setError('');
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function next() {
    setError('');
    if (!consent) { setError('Confirme que deseja participar antes de continuar.'); return; }
    if (!last) {
      for (const question of group.questions) {
        const issue = validateAnswer(question, answers[question.id]);
        if (issue) { setError(question.title + ': ' + issue); return; }
      }
      move(current + 1);
      return;
    }
    const verified = prepareAnswers(allQuestions, answers);
    const invalid = questions.find(question => verified.errors[question.id]);
    if (invalid) {
      setError(invalid.title + ': ' + verified.errors[invalid.id]);
      setStep(groups.findIndex(item => item.questions.some(question => question.id === invalid.id)));
      return;
    }
    setPending(true);
    setSendOpening(link.opening !== false);
    try {
      const wait = new Promise(resolve => setTimeout(resolve, 650));
      const [outcome] = await Promise.all([submitResponse(link, verified.answers, Date.now() - start.current), wait]);
      setResult(outcome);
    } catch (error) { setSendOpening(false); setError(message(error)); }
    finally { setPending(false); }
  }

  if (intro) return <Opening done={() => setIntro(false)} />;
  if (sendOpening) return <Opening sending hold={pending} done={() => setSendOpening(false)} />;
  if (result) return <Empty title={result === 'sent' ? 'Resposta registrada' : 'Você já participou'}>
    <p>{result === 'sent' ? link.finalMessage || 'Obrigado por ajudar a Internacional de Limeira.' : 'Sua participação nesta pesquisa já foi registrada neste navegador.'}</p>
  </Empty>;
  const src = link.cover && !brokenCover && imageSource(link.cover.src);
  if (!begun) return <section className="survey-landing card">
    {src && <img src={src} alt={link.cover?.alt} onError={() => setBrokenCover(true)} referrerPolicy="no-referrer" />}
    <div className="stack"><h1>{link.title}</h1>
      {link.description && <p className="description">{link.description}</p>}
      <p className="muted">Cerca de {Math.max(1, Math.ceil(allQuestions.length * .4))} min · Participação sem cadastro</p>
      <div className="actions"><button className="primary" onClick={() => { start.current = Date.now(); setBegun(true); }}>Iniciar pesquisa</button>
        {link.opening !== false && <button onClick={() => setIntro(true)}>Rever abertura</button>}</div>
    </div>
  </section>;
  return <section className="card participant-form">
    <h1 ref={heading} tabIndex={-1}>{link.title}</h1>
    {link.description && (!link.cover || classic) && <p className="description">{link.description}</p>}
    {(classic || current === 0) && <label className="consent">
      <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={pending} />
      Concordo em participar da pesquisa.
    </label>}
    {!classic && link.showProgress !== false && <div className="question-progress">
      <small>{link.mode === 'sections' ? 'Etapa' : 'Pergunta'} {current + 1} de {groups.length}</small>
      <progress value={current + 1} max={groups.length || 1} aria-label="Progresso da pesquisa" />
    </div>}
    {group?.section && <div className="public-section-heading"><h2>{group.section.title}</h2>{group.section.description && <p>{group.section.description}</p>}</div>}
    <form noValidate onSubmit={event => { event.preventDefault(); if (!pending) void next(); }} className="stack">
      <fieldset className="participant-fields stack" disabled={pending}>
        {group?.questions.map((question) => <fieldset key={question.id} className="question">
          <legend>{questions.indexOf(question) + 1}. {question.title}{question.required && <span aria-label="obrigatória"> *</span>}</legend>
          {question.help && <p className="muted">{question.help}</p>}
          <QuestionInput question={question} value={answers[question.id]} onChange={value => {
            setError('');
            setAnswers(previous => ({ ...previous, [question.id]: value }));
          }} />
        </fieldset>)}
      </fieldset>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {pending && <LoadingCue label="Registrando resposta…" />}
      <div className="actions">
        {!classic && current > 0 && <button type="button" disabled={pending} onClick={() => move(current - 1)}>Voltar</button>}
        <button className="primary" disabled={pending}>{pending ? 'Enviando…' : last ? 'Enviar resposta' : 'Continuar'}</button>
      </div>
    </form>
  </section>;
}

function Report({ id }: { id: string }) {
  const report = useResource(() => publicReport(id), id);
  if (report.error) return <Empty title="Relatório indisponível"><p>O link pode ter expirado ou sido revogado.</p></Empty>;
  if (!report.data) return <Busy />;
  return <section className="card participant-form">
    <div className="section-caption">Resultados compartilhados</div>
    <h1>{report.data.title}</h1>
    <p>Fotografia dos resultados em {dateLabel(report.data.startsAt.toMillis())}.</p>
    <div className="metrics">
      <div><small>Respostas válidas</small><strong>{numberLabel(report.data.count)}</strong></div>
      <div><small>Tempo médio</small><strong>{report.data.averageSeconds} s</strong></div>
      <div><small>NPS</small><strong>{report.data.nps ?? '—'}</strong></div>
    </div>
  </section>;
}

function SurveyPage({ id }: { id: string }) {
  const survey = useResource(() => publicSurvey(id), id);
  if (survey.error) return <Empty title="Pesquisa indisponível"><p>Confira se a coleta está aberta e se o link ainda é válido.</p><button onClick={survey.reload}>Tentar novamente</button></Empty>;
  if (!survey.data) return <LoadingCue label="Carregando pesquisa…" />;
  return <Questionnaire link={survey.data} />;
}

export default function Participation({ kind, id }: { kind: 'p' | 'r'; id: string }) {
  return <main className="public-page">
    <header className="public-brand"><Crest /> <span>Internacional de Limeira</span></header>
    {!/^[a-f0-9]{32}$/.test(id) ? <Empty title="Endereço inválido" /> : kind === 'p' ? <SurveyPage id={id} /> : <Report id={id} />}
  </main>;
}
