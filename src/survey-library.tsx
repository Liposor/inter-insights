import { useEffect, useRef, useState } from 'react';
import { createFolder, effectiveStatus, fetchSurvey, folders, listLinks, purgeSurvey, recordVersion, saveSurvey, statusNames, updateSettings, versions } from './repository';
import type { PublicLink, Survey } from './repository';
import { absoluteLink, ActionLink, Busy, copyText, dateLabel, Empty, ErrorNotice, go, message, PageHead, useResource } from './ui';

function ShareSurvey({ survey, close }: { survey: Survey; close: () => void }) {
  const links = useResource(() => listLinks<PublicLink>('publicLinks',survey.id),survey.id);
  const [choice,setChoice] = useState('');
  const [feedback,setFeedback] = useState('');
  const active = (links.data ?? []).filter(link => !link.revoked && link.expiresAt.toMillis() > Date.now());
  const selected = active.find(l => l.id === choice) ?? active[0];
  const address = selected ? absoluteLink('/p/'+selected.id) : '';
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); },[survey.id]);
  return <section className="card stack" aria-label="Compartilhar pesquisa"><div className="split"><h2 ref={heading} tabIndex={-1}>Compartilhar · {survey.title}</h2>
    <button type="button" onClick={close}>Fechar</button></div>
    {links.error ? <ErrorNotice>{links.error}</ErrorNotice> : !links.data ? <Busy /> : selected && effectiveStatus(survey) === 'active' ? <>
      <label>Link de participação<select value={selected.id} onChange={e => {setChoice(e.target.value); setFeedback('');}}>
        {active.map(l => <option key={l.id} value={l.id}>{l.channel} · {dateLabel(l.startsAt.toMillis())}</option>)}</select></label>
      <label>Endereço público<input readOnly value={address} onFocus={e => e.currentTarget.select()} /></label>
      <button type="button" onClick={() => void copyText(address).then(() => setFeedback('Link copiado.')).catch(e => setFeedback(message(e)))}>Copiar link</button>
      {feedback && <small role="status">{feedback}</small>}</> : <p>Sem link aberto para participação.</p>}
    <ActionLink to={'/pesquisas/'+survey.id+'/publicacao'}>Gerenciar publicação e QR Code</ActionLink></section>;
}

export function SurveyTable({ list, results = false, names }: { list: Survey[]; results?: boolean; names?: Map<string,string> }) {
  const [sharing,setSharing] = useState('');
  const selected = list.find(s => s.id === sharing);
  if (!list.length) return <Empty title="Nenhuma pesquisa neste recorte" />;
  return <>{selected && <ShareSurvey key={selected.id} survey={selected} close={() => setSharing('')} />}<div className="card table-wrap"><table>
    <thead><tr><th>Pesquisa</th><th>Status</th><th>Última alteração</th><th>Ações</th></tr></thead>
    <tbody>{list.map(s => <tr key={s.id}><td><a className="survey-title" href={'#/pesquisas/' + s.id}>{s.title}</a>
      <small>{names?.get(s.folder) && names.get(s.folder) + ' · '}{s.questions.length} perguntas</small></td>
      <td><span className="badge">{statusNames[effectiveStatus(s)]}</span></td><td>{dateLabel(s.updatedAt)}</td>
      <td><div className="actions"><ActionLink to={'/resultados/' + s.id}>Ver resultados</ActionLink>{!results && <>
        <button onClick={() => setSharing(s.id)}>Compartilhar</button>
        <ActionLink to={'/pesquisas/' + s.id + '/ajustes'}>Configurações</ActionLink></>}</div></td></tr>)}</tbody>
  </table></div></>;
}

export function SurveyLibrary({ live, trash, canEdit, reload, folder, setFolder }: { live: Survey[]; trash: Survey[]; canEdit: boolean; reload: () => void; folder: string; setFolder: (id: string) => void }) {
  const groups = useResource(folders,'folders');
  const [adding,setAdding] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const names = new Map(groups.data?.map(f => [f.id,f.name]));
  async function perform(action: () => Promise<void>, refresh = true) {
    setBusy(true); setError('');
    try { await action(); if (refresh) reload(); }
    catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  const options = [{ id:'all',name:'Todas' },{ id:'',name:'Sem pasta' },...(groups.data ?? []),...(canEdit ? [{id:'trash',name:'Lixeira'}] : [])];
  return <>
    <div className="split library-nav"><nav aria-label="Pastas de pesquisas">{options.map(f => <button type="button" key={f.id} aria-pressed={folder === f.id} onClick={() => { setFolder(f.id); setError(''); }}>{f.name}</button>)}</nav>
      {canEdit && <button type="button" onClick={() => setAdding(!adding)}>Nova pasta</button>}</div>
    {adding && <form className="form-row" onSubmit={e => {
      e.preventDefault(); const name = String(new FormData(e.currentTarget).get('name')).trim();
      if (!name) return;
      void perform(async () => { const id = await createFolder(name); groups.reload(); setFolder(id); setAdding(false); }, false);
    }}><label>Nome da pasta<input autoFocus name="name" required maxLength={80} /></label><button disabled={busy}>Criar pasta</button></form>}
    {(error || groups.error) && <ErrorNotice>{error || groups.error}</ErrorNotice>}
    {folder === 'trash' ? <section className="stack"><h2>Lixeira</h2>{!trash.length && <p>Nenhuma pesquisa na lixeira.</p>}
      {trash.map(s => <article className="card split" key={s.id}><strong>{s.title}</strong><div className="actions">
        {s.bin === 'trash' && <button disabled={busy} onClick={() => void perform(() => updateSettings(s,{bin:'live'}))}>Restaurar</button>}
        <button className="danger" disabled={busy} onClick={() => {
          if (window.confirm('Excluir permanentemente “' + s.title + '”, suas versões, links e respostas? Esta ação é irreversível.'))
            void perform(() => purgeSurvey(s));
        }}>{s.bin === 'purging' ? 'Concluir exclusão' : 'Excluir permanentemente'}</button></div></article>)}</section> :
      <SurveyTable list={folder === 'all' ? live : live.filter(s => s.folder === folder)} names={names} />}
  </>;
}

function localDate(ms: number) {
  if (!ms) return '';
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function SurveySettings({ id, uid, canEdit }: { id: string; uid: string; canEdit: boolean }) {
  const resource = useResource(() => fetchSurvey(id),id);
  const groups = useResource(folders,'folders');
  const history = useResource(() => versions(id),id);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [feedback,setFeedback] = useState('');
  async function perform(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setFeedback('');
    try { await action(); resource.reload(); setFeedback(success); }
    catch(e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  if (resource.error) return <ErrorNotice>{resource.error}</ErrorNotice>;
  if (!resource.data) return <Busy />;
  const s = resource.data;
  const status = effectiveStatus(s);
  return <><PageHead title="Configurações da pesquisa" description={s.title} actions={<ActionLink to="/pesquisas">Pesquisas</ActionLink>} />
    {(error || groups.error || history.error) && <ErrorNotice>{error || groups.error || history.error}</ErrorNotice>}
    {feedback && <p role="status" className="notice">{feedback}</p>}
    <form key={s.updatedAt + ':' + !!groups.data} onSubmit={e => {
      e.preventDefault(); const values = new FormData(e.currentTarget);
      const end = String(values.get('end') || '');
      void perform(() => updateSettings(s, { folder: String(values.get('folder') ?? s.folder), goal: Number(values.get('goal')), closesAt: end ? new Date(end).getTime() : 0 }), 'Configurações salvas.');
    }}><fieldset className="card stack" disabled={!canEdit || busy}><legend className="sr-only">Organização e coleta</legend>
      <div className="form-row"><label>Pasta<select name="folder" aria-label="Pasta" defaultValue={s.folder} disabled={!groups.data}><option value="">Sem pasta</option>
        {groups.data?.map(f => <option value={f.id} key={f.id}>{f.name}</option>)}</select></label>
        <label>Meta de respostas<input type="number" name="goal" defaultValue={s.goal || ''} min={1} max={100000000} placeholder="Sem meta" /></label>
        <label>Encerramento automático<input type="datetime-local" name="end" defaultValue={localDate(s.closesAt)} /></label></div>
      {canEdit && <button className="primary" disabled={!groups.data}>Salvar configurações</button>}
    </fieldset></form>
    <section className="card stack"><h2>Coleta · {statusNames[status]}</h2>
      {s.closesAt > 0 && <p className="muted">Prazo de participação: {new Date(s.closesAt).toLocaleString('pt-BR')}.</p>}
      {canEdit && <div className="actions">
        {status === 'active' && <button disabled={busy} onClick={() => void perform(() => updateSettings(s,{status:'paused'}),'Coleta pausada.')}>Pausar coleta</button>}
        {['paused','active'].includes(status) && <button disabled={busy} onClick={() => void perform(() => updateSettings(s,{status:'closed'}),'Coleta encerrada.')}>Encerrar agora</button>}
        {!!history.data?.length && ['paused','closed','archived'].includes(status) && <button disabled={busy} onClick={() => void perform(() => updateSettings(s,{status:'active', ...(s.closesAt <= Date.now() ? {closesAt:0} : {})}),'Coleta reaberta.')}>Reabrir coleta</button>}
        <ActionLink to={'/pesquisas/'+id+'/publicacao'}>Compartilhar</ActionLink>
        <button className="danger" disabled={busy} onClick={() => void perform(async () => { await updateSettings(s,{bin:'trash'}); go('/pesquisas'); },'')}>Mover para a lixeira</button>
      </div>}</section>
    <section className="stack"><div className="split"><h2>Versões publicadas</h2>
      {canEdit && <button disabled={busy} onClick={() => void perform(async () => { await recordVersion(s); history.reload(); },'Nova versão registrada.')}>Registrar versão atual</button>}</div>
      {history.data?.length === 0 && <p className="muted">A primeira publicação cria a versão 1.</p>}
      {history.data?.map((v,i,all) => <details className="card" key={v.id}><summary>Versão {all.length-i} · {v.title} · {dateLabel(v.publishedAt)}</summary>
        <p>{v.description}</p><ol>{v.questions.map(q => <li key={q.id}>{q.title}</li>)}</ol>
        {canEdit && <button disabled={busy} onClick={() => {
          if (window.confirm('Substituir o conteúdo do rascunho por esta versão?')) void perform(() => saveSurvey(v,uid,s),'Versão recuperada no rascunho.');
        }}>Usar no rascunho</button>}</details>)}</section>
  </>;
}
