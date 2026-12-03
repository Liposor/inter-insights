import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

const children = [];
const env = { ...process.env, VITE_USE_EMULATORS: 'true', VITE_FIREBASE_PROJECT_ID: 'demo-inter-insights', VITE_ORG_ID: 'inter-limeira' };
let closing = false;
function launch(args) {
  const child = spawn(process.execPath, args, { stdio: 'inherit', env, windowsHide: true });
  children.push(child);
  return child;
}

async function healthy(url) {
  try { const response = await fetch(url, { signal: AbortSignal.timeout(900) }); return response.ok; }
  catch { return false; }
}

async function ready() {
  for (let i = 0; i < 120; i++) {
    if (closing || children[0].exitCode !== null) throw new Error('Os emuladores foram encerrados durante a inicialização.');
    if (await healthy('http://127.0.0.1:9099/') && await healthy('http://127.0.0.1:8080/')) return;
    await wait(1000);
  }
  throw new Error('Os emuladores demoraram para iniciar. Confira a saída do Firebase CLI.');
}

function stop() {
  closing = true;
  for (const child of children) {
    if (process.platform !== 'win32' && child.exitCode === null) child.kill('SIGINT');
  }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);

try {
  if (await healthy('http://127.0.0.1:9099/') || await healthy('http://127.0.0.1:8080/') || await healthy('http://127.0.0.1:5173/')) {
    throw new Error('Já há um serviço local em uso. Abra http://127.0.0.1:5173/ ou encerre a execução anterior.');
  }
  const emulator = launch(['scripts/emulators.mjs']);
  await ready();
  const seed = launch(['scripts/seed-emulator.mjs']);
  const code = await new Promise((resolve, reject) => { seed.once('exit', resolve); seed.once('error', reject); });
  if (code !== 0) throw new Error('Não foi possível preparar a conta de testes.');
  const web = launch(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort']);
  web.once('exit', code => { if (!closing) { emulator.kill('SIGINT'); process.exitCode = code || 1; } });
  emulator.once('exit', code => { if (!closing) { web.kill(); process.exitCode = code || 1; } });
} catch (error) {
  console.error(error.message);
  if (!closing) {
    for (const child of children) if (child.exitCode === null) child.kill('SIGINT');
    process.exitCode = 1;
  }
}
