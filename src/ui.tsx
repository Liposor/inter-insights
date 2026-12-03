import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth, useEmulators } from './firebase';
import crestFile from '../prototype/assets/escudo.png';

export const dateLabel = (value: number) => value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(value) : '—';
export const numberLabel = (value: number) => new Intl.NumberFormat('pt-BR').format(value);
export const go = (path: string) => { location.hash = path; };
export const absoluteLink = (path: string) => location.href.split('#')[0] + '#' + path;
export function message(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  const known: Record<string, string> = {
    'auth/invalid-credential': 'E-mail ou senha inválidos.',
    'auth/network-request-failed': 'Não foi possível conectar à autenticação.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde e tente novamente.',
    'auth/operation-not-allowed': 'Este modo de autenticação está desabilitado no projeto Firebase.',
    'permission-denied': 'A operação foi negada. Verifique seu acesso e a validade do link.',
    unavailable: 'Não foi possível conectar ao banco. Verifique a conexão e tente novamente.',
    'failed-precondition': 'Esta consulta precisa dos índices definidos no projeto Firebase.'
  };
  return (code && known[code]) || (error instanceof Error ? error.message : 'Ocorreu uma falha. Tente novamente.');
}

export function useResource<T>(load: () => Promise<T>, key: string) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  const request = key + ':' + revision;
  useEffect(() => {
    let alive = true;
    load().then(data => { if (alive) setResult({ key: request, data }); })
      .catch(error => { if (alive) setResult({ key: request, error: message(error) }); });
    return () => { alive = false; };
  }, [request]);
  return {
    data: result?.key === request ? result.data : undefined,
    error: result?.key === request ? result.error : undefined,
    reload: () => setRevision(revision => revision + 1)
  };
}

export function Crest({ width = 30 }: { width?: number }) {
  return <img className="crest" src={crestFile} width={width} height={Math.round(width * 1555 / 1104)} alt="Escudo da Internacional de Limeira" />;
}
export const Busy = () => <div className="empty" role="status"><span className="loader" />Carregando…</div>;
export const ErrorNotice = ({ children }: { children: ReactNode }) => <p className="notice error" role="alert">{children}</p>;
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <section className="card empty"><h2>{title}</h2>{children}</section>;
}
export function PageHead({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>;
}
export function ActionLink({ to, children, primary = false }: { to: string; children: ReactNode; primary?: boolean }) {
  return <a className={'button' + (primary ? ' primary' : '')} href={'#' + to}>{children}</a>;
}
export async function copyText(text: string) {
  if (!navigator.clipboard) throw new Error('O navegador não autorizou copiar. Selecione e copie o endereço.');
  await navigator.clipboard.writeText(text);
}
export function download(name: string, body: Blob) {
  const url = URL.createObjectURL(body);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Login({ reset }: { reset: boolean }) {
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') || '').trim();
    setError('');
    setInfo('');
    setPending(true);
    try {
      if (reset) {
        await sendPasswordResetEmail(auth, email);
        setInfo(useEmulators ? 'Pedido registrado. O emulador exibe o link de recuperação no terminal.' : 'Se o endereço estiver cadastrado, você receberá um e-mail.');
      } else {
        await signInWithEmailAndPassword(auth, email, String(data.get('password') || ''));
        go('/');
      }
    } catch (error) { setError(message(error)); }
    finally { setPending(false); }
  }
  return <main className="login-page">
    <section className="login-box">
      <Crest width={78} />
      <h1>{reset ? 'Recuperar acesso' : 'Acesse o Inter Insights'}</h1>
      <form onSubmit={submit} className="stack">
        <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
        {!reset && <label>Senha<input name="password" type="password" autoComplete="current-password" required /></label>}
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {info && <p className="notice" role="status">{info}</p>}
        <button className="primary" disabled={pending}>{pending ? 'Aguarde…' : reset ? 'Enviar recuperação' : 'Entrar'}</button>
      </form>
      <a className="text-link" href={reset ? '#/login' : '#/recuperar'}>{reset ? 'Voltar ao login' : 'Esqueci minha senha'}</a>
      {import.meta.env.MODE === 'pages' && <p className="local-label">Demonstração local. Pesquisas e respostas ficam neste navegador.</p>}
      {useEmulators && <p className="local-label">Ambiente local de testes</p>}
    </section>
  </main>;
}
