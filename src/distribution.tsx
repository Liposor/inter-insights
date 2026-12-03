import { useState } from 'react';
import { changeStatus, effectiveStatus, fetchSurvey, listLinks, publishSurvey, revokeLink, statusNames, versions } from './repository';
import type { PublicLink, ReportLink, SurveyStatus } from './repository';
import { absoluteLink, ActionLink, Busy, copyText, dateLabel, Empty, ErrorNotice, message, PageHead, useResource } from './ui';

function ShareAddress({ address, qr = false }: { address: string; qr?: boolean }) {
  const [data, setData] = useState('');
  const [feedback, setFeedback] = useState('');
  return <div className="stack share-address">
    <input aria-label="Endereço para compartilhar" value={address} readOnly onFocus={event => event.currentTarget.select()} />
    <div className="actions">
      <a className="button" href={address} target="_blank" rel="noreferrer">Abrir</a>
      <button onClick={() => void copyText(address).then(() => setFeedback('Endereço copiado.')).catch(error => setFeedback(message(error)))}>Copiar</button>
      {qr && <button onClick={async () => {
        try { setData(await (await import('qrcode')).toDataURL(address, { width: 280, margin: 2 })); setFeedback(''); }
        catch (error) { setFeedback(message(error)); }
      }}>Gerar QR Code</button>}
    </div>
    {data && <div className="qr"><img src={data} alt="QR Code do endereço para compartilhar" width={160} height={160} /><a download="inter-insights-qr.png" href={data}>Baixar PNG</a></div>}
    {feedback && <small role="status">{feedback}</small>}
  </div>;
}

export function LinksList({ kind, surveyId, canRevoke }: { kind: 'publicLinks' | 'reportLinks'; surveyId?: string; canRevoke: boolean }) {
  const resource = useResource(() => listLinks<PublicLink | ReportLink>(kind, surveyId), kind + (surveyId ?? ''));
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  if (resource.error) return <ErrorNotice>{resource.error} <button onClick={resource.reload}>Tentar novamente</button></ErrorNotice>;
  if (!resource.data) return <Busy />;
  const links = resource.data;
  if (!links.length) return <Empty title="Nenhum link criado" />;
  return <div className="stack">
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {links.map(link => {
      const expired = link.expiresAt.toMillis() <= Date.now();
      return <article className="card stack" key={link.id}>
        <div className="split">
          <div><h3>{link.title}</h3><p className="muted">{'channel' in link ? link.channel : `${link.count} respostas válidas`} · até {dateLabel(link.expiresAt.toMillis())}</p></div>
          <span className="badge">{link.revoked ? 'Revogado' : expired ? 'Expirado' : 'Vigente'}</span>
        </div>
        {!link.revoked && !expired && <ShareAddress address={absoluteLink(`/${kind === 'publicLinks' ? 'p' : 'r'}/${link.id}`)} qr={kind === 'publicLinks'} />}
        {canRevoke && !link.revoked && !expired && <div><button className="danger" disabled={!!pending} onClick={async () => {
          setError('');
          setPending(link.id);
          try { await revokeLink(kind, link.id); resource.reload(); }
          catch (error) { setError(message(error)); }
          finally { setPending(''); }
        }}>{pending === link.id ? 'Revogando…' : 'Revogar link'}</button></div>}
      </article>;
    })}
  </div>;
}

export default function Publication({ id, canEdit }: { id: string; canEdit: boolean }) {
  const resource = useResource(() => fetchSurvey(id), id);
  const [linksRevision, setLinksRevision] = useState(0);
  const published = useResource(() => canEdit ? versions(id) : Promise.resolve([]), id + ':' + linksRevision);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  if (resource.error) return <ErrorNotice>{resource.error}</ErrorNotice>;
  if (!resource.data) return <Busy />;
  const survey = resource.data;
  const status = effectiveStatus(survey);

  async function perform(action: () => Promise<unknown>, success: string, renewLinks = false) {
    setPending(true);
    setFeedback('');
    setError('');
    try {
      await action();
      setFeedback(success);
      resource.reload();
      if (renewLinks) setLinksRevision(revision => revision + 1);
    } catch (error) { setError(message(error)); }
    finally { setPending(false); }
  }
  const change = (status: SurveyStatus, text: string) => void perform(() => changeStatus(id, status), text);
  return <>
    <PageHead title="Publicação" description={`${survey.title} · ${statusNames[status]}`} actions={<>
      <ActionLink to={'/pesquisas/' + id}>Editar pesquisa</ActionLink><ActionLink to={'/resultados/' + id}>Ver resultados</ActionLink>
    </>} />
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {feedback && <p className="notice" role="status">{feedback}</p>}
    {canEdit && <section className="card stack">
      <h2>Criar link de participação</h2>
      <p className="muted">Publique o rascunho para fixar as perguntas ou use uma versão existente para comparar canais no mesmo relatório.</p>
      {published.error && <ErrorNotice>{published.error} <button onClick={published.reload}>Tentar novamente</button></ErrorNotice>}
      <form className="form-row" onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        const selectedVersion = String(data.get('version') || '');
        void perform(() => publishSurvey(id, String(data.get('channel')), Number(data.get('days')), selectedVersion),
          'Pesquisa publicada. O link e o QR Code estão abaixo.', true);
      }}>
        {!!published.data?.length && <label>Versão do link<select name="version" aria-label="Versão do link">
          <option value="">Publicar rascunho atual</option>
          {published.data.map((version,i,all) => <option value={version.id} key={version.id}>Versão {all.length-i} · {version.title} · {dateLabel(version.publishedAt)}</option>)}
        </select></label>}
        <label>Canal<input name="channel" placeholder="Ex.: QR no estádio" maxLength={60} required /></label>
        <label>Validade em dias<input name="days" type="number" min={1} max={30} defaultValue={7} required /></label>
        <button className="primary" disabled={pending || !['draft','active'].includes(status)}>Publicar e gerar link</button>
      </form>
      <div className="actions">
        {status === 'active' && <button disabled={pending} onClick={() => change('paused', 'Pesquisa pausada.')}>Pausar pesquisa</button>}
        {['paused','closed'].includes(status) && <button disabled={pending} onClick={() => change('active', 'Pesquisa reativada.')}>Reativar pesquisa</button>}
        <ActionLink to={'/pesquisas/'+id+'/ajustes'}>Configurações e versões</ActionLink>
        {survey.status !== 'archived' && <button disabled={pending} onClick={() => change('archived', 'Pesquisa arquivada.')}>Arquivar pesquisa</button>}
        {survey.status === 'archived' && <button disabled={pending} onClick={() => change('paused', 'Pesquisa restaurada como pausada.')}>Restaurar pesquisa</button>}
      </div>
    </section>}
    <h2 className="section-heading">Links de participação</h2>
    <LinksList key={linksRevision} kind="publicLinks" surveyId={id} canRevoke={canEdit} />
  </>;
}
