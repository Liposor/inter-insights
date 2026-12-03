import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { presentationList, loadDeck, saveDeck } from './deck-repository';
import { block, blockKinds, chartQuestions, dataset, deckData, emptyDeck, generatedSlides, layoutNames, makeSlide, saveLocalImage, themes } from './decks';
import type { Block, BlockKind, Deck, DeckData, DeckSummary, Layout, Slide, Theme } from './decks';
import { exportDeck, slideImage } from './deck-export';
import { localSlideImage } from './media';
import { ContextMenu, type MenuAnchor, type MenuAction } from './context-menu';
import { token, versions } from './repository';
import type { Survey } from './repository';
import { ActionLink, Busy, dateLabel, Empty, ErrorNotice, go, message, PageHead, useResource } from './ui';

const clip = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
type RangeKey = 'x' | 'y' | 'w' | 'h';
const areaLabels: Record<RangeKey, string> = { x: 'Posição X (%)', y: 'Posição Y (%)', w: 'Largura (%)', h: 'Altura (%)' };
function changeArea(item: Block, key: RangeKey, value: number) {
  const max = { x: 100 - item.w, y: 100 - item.h, w: 100 - item.x, h: 100 - item.y };
  return { [key]: clip(Math.round(value), key === 'x' || key === 'y' ? 0 : 4, max[key]) };
}
function SlideAsset({ item, data }: { item: Block; data?: DeckData }) {
  const asset = useResource(() => slideImage(item, data), item.image + ':' + (data?.version.id ?? ''));
  const [failed, setFailed] = useState('');
  return asset.data && failed !== asset.data ? <img src={asset.data} alt="Imagem do slide" draggable={false}
    referrerPolicy="no-referrer" onError={event => setFailed(event.currentTarget.getAttribute('src') || '')} /> :
    <span className="slide-placeholder">{item.image.startsWith('local:') ? 'Imagem disponível no dispositivo de origem' : 'Selecione uma imagem'}</span>;
}
function SlideChart({ style, series }: { style: Block['style']; series: [string, number][] }) {
  const max = Math.max(1, ...series.map(([, value]) => value));
  if (!series.length) return <span className="slide-placeholder">Sem dados para esta fonte.</span>;
  if (style === 'line') {
    const points = series.map(([, value], i) => [series.length === 1 ? 50 : 4 + i * 92 / (series.length - 1), 89 - value * 76 / max]);
    return <div className="slide-line">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Evolução de respostas">
        <path d="M4 89H96 M4 51H96 M4 13H96" stroke="currentColor" strokeOpacity=".16" strokeWidth=".7" />
        <polyline points={points.map(([x,y]) => x + ',' + y).join(' ')} fill="none" stroke="var(--slide-accent)" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
        {points.map(([x,y], i) => <circle key={i} cx={x} cy={y} r={1.7} fill="var(--slide-accent)"><title>{series[i][0] + ': ' + series[i][1]}</title></circle>)}
      </svg>
      <div>{series.map(([label]) => <small key={label}>{label}</small>)}</div>
    </div>;
  }
  return <div className={'slide-chart ' + style}>{series.map(([label, value]) =>
    <div key={label} title={label + ': ' + value}><span>{label}</span><i style={{ '--ratio': value * 100 / max + '%' } as CSSProperties} /><strong>{value}</strong></div>)}</div>;
}
function SlideCanvas({ slide, deck, data, selected, onSelect, onChange, onImage, miniature = false }: {
  slide: Slide; deck: Deck; data?: DeckData; selected?: string; onSelect?: (id: string) => void;
  onChange?: (id: string, patch: Partial<Block>) => void; onImage?: (id: string) => void; miniature?: boolean;
}) {
  const theme = themes[deck.theme];
  const resolved = dataset(deck, data);
  const frame = useRef<HTMLDivElement>(null);
  const [writing, setWriting] = useState<{ id: string; original: string } | null>(null);
  function activate(item: Block) {
    if (!onChange) return;
    onSelect?.(item.id);
    if (item.kind === 'image') onImage?.(item.id);
    else if (['title','text','quote'].includes(item.kind)) setWriting({ id: item.id, original: item.text });
  }
  const drag = useRef<{ item: Block; startX: number; startY: number; resize: boolean } | undefined>(undefined);
  function grip(event: PointerEvent<HTMLElement>, item: Block, resize = false) {
    if (!onChange || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { item, startX: event.clientX, startY: event.clientY, resize };
    onSelect?.(item.id);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state || !frame.current) return;
    const rect = frame.current.getBoundingClientRect();
    const dx = (event.clientX - state.startX) / rect.width * 100;
    const dy = (event.clientY - state.startY) / rect.height * 100;
    const { item } = state;
    onChange?.(item.id, state.resize ? { ...changeArea(item, 'w', item.w + dx), ...changeArea(item, 'h', item.h + dy) } :
      { ...changeArea(item, 'x', item.x + dx), ...changeArea(item, 'y', item.y + dy) });
  }
  return <div className={'slide-canvas ' + (miniature ? 'miniature' : '') + (onChange ? ' is-editable' : '')}
    ref={frame} onPointerMove={move} onPointerUp={() => { drag.current = undefined; }} onPointerCancel={() => { drag.current = undefined; }}
    style={{ '--slide-bg': '#' + (slide.background || theme.bg), '--slide-text': '#' + theme.text,
      '--slide-accent': '#' + theme.accent, '--slide-panel': '#' + theme.panel } as CSSProperties}>
    {slide.blocks.map(item => {
      const editing = !!onChange && writing?.id === item.id;
      const content = editing ? <textarea className="slide-inline-text" autoFocus aria-label="Editar texto no slide"
        maxLength={item.kind === 'title' ? 180 : 1500} value={item.text} onFocus={e => e.currentTarget.select()}
        onChange={e => onChange?.(item.id, { text: e.target.value })}
        onBlur={() => setWriting(null)} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
            e.preventDefault();
            if (e.key === 'Escape') onChange?.(item.id, { text: writing.original });
            const parent = e.currentTarget.parentElement; setWriting(null); parent?.focus();
          }
        }} /> : ['title','text','quote'].includes(item.kind) ?
        <div className="slide-written">{item.kind === 'quote' && '“'}{item.text}{item.kind === 'quote' && '”'}</div> :
        item.kind === 'image' ? <SlideAsset item={item} data={data} /> :
        item.kind === 'chart' ? <SlideChart style={item.style} series={resolved.series(item.source)} /> :
        item.kind === 'metrics' ? <div className="slide-metrics">{resolved.metrics.map(([label, value]) => <div key={label}><strong>{value}</strong><small>{label}</small></div>)}</div> :
        <table className="slide-table"><thead><tr><th>Categoria</th><th>Respostas</th></tr></thead><tbody>
          {resolved.series(item.source).slice(0,8).map(([name,value]) => <tr key={name}><td>{name}</td><td>{value}</td></tr>)}</tbody></table>;
      return <div key={item.id} className={'slide-block ' + item.kind + (selected === item.id ? ' picked' : '')}
        role={onSelect && !editing ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? 'Selecionar ' + blockKinds[item.kind].toLowerCase() : undefined}
        style={{ left: item.x + '%', top: item.y + '%', width: item.w + '%', height: item.h + '%', textAlign: item.align,
          color: item.color ? '#' + item.color : undefined, fontSize: item.size / 9.6 + 'cqw' }}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === 'F2') { event.preventDefault(); activate(item); } else if (event.key === ' ') { event.preventDefault(); onSelect?.(item.id); } }}
        onDoubleClick={() => activate(item)}
        onPointerDown={event => grip(event, item)} onClick={() => onSelect?.(item.id)}>
        {content}{selected === item.id && onChange && !editing && <span className="resize-grip" aria-hidden="true" onPointerDown={event => grip(event, item, true)} />}
      </div>;
    })}
    {!slide.blocks.length && !miniature && <div className="blank-slide">Adicione elementos ao slide.</div>}
  </div>;
}

function SeriesOptions({ data }: { data?: DeckData }) {
  return <><option value="channels">Respostas por canal</option><option value="dates">Evolução por dia</option>
    {data && chartQuestions(data.version).map(q => <option key={q.id} value={'q:' + q.id}>{q.title}</option>)}</>;
}
function ChartComposer({ data, full, insert }: { data: DeckData; full: boolean; insert: (source: string, style: Block['style']) => void }) {
  const [source, setSource] = useState('channels');
  const [style, setStyle] = useState<Block['style']>('bar');
  return <div className="stack"><label>Série de dados<select value={source} onChange={e => setSource(e.target.value)}><SeriesOptions data={data} /></select></label>
    <label>Formato do gráfico<select value={style} onChange={e => setStyle(e.target.value as Block['style'])}>
      <option value="bar">Barras</option><option value="column">Colunas</option><option value="line">Linha</option></select></label>
    <button type="button" disabled={full} onClick={() => insert(source, style)}>Inserir gráfico</button></div>;
}
function SlideProperties({ item, data, update, remove, chooseImage }: { item: Block; data?: DeckData; update: (patch: Partial<Block>) => void; remove: () => void; chooseImage: () => void }) {
  const written = ['title','text','quote'].includes(item.kind);
  const sourced = item.kind === 'chart' || item.kind === 'table';
  return <div className="stack">
    <h3>{blockKinds[item.kind]}</h3>
    {written && <label>Conteúdo do elemento<textarea rows={5} maxLength={item.kind === 'title' ? 180 : 1500} value={item.text}
      onChange={event => update({ text: event.target.value })} /></label>}
    {written && <label>Alinhamento<select aria-label="Alinhamento" value={item.align} onChange={event => update({ align: event.target.value as Block['align'] })}>
      <option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option></select></label>}
    {item.kind !== 'image' && <div className="form-row"><label>Tamanho do texto<input type="number" min={8} max={80} value={item.size}
      onChange={event => update({ size: clip(Number(event.target.value), 8, 80) })} /></label>
      <label>Cor do elemento<input type="color" value={'#' + (item.color || 'a98049')} onChange={event => update({ color: event.target.value.slice(1) })} /></label></div>}
    {sourced && <label>Dados do elemento<select aria-label="Dados do elemento" value={item.source} onChange={event => update({ source: event.target.value })}>
      <SeriesOptions data={data} />
      {item.source.startsWith('q:') && (!data || !chartQuestions(data.version).some(question => 'q:' + question.id === item.source)) && <option value={item.source}>Pergunta indisponível</option>}
    </select></label>}
    {item.kind === 'chart' && <label>Estilo do gráfico<select aria-label="Estilo do gráfico" value={item.style} onChange={event => update({ style: event.target.value as Block['style'] })}>
      <option value="bar">Barras</option><option value="column">Colunas</option><option value="line">Linha</option>
    </select></label>}
    {item.kind === 'image' && <>
      <label>Fonte da imagem<select aria-label="Fonte da imagem" value={item.image} onChange={event => update({ image: event.target.value })}>
        <option value="crest">Escudo oficial</option><option value="limeirao">Arquibancada</option><option value="editorial">Retrato editorial</option><option value="cover">Capa da pesquisa</option>
        {item.image.startsWith('local:') && <option value={item.image}>Imagem deste dispositivo</option>}
      </select></label>
      <button type="button" onClick={chooseImage}>Carregar imagem</button>
      <small className="muted">Arquivos locais ficam neste navegador e são incorporados ao PowerPoint.</small>
    </>}
    <details><summary>Posição e tamanho</summary><div className="slide-area">
      {(Object.keys(areaLabels) as RangeKey[]).map(key => <label key={key}>{areaLabels[key]}<input type="number" min={0} max={100} value={item[key]}
        onChange={event => update(changeArea(item, key, Number(event.target.value)))} /></label>)}
    </div></details>
    <button className="danger" type="button" onClick={remove}>Remover elemento</button>
  </div>;
}

function Present({ deck, initial, data, close }: { deck: Deck; initial: string; data?: DeckData; close: () => void }) {
  const [index, setIndex] = useState(Math.max(0, deck.slides.findIndex(slide => slide.id === initial)));
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => { modal.current?.showModal(); }, []);
  return <dialog className="present-dialog" ref={modal} onCancel={event => { event.preventDefault(); close(); }}
    onKeyDown={event => {
      if (event.key === 'ArrowRight') setIndex(index => Math.min(deck.slides.length - 1, index + 1));
      if (event.key === 'ArrowLeft') setIndex(index => Math.max(0, index - 1));
    }} aria-label="Prévia da apresentação">
    <SlideCanvas slide={deck.slides[index]} deck={deck} data={data} />
    <div className="actions">
      <button type="button" disabled={!index} onClick={() => setIndex(index - 1)}>Anterior</button>
      <small>{index + 1} / {deck.slides.length}</small>
      <button type="button" disabled={index >= deck.slides.length - 1} onClick={() => setIndex(index + 1)}>Próximo</button>
      <button type="button" onClick={close}>Fechar prévia</button>
    </div>
  </dialog>;
}

function DeckEditor({ original, source, list, canEdit }: { original?: DeckSummary; source?: string; list: Survey[]; canEdit: boolean }) {
  const [deck, setDeck] = useState<Deck>(() => original ?? { ...emptyDeck(), surveyId: source || '' });
  const [saved, setSaved] = useState(original);
  const [active, setActive] = useState(deck.slides[0].id);
  const [itemId, setItemId] = useState('');
  const [layout, setLayout] = useState<Layout>('content');
  const [element, setElement] = useState<BlockKind>('text');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [pending, setPending] = useState('');
  const [presentation, setPresentation] = useState(false);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [removed, setRemoved] = useState<{ slide: Slide; index: number } | null>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const imageTarget = useRef('');
  const versionResource = useResource(() => deck.surveyId ? versions(deck.surveyId) : Promise.resolve([]), deck.surveyId);
  const version = versionResource.data?.find(item => item.id === deck.versionId) ?? versionResource.data?.[0];
  const dataResource = useResource(() => version ? deckData(deck.surveyId, version) : Promise.resolve(undefined), deck.surveyId + ':' + (version?.id ?? ''));
  const data = dataResource.data;
  const index = Math.max(0, deck.slides.findIndex(slide => slide.id === active));
  const current = deck.slides[index];
  const item = current.blocks.find(element => element.id === itemId);
  const patch = (change: Partial<Deck>) => setDeck(previous => ({ ...previous, ...change }));
  function editSlide(change: Partial<Slide>) {
    setDeck(previous => ({ ...previous, slides: previous.slides.map(slide => slide.id === current.id ? { ...slide, ...change } : slide) }));
  }
  function editItem(id: string, change: Partial<Block>) {
    setDeck(previous => ({ ...previous, slides: previous.slides.map(slide => slide.id === current.id ? {
      ...slide, blocks: slide.blocks.map(item => item.id === id ? { ...item, ...change } : item)
    } : slide) }));
  }
  function addSlide(next: Slide) {
    if (deck.slides.length >= 30) return;
    patch({ slides: [...deck.slides.slice(0,index + 1), next, ...deck.slides.slice(index + 1)] });
    setActive(next.id); setItemId('');
  }
  function selectSlide(id: string) { setActive(id); setItemId(''); }
  function chooseImage(id: string) {
    imageTarget.current = id; uploadInput.current?.click();
  }
  function openSlideMenu(slide: Slide, trigger: HTMLElement, x?: number, y?: number) {
    if (!canEdit || pending) return;
    const rect = trigger.getBoundingClientRect();
    selectSlide(slide.id);
    setMenu({ id: slide.id, trigger, x: x ?? rect.left, y: y ?? rect.bottom });
  }
  function focusSlide(id: string) { requestAnimationFrame(() => {
    if (!document.querySelector('.question-menu')) document.getElementById('thumb-' + id)?.focus();
  }); }
  function position(direction: number) {
    const slides = [...deck.slides];
    slides.splice(index + direction, 0, slides.splice(index, 1)[0]);
    patch({ slides });
  }
  async function perform(label: string, work: () => Promise<void>) {
    setError(''); setInfo(''); setPending(label);
    try { await work(); }
    catch (error) { setError(message(error)); }
    finally { setPending(''); }
  }
  const footer = deck.slides.some(slide => slide.blocks.some(block => block.kind === 'image' && block.image.startsWith('local:')));
  const waitingData = !!deck.surveyId && (!versionResource.data || (!!version && !data && !dataResource.error));
  const actions: MenuAction[] = [
    { icon: 'edit', label: 'Renomear slide', run: () => { const input = document.querySelector<HTMLInputElement>('#slide-name'); input?.focus(); input?.select(); } },
    { icon: 'duplicate', label: 'Duplicar slide', disabled: deck.slides.length >= 30, run: () => {
      const copy = { ...current, id: token(), name: current.name.slice(0,92) + ' (cópia)', blocks: current.blocks.map(b => ({ ...b, id: token() })) };
      addSlide(copy); focusSlide(copy.id);
    } },
    { icon: 'up', label: 'Mover para cima', disabled: !index, run: () => { position(-1); focusSlide(current.id); } },
    { icon: 'down', label: 'Mover para baixo', disabled: index === deck.slides.length - 1, run: () => { position(1); focusSlide(current.id); } },
    { icon: 'remove', label: 'Excluir slide', disabled: deck.slides.length < 2, run: () => {
      const slides = deck.slides.filter(s => s.id !== current.id);
      const neighbor = slides[Math.min(index, slides.length - 1)];
      setRemoved({ slide: current, index }); patch({ slides }); selectSlide(neighbor.id); focusSlide(neighbor.id);
    } },
  ];
  return <div className="studio">
    <PageHead title="Report Studio" description={deck.title} actions={<ActionLink to="/slides">Apresentações</ActionLink>} />
    <div className="card builder-toolbar">
      <div className="actions">
        <button type="button" onClick={() => setPresentation(true)}>Apresentar</button>
        <button type="button" disabled={!!pending || waitingData} onClick={() => void perform('Gerando PowerPoint…', async () => {
          const warnings = await exportDeck(deck, data);
          setInfo(warnings.length ? 'PowerPoint gerado. Não foi possível incorporar imagens em: ' + warnings.join(', ') : 'PowerPoint gerado.');
        })}>Baixar PowerPoint</button>
      </div>
      {canEdit && <button className="primary" type="button" disabled={!!pending} onClick={() => void perform('Salvando…', async () => {
        const id = await saveDeck({ ...deck, versionId: version?.id ?? '' }, saved);
        if (!saved) go('/slides/' + id);
        else { setSaved(await loadDeck(id)); setInfo('Apresentação salva.'); }
      })}>Salvar apresentação</button>}
    </div>
    {pending && <p role="status">{pending}</p>}{info && <p className="notice" role="status">{info}</p>}{error && <ErrorNotice>{error}</ErrorNotice>}
    <details id="deck-config" className="studio-config" open={!original}><summary>Configurar apresentação</summary>
    <fieldset className="card studio-setup" disabled={!canEdit || !!pending}>
      <legend className="sr-only">Dados da apresentação</legend>
      <label>Nome da apresentação<input maxLength={100} value={deck.title} onChange={event => patch({ title: event.target.value })} /></label>
      <label>Tema<select aria-label="Tema" value={deck.theme} onChange={event => patch({ theme: event.target.value as Theme })}>
        {Object.entries(themes).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
      <label>Pesquisa vinculada<select aria-label="Pesquisa vinculada" value={deck.surveyId} onChange={event => patch({ surveyId: event.target.value, versionId: '', channel: '' })}>
        <option value="">Sem pesquisa vinculada</option>{list.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      {!!versionResource.data?.length && <label>Versão dos dados<select aria-label="Versão dos dados" value={version?.id}
        onChange={event => patch({ versionId: event.target.value, channel: '' })}>{versionResource.data.map((item, i, entries) =>
          <option key={item.id} value={item.id}>Versão {entries.length - i} · {dateLabel(item.publishedAt)}</option>)}</select></label>}
      {!!data?.channels.length && <label>Canal dos dados<select aria-label="Canal dos dados" value={deck.channel}
        onChange={event => patch({ channel: event.target.value })}><option value="">Todos os canais</option>{data.channels.map(channel => <option key={channel}>{channel}</option>)}</select></label>}
      {version && <button type="button" onClick={() => {
        const slides = generatedSlides(version);
        const started = deck.title !== 'Apresentação sem título' || deck.slides.length > 1 || deck.slides[0].name !== 'Apresentação sem título';
        patch({ title: started ? deck.title : version.title, slides: started ? [...deck.slides, ...slides] : slides });
        selectSlide(slides[0].id);
      }} disabled={deck.slides.length > 21}>Gerar slides da pesquisa</button>}
    </fieldset></details>
    {(versionResource.error || dataResource.error) && <ErrorNotice>{versionResource.error || dataResource.error}</ErrorNotice>}
    {waitingData && <small role="status" className="muted">Carregando dados da apresentação…</small>}
    {deck.surveyId && versionResource.data?.length === 0 && <small className="muted">A pesquisa selecionada ainda não tem versão publicada.</small>}
    {data?.limited && <p className="notice">Os slides usam até as 1.000 respostas mais recentes da versão.</p>}
    <div className="studio-grid">
      <aside className="card slide-rail">
        <h2>Slides <small>{deck.slides.length}</small></h2>
        <div className="slide-thumbnails">{deck.slides.map((slide, index) => <div className="slide-thumb-wrap" key={slide.id}>
          <button id={'thumb-' + slide.id} type="button" className="slide-thumb" aria-pressed={current.id === slide.id}
          onContextMenu={e => { if (canEdit && !pending) { e.preventDefault(); openSlideMenu(slide, e.currentTarget, e.clientX, e.clientY); } }}
          onKeyDown={e => { if (canEdit && !pending && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); openSlideMenu(slide, e.currentTarget); } }}
          onClick={() => selectSlide(slide.id)}><div aria-hidden="true"><SlideCanvas slide={slide} deck={deck} data={data} miniature /></div><span>{index + 1}. {slide.name}</span></button>
          {canEdit && <button type="button" className="thumb-actions" disabled={!!pending} aria-label={'Ações do slide ' + (index + 1)}
            aria-haspopup="menu" aria-expanded={menu?.id === slide.id} onClick={e => openSlideMenu(slide, e.currentTarget)}>•••</button>}</div>)}</div>
        {canEdit && <div className="stack">
          <label>Layout de novo slide<select aria-label="Layout de novo slide" value={layout} onChange={event => setLayout(event.target.value as Layout)}>
            {Object.entries(layoutNames).map(([key,value]) => <option key={key} value={key}>{value}</option>)}</select></label>
          <button type="button" disabled={deck.slides.length >= 30 || !!pending} onClick={() => addSlide(makeSlide(layout))}>＋ Adicionar slide</button></div>}
      </aside>
      <div className="stack studio-workarea">
        {removed && <div className="actions"><small role="status">Slide excluído</small><button type="button" disabled={!!pending || deck.slides.length >= 30} onClick={() => {
          const slides = [...deck.slides]; slides.splice(removed.index, 0, removed.slide); patch({ slides }); selectSlide(removed.slide.id); setRemoved(null);
        }}>Desfazer exclusão</button></div>}
        <SlideCanvas key={current.id} slide={current} deck={deck} data={data} selected={canEdit ? itemId : undefined} onSelect={canEdit ? setItemId : undefined} onChange={canEdit && !pending ? editItem : undefined} onImage={chooseImage} />
        {canEdit && <small className="muted">Arraste para posicionar. Clique duas vezes no texto para editar ou na imagem para trocar.</small>}
      </div>
      {canEdit && <fieldset className="card slide-properties" disabled={!!pending}>
        <legend className="sr-only">Propriedades do slide</legend>
        <h2>Propriedades</h2>
        <label>Nome do slide<input id="slide-name" maxLength={100} value={current.name} onChange={event => editSlide({ name: event.target.value })} /></label>
        <label>Cor de fundo<input type="color" value={'#' + (current.background || themes[deck.theme].bg)} onChange={event => editSlide({ background: event.target.value.slice(1) })} /></label>
        <label>Novo elemento<select aria-label="Novo elemento" value={element} onChange={event => setElement(event.target.value as BlockKind)}>
          {Object.entries(blockKinds).map(([key, name]) => <option value={key} key={key}>{name}</option>)}</select></label>
        <button type="button" disabled={current.blocks.length >= 15} onClick={() => {
          const next = block(element, { text: ['title','text','quote'].includes(element) ? blockKinds[element] : '', h: 28 });
          editSlide({ blocks: [...current.blocks, next] }); setItemId(next.id);
        }}>＋ Inserir elemento</button>
        {!!current.blocks.length && <label>Elemento selecionado<select aria-label="Elemento selecionado" value={itemId} onChange={event => setItemId(event.target.value)}>
          <option value="">Selecionar elemento</option>{current.blocks.map((item,index) => <option value={item.id} key={item.id}>{index + 1}. {blockKinds[item.kind]}</option>)}</select></label>}
        <details className="chart-composer"><summary>Gráfico com dados da pesquisa</summary>
          {data ? <ChartComposer key={data.version.id} data={data} full={current.blocks.length >= 15} insert={(source, style) => {
            const chart = block('chart', { source, style }); editSlide({ blocks: [...current.blocks, chart] }); setItemId(chart.id);
          }} /> : <button type="button" onClick={() => { const config = document.querySelector<HTMLDetailsElement>('#deck-config');
            if (config) { config.open = true; config.querySelector<HTMLElement>('[aria-label="Pesquisa vinculada"]')?.focus(); }
          }}>Selecionar pesquisa publicada</button>}</details>
        <input ref={uploadInput} hidden type="file" aria-label="Arquivo de imagem" accept="image/png,image/jpeg,image/webp" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ''; const target = imageTarget.current;
          if (file && target) void perform('Preparando imagem…', async () => {
            const id = token(); await saveLocalImage(id, await localSlideImage(file)); editItem(target, { image: 'local:' + id });
          });
        }} />
        {item && <SlideProperties key={item.id} item={item} data={data} update={change => editItem(item.id, change)} chooseImage={() => chooseImage(item.id)}
          remove={() => { editSlide({ blocks: current.blocks.filter(block => block.id !== item.id) }); setItemId(''); }} />}
      </fieldset>}
    </div>
    {footer && <p className="notice">Imagens importadas ficam neste navegador. O arquivo PowerPoint pode ser aberto em outros dispositivos.</p>}
    {presentation && <Present deck={deck} initial={current.id} data={data} close={() => setPresentation(false)} />}
    {menu && canEdit && !pending && menu.id === current.id && <ContextMenu label="Ações do slide" anchor={menu} actions={actions} close={() => setMenu(null)} />}
  </div>;
}

function ExistingDeck({ id, surveys, canEdit }: { id: string; surveys: Survey[]; canEdit: boolean }) {
  const resource = useResource(() => loadDeck(id), id);
  if (resource.error) return <ErrorNotice>{resource.error}</ErrorNotice>;
  if (!resource.data) return <Busy />;
  return <DeckEditor original={resource.data} list={surveys} canEdit={canEdit} />;
}

function DeckList({ canEdit }: { canEdit: boolean }) {
  const resource = useResource(presentationList, 'presentation-list');
  return <>
    <PageHead title="Apresentações" actions={canEdit && <ActionLink to="/slides/nova" primary>Nova apresentação</ActionLink>} />
    {resource.error ? <ErrorNotice>{resource.error}<button type="button" onClick={resource.reload}>Tentar novamente</button></ErrorNotice> :
      !resource.data ? <Busy /> : !resource.data.length ? <Empty title="Nenhuma apresentação salva"><p>Comece de uma pesquisa publicada ou crie seus próprios slides.</p></Empty> :
      <div className="decks-list">{resource.data.map(item => <article key={item.id} className="card stack">
        <h2>{item.title}</h2><small className="muted">{item.count} slides · {dateLabel(item.updatedAt)}</small>
        <ActionLink to={'/slides/' + item.id}>Abrir apresentação</ActionLink>
      </article>)}</div>}
  </>;
}

export default function ReportStudio({ id, source, surveys, canEdit }: { id: string; source: string; surveys: Survey[]; canEdit: boolean }) {
  if (!id) return <DeckList canEdit={canEdit} />;
  if (id === 'nova') return canEdit ? <DeckEditor source={source} list={surveys} canEdit /> : <Empty title="Seu perfil tem acesso de leitura." />;
  return <ExistingDeck id={id} surveys={surveys} canEdit={canEdit} />;
}
