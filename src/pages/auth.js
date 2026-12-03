const key = 'inter-insights:staff';
const listeners = new Set();
const admin = { email: 'admin@inter.exemplo', uid: 'local-admin' };

function refresh(auth) {
  auth.currentUser = localStorage.getItem(key) === admin.uid ? admin : null;
  for (const listener of listeners) listener(auth.currentUser);
}
export function onAuthStateChanged(auth, listener) {
  listeners.add(listener);
  refresh(auth);
  const sync = event => { if (event.key === key || event.key === null) refresh(auth); };
  window.addEventListener('storage', sync);
  return () => { listeners.delete(listener); window.removeEventListener('storage', sync); };
}
export async function signInWithEmailAndPassword(auth, email, password) {
  if (email.toLowerCase() !== admin.email || password !== 'InterLocal2026!')
    throw Object.assign(new Error('E-mail ou senha inválidos.'), { code: 'auth/invalid-credential' });
  localStorage.setItem(key, admin.uid);
  refresh(auth);
}
export async function signOut(auth) {
  localStorage.removeItem(key);
  refresh(auth);
}
export async function signInAnonymously(auth) {
  const key = 'inter-insights:respondent';
  const uid = localStorage.getItem(key) || crypto.randomUUID();
  localStorage.setItem(key, uid);
  auth.currentUser = { uid };
  return { user: auth.currentUser };
}
export async function sendPasswordResetEmail() {
  throw new Error('A demonstração usa a senha local fixa.');
}
