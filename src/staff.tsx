import { lazy, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { signOut } from 'firebase/auth';
import { auth, useEmulators } from './firebase';
import type { Role } from './domain';
import { countResponses, effectiveStatus, members, removeMember, roleNames, saveMember, statusNames, surveys } from './repository';
import type { Member, Survey } from './repository';
import Publication, { LinksList } from './distribution';
import SurveyEditor from './survey-editor';
import { SurveyLibrary, SurveySettings, SurveyTable } from './survey-library';
import SurveyResults from './results';
import { Opening } from './opening';
import { ActionLink, Busy, Crest, Empty, ErrorNotice, go, message, numberLabel, PageHead, useResource } from './ui';


const ReportStudio = lazy(() => import('./report-studio'));
const icons = {
  menu: 'M3 5h18v14H3z M9 5v14',
  search: 'M10 17a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm5 0 5 5',
  moon: 'M21 13a9 9 0 1 1-10-10 8 8 0 0 0 10 10z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M12 2v2m0 16v2M2 12h2m16 0h2 M5 5l1 1m12 12 1 1m0-14-1 1M6 18l-1 1',
  user: 'M8 8a4 4 0 1 0 8 0 4 4 0 0 0-8 0zm-3 13v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2',
  home: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  surveys: 'M5 3h10l4 4v14H5zm9 0v5h5M8 12h8m-8 4h7',
  charts: 'M4 19V4m0 15h16M8 15v-3m4 3V8m4 7V5',
  slides: 'M3 4h18v13H3z M12 17v4m-4 0h8',
  more: 'M5 11h.1v1H5zm7 0h.1v1H12zm7 0h.1v1H19z',
  share: 'M9 14l6-4m-5-4h-3a4 4 0 0 0 0 8h2m6-4h2a4 4 0 0 1 0 8h-3',
  settings: 'M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4'
};
function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}

function Overview({ list, canEdit }: { list: Survey[]; canEdit: boolean }) {
  const active = list.filter(survey => effectiveStatus(survey) === 'active');
  const recent = list.slice(0, 12);
  const tracked = [...new Set([...recent, ...list.filter(s => s.goal > 0)])];
  const metrics = useResource(async () => new Map(await Promise.all(tracked.map(async s => [s.id, await countResponses(s.id)] as const))), tracked.map(s => s.id).join(','));
  useEffect(() => { const timer = window.setInterval(metrics.reload,60000); return () => clearInterval(timer); }, []);
  const ranking = recent.map(survey => ({ survey, count: metrics.data?.get(survey.id) ?? 0 })).filter(entry => entry.count > 0)
    .sort((a,b) => b.count - a.count).slice(0,5);
  const colors = { active: 'var(--status-active)', draft: 'var(--status-draft)', paused: 'var(--status-paused)', closed: 'var(--muted)', archived: 'var(--status-archived)' };
  const groups = (Object.keys(colors) as (keyof typeof colors)[]).map(status => ({
    status, count: list.filter(survey => effectiveStatus(survey) === status).length, color: colors[status]
  }));
  let stop = 0;
  const slices = groups.filter(group => group.count).map(group => {
    const from = stop; stop += group.count / list.length * 100;
    return group.color + ' ' + from + '% ' + stop + '%';
  });
  return <>
    <PageHead title="Visão geral" actions={canEdit && <ActionLink to="/pesquisas/nova" primary>Nova pesquisa</ActionLink>} />
    <section className="card metrics dashboard-metrics">
      <div><small>Pesquisas cadastradas</small><strong>{numberLabel(list.length)}</strong></div>
      <div><small>Pesquisas ativas</small><strong>{numberLabel(active.length)}</strong></div>
      <div><small>Respostas nas pesquisas recentes</small><strong>{metrics.data ? numberLabel(recent.reduce((sum,s) => sum + (metrics.data!.get(s.id) ?? 0), 0)) : '—'}</strong></div>
    </section>
    {metrics.error && <ErrorNotice>{metrics.error}</ErrorNotice>}
    <div className="overview-charts">
      <section className="card overview-ranking"><h2>Participação por pesquisa</h2><small className="muted">Até cinco pesquisas com mais respostas entre as doze mais recentes.</small>
        {metrics.data && ranking.length > 0 ? <ol>{ranking.map(({ survey, count }) => <li key={survey.id}><a href={'#/resultados/' + survey.id}>
          <span>{survey.title}</span><strong>{numberLabel(count)}</strong><i aria-hidden="true"><b style={{ width: count / ranking[0].count * 100 + '%' }} /></i>
        </a></li>)}</ol> : <p className="muted">{metrics.error ? 'Contagem indisponível.' : metrics.data ? 'Ainda não há respostas neste recorte.' : 'Carregando respostas…'}</p>}</section>
      <section className="card"><h2>Status das pesquisas</h2><div className="overview-status">
        <div className="status-ring" aria-hidden="true" style={{ background: slices.length ? 'conic-gradient(' + slices.join(',') + ')' : 'var(--line)' }}><span>{numberLabel(list.length)}</span></div>
        <ul>{groups.map(({ status, color, count }) => <li key={status}><i style={{ background: color }} /><span>{statusNames[status]}</span><strong>{numberLabel(count)}</strong></li>)}</ul>
      </div></section>
    </div>
    {list.some(s => s.goal > 0) && <section className="card goal-list"><h2>Metas de respostas</h2>
      {list.filter(s => s.goal > 0).map(s => {
        const n = metrics.data?.get(s.id);
        const percent = n === undefined ? undefined : Math.floor(n / s.goal * 100);
        return <div key={s.id}><a href={'#/resultados/' + s.id}>{s.title}</a>
          <span>{n === undefined ? '—' : numberLabel(n) + ' de ' + numberLabel(s.goal) + ' · ' + percent + '%' + (n >= s.goal ? ' · Meta atingida' : '')}</span>
          <progress aria-label={'Meta de ' + s.title} value={n} max={s.goal} /></div>;
      })}</section>}
    <h2 className="section-heading">Pesquisas recentes</h2>
    <SurveyTable list={list.slice(0, 6)} />
  </>;
}

function MemberAdmin({ uid }: { uid: string }) {
  const resource = useResource(members, 'members');
  const [data, setData] = useState<{ uid: string; name: string; role: Role }>({ uid: '', name: '', role: 'viewer' });
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  async function perform(operation: () => Promise<void>) {
    setWorking(true);
    setError('');
    try { await operation(); resource.reload(); }
    catch (error) { setError(message(error)); }
    finally { setWorking(false); }
  }
  return <>
    <PageHead title="Permissões" description="Defina quem pode acessar e editar os recursos da organização." />
    <div className="card stack">
      <h2>Conceder ou editar acesso</h2>
      <p className="muted">Use o UID de uma conta já criada no Firebase Authentication.</p>
      <form className="form-row" onSubmit={event => {
        event.preventDefault();
        if (data.uid.trim() === uid) { setError('Outra pessoa administradora deve mudar seu acesso.'); return; }
        void perform(async () => {
          if (data.uid.includes('/')) throw new Error('Informe um UID válido.');
          await saveMember(data.uid.trim(), data.name.trim(), data.role);
          setData({ uid: '', name: '', role: 'viewer' });
        });
      }}>
        <label>UID<input required value={data.uid} maxLength={128} onChange={event => setData({ ...data, uid: event.target.value })} /></label>
        <label>Nome<input required value={data.name} maxLength={100} onChange={event => setData({ ...data, name: event.target.value })} /></label>
        <label>Perfil<select value={data.role} onChange={event => setData({ ...data, role: event.target.value as Role })}>
          {Object.entries(roleNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <button className="primary" disabled={working}>Salvar acesso</button>
      </form>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </div>
    {resource.error && <ErrorNotice>{resource.error}</ErrorNotice>}
    {resource.data && <div className="card table-wrap"><table>
      <thead><tr><th>Nome</th><th>Perfil</th><th>Ações</th></tr></thead><tbody>{resource.data.map(member => <tr key={member.id}>
        <td>{member.name}<small>{member.id}</small></td><td>{roleNames[member.role]}</td>
        <td>{member.id === uid ? 'Sua conta' : <div className="actions">
          <button onClick={() => setData({ uid: member.id, name: member.name, role: member.role })}>Editar</button>
          <button className="danger" disabled={working} onClick={() => void perform(() => removeMember(member.id))}>Revogar acesso</button>
        </div>}</td>
      </tr>)}</tbody>
    </table></div>}
  </>;
}

const normalSearch = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
export default function Staff({ user, member, path }: { user: User; member: Member; path: string[] }) {
  const [section, id, tab] = path;
  const list = useResource(surveys, path.join('/'));
  const [folder,setFolder] = useState('all');
  const [, tick] = useState(0);
  useEffect(() => {
    const deadlines = (list.data ?? []).filter(s => s.status === 'active' && s.bin === 'live' && s.closesAt > Date.now()).map(s => s.closesAt);
    if (!deadlines.length) return;
    const timer = window.setTimeout(() => tick(n => n+1), Math.min(2147483647,Math.max(0,Math.min(...deadlines)-Date.now()+1)));
    return () => clearTimeout(timer);
  });
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('inter-insights-theme') || 'light');
  const [profile, setProfile] = useState(false);
  const [search, setSearch] = useState(false);
  const [opening, setOpening] = useState(false);
  const canEdit = ['admin', 'editor'].includes(member.role);
  const canShare = ['admin', 'analyst'].includes(member.role);
  useEffect(() => {
    try {
      const key = 'inter-insights-opening:' + user.uid;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      if (!section && !matchMedia('(prefers-reduced-motion: reduce)').matches) setOpening(true);
    } catch { /* A abertura continua disponível no menu. */ }
  }, [user.uid, section]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('inter-insights-theme', theme);
  }, [theme]);
  useEffect(() => { setMobile(false); setSearch(false); setProfile(false); }, [section, id, tab]);
  useEffect(() => {
    if (!mobile) return;
    function escape(e: KeyboardEvent) { if (e.key === 'Escape') { setMobile(false); document.getElementById('mobile-more')?.focus(); } }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [mobile]);
  const navItems: [string, string, keyof typeof icons][] = [
    ['', 'Visão geral', 'home'], ['pesquisas', 'Pesquisas', 'surveys'], ['resultados', 'Resultados', 'charts'],
    ['slides', 'Apresentações', 'slides'], ['compartilhamentos', 'Compartilhamentos', 'share']
  ];
  if (member.role === 'admin') navItems.push(['permissoes', 'Permissões', 'settings']);
  const live = (list.data ?? []).filter(s => s.bin === 'live');
  const filtered = live.filter(survey => (!status || effectiveStatus(survey) === status) && normalSearch(survey.title).includes(normalSearch(filter)));
  let page;
  if (section === 'pesquisas' && id && tab === 'publicacao') page = <Publication key={id} id={id} canEdit={canEdit} />;
  else if (section === 'pesquisas' && id && tab === 'ajustes') page = <SurveySettings key={id} id={id} uid={user.uid} canEdit={canEdit} />;
  else if (section === 'pesquisas' && id) page = <SurveyEditor key={id} id={id} uid={user.uid} canEdit={canEdit} />;
  else if (section === 'resultados' && id) page = <SurveyResults key={id} id={id} canShare={canShare} />;
  else if (section === 'slides') page = list.error ? <ErrorNotice>{list.error}</ErrorNotice> :
    !list.data ? <Busy /> : <ReportStudio key={id + '/' + tab} id={id} source={tab} surveys={live} canEdit={canEdit || canShare} />;
  else if (section === 'compartilhamentos') page = <>
    <PageHead title="Compartilhamentos" description="Gerencie os links de relatórios agregados." />
    <LinksList kind="reportLinks" canRevoke={canShare} />
  </>;
  else if (section === 'permissoes') page = member.role === 'admin' ? <MemberAdmin uid={user.uid} /> : <Empty title="Acesso restrito" />;
  else if (list.error) page = <ErrorNotice>{list.error} <button onClick={list.reload}>Tentar novamente</button></ErrorNotice>;
  else if (!list.data) page = <Busy />;
  else if (section === 'pesquisas' || section === 'resultados') page = <>
    <PageHead title={section === 'resultados' ? 'Resultados das pesquisas' : 'Pesquisas'} description="Encontre uma pesquisa pelo nome ou status."
      actions={canEdit && section === 'pesquisas' && <ActionLink to="/pesquisas/nova" primary>Nova pesquisa</ActionLink>} />
    <div className="card form-row">
      <label>Buscar pesquisa<input type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Nome da pesquisa" /></label>
      <label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="">Todos os status</option>
        {Object.entries(statusNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </div>
     {section === 'resultados' ? <SurveyTable list={filtered} results /> : <SurveyLibrary live={filtered} trash={list.data.filter(s => s.bin !== 'live')} canEdit={canEdit} reload={list.reload} folder={folder} setFolder={setFolder} />}
  </>;
  else page = <Overview key="overview" list={live} canEdit={canEdit} />;

  return <div className={`app-shell${collapsed ? ' collapsed' : ''}`}>
    <aside className="sidebar" id="staff-sidebar">
      <div className="brand"><Crest /><div><strong>Inter Insights</strong><small>Internacional de Limeira</small></div></div>
      <nav aria-label="Menu administrativo">{navItems.map(([key, title, icon]) =>
        <a href={'#/' + key} key={key} aria-current={(section || '') === key ? 'page' : undefined} onClick={() => setMobile(false)}><Icon name={icon} />{title}</a>)}</nav>
      <button type="button" className="opening-replay" onClick={() => setOpening(true)}><span className="replay-lion" aria-hidden="true" />Abertura institucional</button>
      {useEmulators && <span className="local-mode"><i /> Ambiente local</span>}
    </aside>
    <div className="workspace">
      <header className="topbar">
        <a className="mobile-club" href="#/" aria-label="Inter Insights · Visão geral"><Crest width={21} />Inter Insights</a>
        <button className="glass round" aria-label="Alternar menu lateral" aria-controls="staff-sidebar" onClick={() => setCollapsed(!collapsed)}><Icon name="menu" /></button>
        <div className="glass topbar-actions">
          <button aria-label="Buscar" onClick={() => { setSearch(!search); setProfile(false); }}><Icon name="search" /><span>Buscar</span></button>
          <button className="round" aria-label="Alternar tema" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}><Icon name={theme === 'light' ? 'moon' : 'sun'} /></button>
          <button className="round profile" aria-label="Conta" onClick={() => { setProfile(!profile); setSearch(false); }}><Icon name="user" /></button>
        </div>
        {search && <div className="top-popover card stack"><form className="actions" onSubmit={event => {
          event.preventDefault(); go('/pesquisas'); setSearch(false);
        }}><input type="search" autoFocus aria-label="Buscar" placeholder="Nome da pesquisa" value={filter} onChange={event => setFilter(event.target.value)} /><button className="primary">Abrir busca</button></form>
          {filter && filtered.slice(0, 5).map(item => <a key={item.id} href={'#/pesquisas/' + item.id}>{item.title}</a>)}</div>}
        {profile && <div className="top-popover card stack"><strong>{member.name}</strong><span className="muted">{user.email} · {roleNames[member.role]}</span>
          <button onClick={() => void signOut(auth).then(() => go('/login'))}>Sair</button></div>}
      </header>
      <main id="main" className="workspace-main" key={path.join('/')}>{page}</main>
      <footer>Inter Insights · Internacional de Limeira</footer>
    </div>
    {mobile && <button type="button" className="dock-dismiss" aria-label="Fechar mais opções" onClick={() => setMobile(false)} />}
    <nav className="mobile-dock glass" aria-label="Navegação inferior">
      {navItems.slice(0,4).map(([key,title,icon],i) => <a href={'#/' + key} key={key} aria-label={title} aria-current={(section || '') === key ? 'page' : undefined} onClick={() => setMobile(false)}>
        <Icon name={icon} /><span>{['Início','Pesquisas','Resultados','Slides'][i]}</span></a>)}
      <button id="mobile-more" aria-expanded={mobile} aria-controls={mobile ? 'dock-options' : undefined} className={navItems.slice(4).some(([key]) => key === section) ? 'current' : ''} onClick={() => setMobile(!mobile)}><Icon name="more" /><span>Mais</span></button>
      {mobile && <div id="dock-options" className="dock-options">{navItems.slice(4).map(([key,title,icon]) => <a href={'#/' + key} onClick={() => setMobile(false)} key={key}><Icon name={icon} />{title}</a>)}
        <button onClick={() => { setMobile(false); setOpening(true); }}><span className="replay-lion" aria-hidden="true" />Abertura institucional</button></div>}
    </nav>
    {opening && <Opening manual done={() => setOpening(false)} />}
  </div>;
}
