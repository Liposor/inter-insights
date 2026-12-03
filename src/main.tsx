import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { auth } from './firebase';
import { membership } from './repository';
import { Busy, Crest, ErrorNotice, go, Login, useResource } from './ui';
import './styles.css';
import './studios.css';
import './glass.css';

const Staff = lazy(() => import('./staff'));
const Participation = lazy(() => import('./participation'));

function StaffAccess({ user, path }: { user: User; path: string[] }) {
  const access = useResource(() => membership(user.uid), user.uid);
  if (access.error) return <main className="public-page"><ErrorNotice>{access.error}</ErrorNotice><button onClick={access.reload}>Tentar novamente</button></main>;
  if (access.data === undefined) return <Busy />;
  if (!access.data) return <main className="public-page"><Crest /><h1>Acesso restrito</h1><p>Esta conta ainda não tem acesso à organização.</p><button onClick={() => void signOut(auth)}>Sair</button></main>;
  return <Staff user={user} member={access.data} path={path} />;
}

function Protected({ path }: { path: string[] }) {
  const [user, setUser] = useState<User | null | undefined>();
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  if (user === undefined) return <Busy />;
  if (!user) return <Login key="login" reset={false} />;
  return <StaffAccess user={user} path={path} />;
}

function App() {
  const [route, setRoute] = useState(() => location.hash.slice(1) || '/');
  const [section, id, tab] = route.split('/').filter(Boolean);
  useEffect(() => {
    const change = () => { setRoute(location.hash.slice(1) || '/'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return <Suspense fallback={<Busy />}>
    {section === 'p' || section === 'r'
      ? <Participation key={route} kind={section} id={id ?? ''} />
      : section === 'recuperar' ? <Login key="reset" reset />
      : <Protected path={[section || '', id || '', tab || '']} />}
  </Suspense>;
}

if (location.pathname !== '/' && !location.hash && /^\/(p|r)\/[a-f0-9]{32}\/?$/.test(location.pathname)) go(location.pathname);
createRoot(document.getElementById('root')!).render(<App />);
