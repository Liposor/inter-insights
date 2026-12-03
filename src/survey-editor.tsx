import { useEffect, useRef, useState } from 'react';
import { useQuestionDrag } from './question-drag';
import { ContextMenu, type MenuAnchor, type MenuAction } from './context-menu';
import { canCondition, imageLibrary, isMany, optionsFor, orderedQuestions, questionGroups, questionKinds, rangeFor, selectionMax, selectionMin, validateSurvey, visibleQuestions, withOptions, withRange, withRows } from './domain';
import type { Answers, Question, QuestionKind, Section, SurveyContent } from './domain';
import { allowLocalMedia, imageSource, uploadLocalCover } from './media';
import { Opening } from './opening';
import { QuestionInput } from './question-input';
import { fetchSurvey, saveSurvey, token } from './repository';
import type { Survey } from './repository';
import { ActionLink, Busy, Empty, ErrorNotice, go, message, PageHead, useResource } from './ui';

const blank: SurveyContent = { title: '', description: '', mode: 'conversational', questions: [], sections: [] };
const configuredScales = ['rating','stars','emoji','thumbs','slider','hearts','nps','csat','ces','semantic','probability','stapel','analog','agreement'];
const shuffleTypes = ['single','multiple','dropdown','tags','segments','other','top','auto','scenario'];
const makeQuestion = (kind: QuestionKind, title = '', section = ''): Question => ({
  id: token(), title, kind, required: true, options: withOptions.includes(kind) ? ['Opção A', 'Opção B'] : [], condition: null,
  ...(section ? { section } : {}), ...(withRows.includes(kind) ? { rows: ['Item 1', 'Item 2'] } : {})
});
function stadiumTemplate(): SurveyContent {
  return {
    title: 'Experiência no Limeirão',
    description: 'Conte como foi sua experiência no estádio. Sua opinião ajuda a melhorar os próximos jogos.',
    mode: 'conversational',
    cover: { src: 'limeirao', alt: 'Ilustração da arquibancada alvinegra à noite' },
    finalMessage: 'Obrigado por ajudar a Internacional de Limeira a melhorar a experiência no estádio.',
    questions: [
      { ...makeQuestion('single', 'Em qual setor você acompanhou o jogo?'), options: ['Arquibancada', 'Cadeiras', 'Outro setor'] },
      makeQuestion('nps', 'Qual a chance de recomendar uma visita ao Limeirão?'),
      { ...makeQuestion('paragraph', 'O que podemos melhorar para o próximo jogo?'), required: false }
    ]
  };
}
function restoreDraft(key: string, original?: Survey): SurveyContent {
  try {
    const record = JSON.parse(localStorage.getItem(key) || 'null');
    if (record?.value && record.revision === (original?.updatedAt ?? 0)) return record.value;
  } catch { /* A edição pode começar mesmo com o armazenamento local bloqueado. */ }
  return original ?? blank;
}
function normalized(value: SurveyContent): SurveyContent {
  const { cover, finalMessage, sections, questions, title, description, ...rest } = value;
  return {
    title: title.trim(), description: description.trim(), mode: rest.mode,
    ...(cover?.src ? { cover: { src: cover.src.trim(), alt: cover.alt.trim() } } : {}),
    ...(finalMessage?.trim() ? { finalMessage: finalMessage.trim() } : {}),
    ...(typeof rest.opening === 'boolean' ? { opening: rest.opening } : {}),
    ...(typeof rest.showProgress === 'boolean' ? { showProgress: rest.showProgress } : {}),
    ...(sections?.length ? { sections: sections.map(section => ({ ...section, title: section.title.trim() })) } : {}),
    questions: questions.map(question => ({
      ...question, title: question.title.trim(), options: question.options.map(option => option.trim()).filter(Boolean),
      ...(question.rows ? { rows: question.rows.map(row => row.trim()).filter(Boolean) } : {})
    }))
  };
}

function CoverSettings({ value, update, uploading, setUploading }: { value: SurveyContent; update: (patch: Partial<SurveyContent>) => void;
  uploading: boolean; setUploading: (uploading: boolean) => void;
}) {
  const [error, setError] = useState('');
  const cover = value.cover;
  const asset = cover && imageSource(cover.src);
  return <section className="cover-settings">
    <h3>Imagem de capa</h3>
    {asset && <img className="cover-thumb" src={asset} alt={cover?.alt || ''} referrerPolicy="no-referrer" />}
    <label>Biblioteca do clube<select aria-label="Biblioteca do clube" disabled={uploading} value={cover && Object.hasOwn(imageLibrary, cover.src) ? cover.src : ''} onChange={event => {
      const src = event.target.value;
      update({ cover: src ? { src, alt: imageLibrary[src as keyof typeof imageLibrary] } : undefined });
    }}>
      <option value="">Selecionar imagem</option>{Object.entries(imageLibrary).map(([key, title]) => <option value={key} key={key}>{title}</option>)}
    </select></label>
    {allowLocalMedia && <label>Enviar imagem de capa<input aria-label="Enviar imagem de capa" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading}
      onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setUploading(true); setError('');
        try { update({ cover: { src: await uploadLocalCover(file), alt: file.name.replace(/\.[^.]+$/, '').slice(0, 160) } }); }
        catch (error) { setError(message(error)); }
        finally { setUploading(false); }
      }} /></label>}
    {uploading && <small role="status">Preparando imagem…</small>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <label>URL de imagem institucional<input placeholder="https://interdelimeira.com/…" maxLength={450} disabled={uploading}
      value={cover && !Object.hasOwn(imageLibrary, cover.src) && !cover.src.startsWith('/media/') ? cover.src : ''}
      onChange={event => update({ cover: { src: event.target.value, alt: cover?.alt ?? '' } })} /></label>
    {cover?.src && <div className="stack"><label>Descrição da imagem (acessibilidade)<input maxLength={160} value={cover.alt} disabled={uploading}
      onChange={event => update({ cover: { ...cover, alt: event.target.value } })} /></label>
      {!asset && <small className="muted">Use um endereço HTTPS de uma origem institucional configurada.</small>}
      <button type="button" disabled={uploading} onClick={() => update({ cover: undefined })}>Remover imagem</button></div>}
  </section>;
}

function Preview({ value, size }: { value: SurveyContent; size: string }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [stage, setStage] = useState(0);
  const questions = visibleQuestions(orderedQuestions(value), answers);
  const sections = value.sections ?? [];
  const groups = value.mode === 'sections' ? ['', ...sections.map(item => item.id)].map(section => ({
    section: sections.find(item => item.id === section), questions: questions.filter(q => (q.section ?? '') === section)
  })).filter(group => group.questions.length) : value.mode === 'classic' ? [{ questions }] : questions.map(question => ({ questions: [question] }));
  const index = Math.min(stage, groups.length - 1);
  const group = groups[index];
  const src = value.cover && imageSource(value.cover.src);
  return <div className={'survey-preview ' + size}>
    {src && <img className="survey-preview-art" src={src} alt={value.cover?.alt} referrerPolicy="no-referrer" />}
    <div className="stack">
      <div><h2>{value.title || 'Título da pesquisa'}</h2>{value.description && <p>{value.description}</p>}</div>
      {'section' in (group ?? {}) && 'section' in group && group.section && <h3>{group.section.title}</h3>}
      {group?.questions.map(question => <fieldset className="question" key={question.id}>
        <legend>{question.title || 'Pergunta sem título'}{question.required ? ' *' : ''}</legend>{question.help && <p className="muted">{question.help}</p>}
        <QuestionInput question={question} value={answers[question.id]} onChange={answer => setAnswers(previous => ({ ...previous, [question.id]: answer }))} />
      </fieldset>)}
      <div className="actions">
        {index > 0 && <button type="button" onClick={() => setStage(index - 1)}>Voltar</button>}
        {index + 1 < groups.length && <button type="button" className="primary" onClick={() => setStage(index + 1)}>Continuar prévia</button>}
        <button type="button" onClick={() => { setAnswers({}); setStage(0); }}>Reiniciar respostas</button>
      </div>
    </div>
  </div>;
}

function QuestionProperties({ question, parents, sections, update }: {
  question: Question; parents: Question[]; sections: Section[]; update: (patch: Partial<Question>) => void;
}) {
  const type = question.kind;
  const parent = parents.find(q => q.id === question.condition?.questionId);
  const [min, max] = rangeFor(question);
  return <div className="stack">
    <label>Tipo<select aria-label="Tipo" value={type} onChange={event => {
      const kind = event.target.value as QuestionKind;
      update({ kind, options: withOptions.includes(kind) && question.options.length < 2 ? ['Opção A', 'Opção B'] : question.options,
        rows: withRows.includes(kind) ? question.rows ?? ['Item 1', 'Item 2'] : undefined,
        min: undefined, max: undefined, selectionMin: undefined, selectionMax: undefined, total: undefined });
    }}>{Object.entries(questionGroups).map(([name, items]) => <optgroup label={name} key={name}>{Object.entries(items).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</optgroup>)}</select></label>
    <label>Enunciado<input id="question-title" maxLength={200} value={question.title} onChange={event => update({ title: event.target.value })} /></label>
    <label>Texto auxiliar<textarea rows={2} maxLength={350} value={question.help ?? ''} onChange={event => update({ help: event.target.value })} /></label>
    <label className="check"><input type="checkbox" checked={question.required} onChange={event => update({ required: event.target.checked })} />Obrigatória</label>
    {!!sections.length && <label>Seção<select aria-label="Seção" value={question.section ?? ''} onChange={event => update({ section: event.target.value })}>
      <option value="">Início</option>{sections.map(section => <option value={section.id} key={section.id}>{section.title}</option>)}
    </select></label>}
    {withOptions.includes(type) && <label>{['matrix','matrixChecks'].includes(type) ? 'Colunas, uma por linha' : 'Alternativas, uma por linha'}<textarea
      rows={4} value={question.options.join('\n')} onChange={event => update({ options: event.target.value.split('\n') })} /></label>}
    {withRows.includes(type) && <label>Linhas ou campos, um por linha<textarea rows={3} value={(question.rows ?? []).join('\n')} onChange={event => update({ rows: event.target.value.split('\n') })} /></label>}
    {withRange.includes(type) && <div className="form-row">
      <label>Mínimo<input type="number" step="any" placeholder={String(min)} value={question.min ?? ''} onChange={event => update({ min: event.target.value === '' ? undefined : Number(event.target.value) })} /></label>
      <label>Máximo<input type="number" step="any" placeholder={String(max)} value={question.max ?? ''} onChange={event => update({ max: event.target.value === '' ? undefined : Number(event.target.value) })} /></label>
    </div>}
    {isMany(type) && <div className="form-row">
      <label>Seleção mínima<input type="number" min={0} placeholder={String(selectionMin(question))} value={question.selectionMin ?? ''} onChange={event => update({ selectionMin: event.target.value ? Number(event.target.value) : undefined })} /></label>
      <label>Seleção máxima<input type="number" min={1} placeholder={String(selectionMax(question))} value={question.selectionMax ?? ''} onChange={event => update({ selectionMax: event.target.value ? Number(event.target.value) : undefined })} /></label>
    </div>}
    {type === 'points' && <label>Total de pontos<input type="number" min={1} max={10000} value={question.total ?? 100} onChange={event => update({ total: Number(event.target.value) })} /></label>}
    {configuredScales.includes(type) && <div className="form-row"><label>Rótulo inicial<input maxLength={50} value={question.lowLabel ?? ''} onChange={event => update({ lowLabel: event.target.value })} /></label>
      <label>Rótulo final<input maxLength={50} value={question.highLabel ?? ''} onChange={event => update({ highLabel: event.target.value })} /></label></div>}
    {shuffleTypes.includes(type) && <label className="check"><input type="checkbox" checked={!!question.shuffle} onChange={event => update({ shuffle: event.target.checked })} />Embaralhar opções por visita</label>}
    <details><summary>Validação e exibição</summary><div className="stack">
      {(['text','paragraph','email','phone','url','auto','dropdown','blanks','words','code','equation','fields','matrixText','number'].includes(type)) &&
        <label>Placeholder<input maxLength={120} value={question.placeholder ?? ''} onChange={event => update({ placeholder: event.target.value })} /></label>}
      <label>Mensagem de erro personalizada<input maxLength={160} value={question.errorText ?? ''} onChange={event => update({ errorText: event.target.value })} /></label>
      {(parents.length > 0 || question.condition) && <label>Mostrar se<select aria-label="Mostrar se" value={question.condition?.questionId ?? ''} onChange={event => {
        const source = parents.find(q => q.id === event.target.value);
        update({ condition: source ? { questionId: source.id, answer: optionsFor(source)[0] ?? '' } : null });
      }}><option value="">Mostrar sempre</option>{parents.map(source => <option key={source.id} value={source.id}>{source.title || 'Pergunta anterior'}</option>)}
        {question.condition && !parent && <option value={question.condition.questionId}>Condição fora de ordem</option>}
      </select></label>}
      {parent && <label>Resposta anterior<select aria-label="Resposta anterior" value={question.condition?.answer ?? ''} onChange={event => update({ condition: { questionId: parent.id, answer: event.target.value } })}>
        {optionsFor(parent).filter(Boolean).map((option, i) => <option key={i}>{option}</option>)}</select></label>}
    </div></details>
    {['email','phone'].includes(type) && <small className="muted">Este campo coleta dados pessoais. Informe a finalidade da coleta na descrição pública.</small>}
  </div>;
}

function Editor({ original, uid, canEdit }: { original?: Survey; uid: string; canEdit: boolean }) {
  const [saved, setSaved] = useState(original);
  const localKey = 'inter-insights-editor:' + uid + ':' + (original?.id ?? 'nova');
  const [history, setHistory] = useState(() => ({ past: [] as SurveyContent[], value: restoreDraft(localKey, original), future: [] as SurveyContent[] }));
  const value = history.value;
  const [active, setActive] = useState('cover');
  const [context, setContext] = useState<MenuAnchor | null>(null);
  const [picker, setPicker] = useState('');
  const [preview, setPreview] = useState('');
  const [opening, setOpening] = useState(false);
  const [lib, setLib] = useState(false);
  const [props, setProps] = useState(true);

  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [favorites, setFavorites] = useState<QuestionKind[]>(() => {
    try {
      const values = JSON.parse(localStorage.getItem('inter-insights-favorites:' + uid) || '[]');
      return Array.isArray(values) ? values.filter(kind => Object.hasOwn(questionKinds, kind)) : [];
    } catch { return []; }
  });
  const saveGuard = useRef(false);
  const [feedbackAnswer, setFeedbackAnswer] = useState<{ id: string; answer: Answers[string] }>();
  const sections = value.sections ?? [];
  const questions = orderedQuestions(value);
  const selected = questions.find(item => item.id === active);
  const activeSection = sections.find(item => item.id === active);
  const selectedIndex = selected ? questions.indexOf(selected) : -1;
  const dirty = JSON.stringify(normalized(value)) !== JSON.stringify(normalized(saved ?? blank));
  const previousQuestions = history.past.at(-1)?.questions;
  const lastRemoved = previousQuestions?.length === questions.length + 1
    ? previousQuestions.find(previous => !questions.some(q => q.id === previous.id)) : undefined;

  function change(update: (previous: SurveyContent) => SurveyContent) {
    setError('');
    setHistory(previous => ({ value: update(previous.value), past: [...previous.past.slice(-59), previous.value], future: [] }));
  }
  function moveHistory(direction: -1 | 1) {
    setHistory(previous => {
      const available = direction < 0 ? previous.past.at(-1) : previous.future[0];
      if (!available) return previous;
      return direction < 0 ? { value: available, past: previous.past.slice(0, -1), future: [previous.value, ...previous.future] } :
        { value: available, past: [...previous.past, previous.value], future: previous.future.slice(1) };
    });
  }
  useEffect(() => {
    if (!dirty || !canEdit) return;
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(localKey, JSON.stringify({ revision: saved?.updatedAt ?? 0, value })); setStatus('Rascunho salvo neste navegador'); }
      catch { setStatus('Salve o rascunho para guardar as alterações.'); }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [dirty, canEdit, localKey, saved, value]);
  useEffect(() => {
    const undo = (event: KeyboardEvent) => {
      if (!canEdit || !(event.ctrlKey || event.metaKey) || !['z','y'].includes(event.key.toLowerCase()) ||
          (event.target instanceof HTMLElement && event.target.matches('input,textarea,[contenteditable]'))) return;
      event.preventDefault();
      moveHistory(event.shiftKey || event.key.toLowerCase() === 'y' ? 1 : -1);
    };
    window.addEventListener('keydown', undo);
    return () => window.removeEventListener('keydown', undo);
  }, [canEdit]);

  const patch = (fields: Partial<SurveyContent>) => change(previous => ({ ...previous, ...fields }));
  function updateQuestion(id: string, fields: Partial<Question>) {
    change(previous => ({ ...previous, questions: previous.questions.map(item => item.id !== id ? item :
      Object.fromEntries(Object.entries({ ...item, ...fields }).filter(([, value]) => value !== undefined)) as Question) }));
  }
  function add(kind: QuestionKind) {
    const next = makeQuestion(kind, '', selected?.section ?? activeSection?.id);
    change(previous => ({ ...previous, questions: [...previous.questions, next] }));
    setActive(next.id); setProps(true); setPreview('');
  }
  function favorite(kind: QuestionKind) {
    const next = favorites.includes(kind) ? favorites.filter(item => item !== kind) : [...favorites, kind];
    setFavorites(next);
    try { localStorage.setItem('inter-insights-favorites:' + uid, JSON.stringify(next)); } catch { /* Disponível durante esta edição. */ }
  }
  function addSection() {
    const section = { id: token(), title: 'Nova seção', description: '' };
    patch({ sections: [...sections, section], mode: 'sections' });
    setActive(section.id); setProps(true); setPreview('');
  }
  function duplicateSection(section: Section) {
    const next = { ...section, id: token(), title: (section.title.slice(0, 73) + ' (cópia)') };
    const copies = value.questions.filter(question => question.section === section.id);
    const ids = new Map(copies.map(question => [question.id, token()]));
    patch({ sections: [...sections, next], questions: [...value.questions, ...copies.map(question => ({
      ...question, id: ids.get(question.id)!, section: next.id, condition: question.condition ? {
        ...question.condition, questionId: ids.get(question.condition.questionId) ?? question.condition.questionId
      } : null
    }))] });
    setActive(next.id);
  }
  function commitOrder(next: Question[]) {
    const ordered = orderedQuestions({ ...value, questions: next });
    const positions = new Map(ordered.map((q,i) => [q.id, i]));
    if (ordered.some((q,i) => q.condition && (positions.get(q.condition.questionId) ?? Infinity) >= i)) {
      setError('A condição depende de uma pergunta anterior. Escolha outra posição.'); return false;
    }
    patch({ questions: next });
    return true;
  }
  function openMenu(id: string, trigger: HTMLElement, x?: number, y?: number) {
    if (!canEdit || pending) return;
    const bounds = trigger.getBoundingClientRect();
    setActive(id);
    setContext({ id, trigger, x: x ?? bounds.left, y: y ?? bounds.bottom + 4 });
  }
  function questionActions(question: Question): MenuAction[] {
    const index = questions.indexOf(question);
    function focusRow(id?: string) {
      requestAnimationFrame(() => {
        if (!document.querySelector('.question-menu')) (document.getElementById('question-row-' + id) ?? document.getElementById('survey-cover'))?.focus();
      });
    }
    function move(direction: number) {
      const neighbor = questions[index + direction];
      if (!neighbor) return;
      const next = value.questions.filter(q => q.id !== question.id);
      next.splice(next.indexOf(neighbor) + (direction > 0 ? 1 : 0), 0,
        { ...question, section: value.mode === 'sections' ? neighbor.section || '' : question.section || '' });
      commitOrder(next); focusRow(question.id);
    }
    return [
      { icon: 'edit', label: 'Editar enunciado', run: () => {
        setActive(question.id); setProps(true);
        requestAnimationFrame(() => document.getElementById('question-title')?.focus());
      } },
      { icon: 'duplicate', label: 'Duplicar pergunta', disabled: questions.length >= 30, run: () => {
        const copy = { ...question, id: token() };
        const next = [...value.questions]; next.splice(next.indexOf(question) + 1, 0, copy);
        patch({ questions: next }); setActive(copy.id); focusRow(copy.id);
      } },
      { icon: 'required', label: question.required ? 'Tornar opcional' : 'Tornar obrigatória', run: () => {
        updateQuestion(question.id, { required: !question.required }); focusRow(question.id);
      } },
      { icon: 'up', label: 'Mover para cima', disabled: index === 0, run: () => move(-1) },
      { icon: 'down', label: 'Mover para baixo', disabled: index === questions.length - 1, run: () => move(1) },
      { icon: 'remove', label: 'Excluir pergunta', run: () => {
        const neighbor = questions[index + 1] ?? questions[index - 1];
        patch({ questions: value.questions.filter(q => q.id !== question.id).map(q => q.condition?.questionId === question.id ? { ...q, condition: null } : q) });
        setActive(neighbor?.id ?? 'cover'); focusRow(neighbor?.id);
      } },
    ];
  }
  const { drag, start } = useQuestionDrag((item, point) => {
    if (!canEdit || pending || (item.kind && questions.length >= 30)) return;
    const question = item.kind ? makeQuestion(item.kind) : value.questions.find(q => q.id === item.id);
    if (!question) return;
    const next = value.questions.filter(q => q.id !== question.id);
    let index = point.before ? next.findIndex(q => q.id === point.before) : -1;
    if (index < 0) {
      index = value.mode === 'sections' ? next.reduce((last, q, i) => (q.section || '') === point.section ? i : last, -1) : -1;
      index = index < 0 ? next.length : index + 1;
    }
    next.splice(index, 0, { ...question, section: value.mode === 'sections' ? point.section : question.section || '' });
    if (!commitOrder(next)) return;
    setActive(question.id); setProps(true);
  }, setActive);
  async function save(publish: boolean) {
    if (saveGuard.current || coverUploading) return;
    const clean = normalized(value);
    const issue = validateSurvey(clean, publish);
    if (issue || (clean.cover && !imageSource(clean.cover.src))) { setError(issue || 'A imagem precisa estar na biblioteca ou em uma origem institucional configurada.'); return; }
    saveGuard.current = true; setPending(true); setError('');
    try {
      const id = !dirty && saved ? saved.id : await saveSurvey(clean, uid, saved);
      try { localStorage.removeItem(localKey); } catch { /* O rascunho já foi gravado no Firestore. */ }
      if (publish || !saved) go('/pesquisas/' + id + (publish ? '/publicacao' : ''));
      else { setSaved(await fetchSurvey(id)); setStatus('Rascunho salvo no Firestore'); }
    } catch (error) { setError(message(error)); }
    finally { saveGuard.current = false; setPending(false); }
  }
  const menu = Object.entries(questionGroups).map(([name, items]) => [name, Object.entries(items).filter(([, label]) =>
    label.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().includes(picker.normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase()))] as const);
  return <div className="builder">
    <PageHead title={saved?.title || 'Nova pesquisa'} actions={saved && <><ActionLink to={'/pesquisas/' + saved.id + '/ajustes'}>Configurações e versões</ActionLink><ActionLink to={'/pesquisas/' + saved.id + '/publicacao'}>Publicação</ActionLink></>} />
    <div className="builder-toolbar card">
      <div className="actions">
        <button type="button" aria-pressed={!preview && lib} onClick={() => { setLib(preview ? true : !lib); setPreview(''); }}>＋ Pergunta</button>
        <button type="button" aria-pressed={!preview && props} onClick={() => { setProps(preview ? true : !props); setPreview(''); }}>Propriedades</button>
        <button type="button" aria-pressed={!!preview} onClick={() => setPreview(preview ? '' : 'desktop')}>Prévia</button>
        <details className="editor-extra"><summary aria-label="Mais ações">•••</summary><div><button type="button" onClick={() => setOpening(true)}>Ver abertura</button>
        {canEdit && <><button disabled={!history.past.length || pending} type="button" onClick={() => moveHistory(-1)}>Desfazer</button>
          <button disabled={!history.future.length || pending} type="button" onClick={() => moveHistory(1)}>Refazer</button></>}</div></details>
      </div>
      {canEdit && <div className="actions"><small className="muted" role="status">{pending ? 'Salvando…' : coverUploading ? 'Preparando capa…' : lastRemoved ? 'Pergunta excluída' : status}</small>
        {lastRemoved && <button type="button" className="undo-removal" disabled={pending} onClick={() => { moveHistory(-1); setActive(lastRemoved.id); }}>Desfazer exclusão</button>}
        <button type="button" disabled={pending || coverUploading} onClick={() => void save(false)}>Salvar rascunho</button>
        <button type="button" className="primary" disabled={pending || coverUploading} onClick={() => void save(true)} aria-label="Salvar e ir para publicação">Continuar para publicação</button></div>}
    </div>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {preview ? <section className="builder-preview stack"><div className="actions" role="group" aria-label="Tamanho da prévia">
      {([['desktop','Desktop'],['tablet','Tablet'],['mobile','Celular']]).map(([id, title]) => <button type="button" aria-pressed={preview === id} key={id} onClick={() => setPreview(id)}>{title}</button>)}
    </div><Preview value={value} size={preview} /></section> :
      <div className={'builder-grid' + (lib ? ' has-library' : '') + (props ? ' has-properties' : '')}>
        {lib && <aside className="builder-library card">
          <div className="split"><h2>Componentes</h2><small>{Object.keys(questionKinds).length} tipos</small></div>
          <label>Buscar perguntas<input type="search" value={picker} onChange={event => setPicker(event.target.value)} placeholder="Ex.: matriz, data, NPS" /></label>
          {canEdit && <button type="button" onClick={addSection} disabled={pending || sections.length >= 12}>＋ Adicionar seção</button>}
          {!picker && !!favorites.length && <details open><summary>Favoritos</summary><div className="catalog-options">
            {favorites.map(kind => <button key={kind} type="button" className="catalog-source" disabled={!canEdit || pending || questions.length >= 30} onPointerDown={e => start(e, { kind }, questionKinds[kind])} onClick={() => add(kind)}>{questionKinds[kind]}</button>)}
          </div></details>}
          {menu.map(([name, options]) => options.length > 0 && <details key={name} open={!!picker || name === 'Avaliação'}>
            <summary>{name}</summary><div className="catalog-options">{options.map(([id, label]) => <div className="catalog-item" key={id}>
              <button type="button" disabled={!canEdit || pending || questions.length >= 30} className="catalog-source" onPointerDown={e => start(e, { kind: id as QuestionKind }, label)} onClick={() => add(id as QuestionKind)}>{label}</button>
              {canEdit && <button type="button" className="favorite-kind" aria-label={'Favoritar ' + label} aria-pressed={favorites.includes(id as QuestionKind)}
                onClick={() => favorite(id as QuestionKind)}>{favorites.includes(id as QuestionKind) ? '★' : '☆'}</button>}
            </div>)}</div>
          </details>)}

        </aside>}
        <section className="builder-canvas stack" aria-label="Estrutura da pesquisa">
          {!saved && !questions.length && canEdit && <button type="button" onClick={() => { patch(stadiumTemplate()); setActive('cover'); }}>Usar modelo do Limeirão</button>}
          <button id="survey-cover" type="button" className={'builder-cover ' + (active === 'cover' ? ' selected' : '')} onClick={() => { setActive('cover'); setProps(true); }}>
            {value.cover && imageSource(value.cover.src) ? <img src={imageSource(value.cover.src)} alt={value.cover.alt} referrerPolicy="no-referrer" /> : null}
            <span><small>Página inicial</small><strong>{value.title || 'Título da pesquisa'}</strong>{value.description && <span>{value.description}</span>}</span>
          </button>
          {(value.mode === 'sections' ? ['', ...sections.map(section => section.id)] : ['']).map(sectionId => {
            const section = sections.find(item => item.id === sectionId);
            return <div data-drop-section={sectionId} className={'question-group' + (drag ? ' accepting' : '') + (drag?.point?.section === sectionId && !drag.point.before ? ' insert-end' : '')} key={sectionId || 'initial'}>
              {section && <button type="button" className={'section-row ' + (active === section.id ? ' selected' : '')} onClick={() => { setActive(section.id); setProps(true); }}><strong>{section.title}</strong><small>{section.description}</small></button>}
              {questions.filter(question => value.mode !== 'sections' || (question.section || '') === sectionId).map(question => {
                const index = questions.indexOf(question);
                return <div key={question.id} data-row-id={question.id} className={'question-slot' + (drag?.point?.before === question.id ? ' insert-before' : '')}>
                  <button type="button" id={'question-row-' + question.id} aria-label={'Editar pergunta ' + (index + 1)}
                    onContextMenu={event => {
                      if (!canEdit || pending) return;
                      event.preventDefault(); openMenu(question.id, event.currentTarget, event.clientX, event.clientY);
                    }}
                    onKeyDown={event => {
                      if ((event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) && canEdit && !pending) {
                        event.preventDefault(); openMenu(question.id, event.currentTarget);
                      }
                    }}
                    className={'question-row ' + (active === question.id ? ' selected' : '') + (drag?.item.id === question.id ? ' lifted' : '')}
                    onPointerDown={event => { if (canEdit && !pending && (event.pointerType === 'mouse' || (event.target as HTMLElement).closest('.question-grip'))) start(event, { id: question.id }, question.title || questionKinds[question.kind]); }}
                    onClick={() => { setActive(question.id); setProps(true); }}>
                    <b className="question-grip" title="Arrastar pergunta"><span>{index + 1}</span><i aria-hidden="true">⠿</i></b>
                    <span><strong>{question.title || 'Pergunta sem título'}</strong><small>{questionKinds[question.kind]}{question.condition ? ' · Condicional' : ''}</small></span>
                  </button>
                  {canEdit && <button type="button" className="row-menu-trigger" aria-label={'Ações da pergunta ' + (index + 1)} title="Ações da pergunta"
                    aria-haspopup="menu" aria-expanded={context?.id === question.id} disabled={pending} onClick={e => openMenu(question.id, e.currentTarget)}>•••</button>}
                </div>;
              })}
            </div>;
          })}
          {!questions.length && <p className="muted">Selecione um componente para inserir sua primeira pergunta.</p>}
          {selected && <details className="card builder-question-preview"><summary>Experimentar pergunta</summary>
            {selected.help && <p>{selected.help}</p>}<QuestionInput question={selected} value={feedbackAnswer?.id === selected.id ? feedbackAnswer.answer : undefined} onChange={answer => setFeedbackAnswer({ id: selected.id, answer })} /></details>}
        </section>
        {props && <fieldset className="builder-properties card" disabled={!canEdit || pending}>
          <legend className="sr-only">{selected ? 'Pergunta ' + (selectedIndex + 1) : activeSection ? 'Propriedades da seção' : 'Dados da pesquisa'}</legend>
          {selected ? <>
            <div className="split properties-heading"><h2>Pergunta {selectedIndex + 1}</h2>
              {canEdit && <button type="button" aria-label="Ações da pergunta selecionada" title="Ações da pergunta" aria-haspopup="menu"
                onClick={e => openMenu(selected.id, e.currentTarget)}>•••</button>}</div>
            <QuestionProperties question={selected} parents={questions.slice(0, selectedIndex).filter(item => canCondition(item.kind))}
              sections={sections} update={fields => updateQuestion(selected.id, fields)} />
          </> : activeSection ? <>
            <h2>Seção</h2>
            <label>Título da seção<input maxLength={80} value={activeSection.title} onChange={event => patch({ sections: sections.map(section => section.id === active ? { ...section, title: event.target.value } : section) })} /></label>
            <label>Descrição da seção<textarea maxLength={400} value={activeSection.description} onChange={event => patch({ sections: sections.map(section => section.id === active ? { ...section, description: event.target.value } : section) })} /></label>
            <div className="actions">
              <button aria-label="Mover seção para cima" disabled={sections.indexOf(activeSection) === 0} onClick={() => {
                const index = sections.indexOf(activeSection);
                const next = [...sections]; next.splice(index - 1, 0, next.splice(index, 1)[0]); patch({ sections: next });
              }}>↑</button>
              <button aria-label="Mover seção para baixo" disabled={sections.indexOf(activeSection) === sections.length - 1} onClick={() => {
                const index = sections.indexOf(activeSection);
                const next = [...sections]; next.splice(index + 1, 0, next.splice(index, 1)[0]); patch({ sections: next });
              }}>↓</button>
              <button disabled={sections.length >= 12 || questions.length + questions.filter(q => q.section === active).length > 30} onClick={() => duplicateSection(activeSection)}>Duplicar seção</button>
              <button className="danger" onClick={() => { patch({ sections: sections.filter(item => item.id !== active), questions: value.questions.map(q => q.section === active ? { ...q, section: '' } : q) }); setActive('cover'); }}>Remover seção</button>
            </div>
          </> : <>
            <h2>Página inicial</h2>
            <label>Título da pesquisa<input aria-label="Título da pesquisa" maxLength={100} value={value.title} onChange={event => patch({ title: event.target.value })} /></label>
            <label>Descrição pública<textarea maxLength={1200} value={value.description} onChange={event => patch({ description: event.target.value })} /></label>
            <CoverSettings value={value} update={patch} uploading={coverUploading} setUploading={setCoverUploading} />
            <details><summary>Experiência de resposta</summary><div className="stack">
            <label>Apresentação<select aria-label="Apresentação" value={value.mode} onChange={event => patch({ mode: event.target.value as SurveyContent['mode'] })}>
              <option value="conversational">Uma pergunta por vez</option><option value="classic">Todas na mesma página</option><option value="sections">Seções temáticas</option>
            </select></label>
            <label className="check"><input type="checkbox" checked={value.opening !== false} onChange={event => patch({ opening: event.target.checked })} />Exibir abertura institucional</label>
            <label className="check"><input type="checkbox" checked={value.showProgress !== false} onChange={event => patch({ showProgress: event.target.checked })} />Exibir barra de progresso</label>
            <label>Mensagem após o envio<textarea maxLength={400} value={value.finalMessage ?? ''} onChange={event => patch({ finalMessage: event.target.value })} /></label></div></details>
          </>}
        </fieldset>}
      </div>}
    {drag && <div className={'question-floating' + (drag.item.id ? ' question-row' : '')} aria-hidden="true"
      style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY, width: drag.width, height: drag.height }}>
      {drag.item.id && selected ? <><b>{selectedIndex + 1}</b><span><strong>{drag.label}</strong><small>{questionKinds[selected.kind]}</small></span></> : drag.label}
    </div>}
    {context && selected?.id === context.id && canEdit && !pending && <ContextMenu label="Ações da pergunta" anchor={context} actions={questionActions(selected)} close={() => setContext(null)} />}
    {opening && <Opening manual done={() => setOpening(false)} />}
  </div>;
}

function ExistingEditor({ id, uid, canEdit }: { id: string; uid: string; canEdit: boolean }) {
  const resource = useResource(() => fetchSurvey(id), id);
  if (resource.error) return <ErrorNotice>{resource.error}</ErrorNotice>;
  if (!resource.data) return <Busy />;
  return <Editor original={resource.data} uid={uid} canEdit={canEdit} />;
}

export default function SurveyEditor({ id, uid, canEdit }: { id: string; uid: string; canEdit: boolean }) {
  if (id === 'nova') return canEdit ? <Editor uid={uid} canEdit /> : <Empty title="Seu perfil tem acesso de leitura." />;
  return <ExistingEditor id={id} uid={uid} canEdit={canEdit} />;
}
