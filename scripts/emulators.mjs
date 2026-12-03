import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const portable = join(tmpdir(), 'inter-jre21');
const portableJava = existsSync(portable) ? readdirSync(portable).map(name => join(portable, name)).find(path => existsSync(join(path, 'bin', 'java.exe'))) : undefined;
const javaHome = process.env.INTER_JAVA_HOME || portableJava || process.env.JAVA_HOME;
const env = { ...process.env, ...(javaHome ? { JAVA_HOME: javaHome, PATH: join(javaHome, 'bin') + delimiter + process.env.PATH } : {}) };
mkdirSync('.local', { recursive: true });
const data = '.local/emulator-data';
const metadata = 'firebase-export-metadata.json';
// O Firebase CLI pode deixar uma exportação completa na pasta temporária se o Windows bloquear a troca de diretórios.
const candidates = [data, ...readdirSync('.', { withFileTypes: true })
  .filter(entry => entry.isDirectory() && /^firebase-export-\d{13}[\w-]+$/.test(entry.name))
  .map(entry => entry.name)]
  .filter(path => existsSync(join(path, metadata)) && existsSync(join(path, 'auth_export', 'accounts.json'))
    && existsSync(join(path, 'firestore_export', 'firestore_export.overall_export_metadata')))
  .sort((a, b) => statSync(join(b, metadata)).mtimeMs - statSync(join(a, metadata)).mtimeMs);
const args = ['node_modules/firebase-tools/lib/bin/firebase.js', 'emulators:start', '--project', 'demo-inter-insights', '--only', 'auth,firestore', '--export-on-exit', data];
if (candidates.length) {
  args.push('--import', candidates[0]);
  if (candidates[0] !== data) console.log('Restaurando dados da última exportação recuperável do Firebase local.');
}
const cli = spawn(process.execPath, args, { env, stdio: 'inherit', windowsHide: true });
cli.on('error', error => { console.error(error.message); process.exitCode = 1; });
cli.on('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { if (process.platform !== 'win32') cli.kill(signal); });
