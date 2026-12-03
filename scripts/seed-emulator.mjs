const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
const db = 'http://127.0.0.1:8080/v1/projects/demo-inter-insights/databases/(default)/documents';
const email = 'admin@inter.exemplo';
const password = 'InterLocal2026!';
const body = JSON.stringify({ email, password, returnSecureToken: true });
const headers = { 'Content-Type': 'application/json' };

async function json(response) {
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || response.statusText);
  return result;
}

try {
  let account = await fetch(auth + 'signUp?key=demo-inter-local', { method: 'POST', headers, body });
  if (!account.ok && (await account.clone().json()).error?.message === 'EMAIL_EXISTS') {
    account = await fetch(auth + 'signInWithPassword?key=demo-inter-local', { method: 'POST', headers, body });
  }
  const { localId } = await json(account);
  await json(await fetch(`${db}/orgs/inter-limeira/members/${localId}`, {
    method: 'PATCH',
    headers: { ...headers, Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: { name: { stringValue: 'Administração local' }, role: { stringValue: 'admin' }, updatedAt: { timestampValue: new Date().toISOString() } } })
  }));
  console.log(`Acesso de teste: ${email} / ${password}`);
} catch (error) {
  console.error('Falha ao preparar a conta nos emuladores locais:', error.message);
  process.exitCode = 1;
}
