import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';

const origin = 'http://127.0.0.1:5173';
const maxSize = 350_000;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const org = process.env.VITE_ORG_ID || env.VITE_ORG_ID || 'inter-limeira';
  const project = process.env.VITE_FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || 'demo-inter-insights';
  const local = (process.env.VITE_USE_EMULATORS || env.VITE_USE_EMULATORS) !== 'false' && /^demo-[a-z0-9-]+$/.test(project) && /^[a-z0-9-]+$/.test(org);
  return {
    ...(mode === 'pages' ? {
      base: '/inter-insights/',
      resolve: { alias: [
        { find: 'firebase/auth', replacement: resolve('src/pages/auth.js') },
        { find: 'firebase/firestore', replacement: resolve('src/pages/store.js') },
        { find: /^\.\/firebase$/, replacement: resolve('src/pages/context.js') }
      ] }
    } : {}),
    plugins: local ? [{
      name: 'inter-insights-local-media',
      configureServer(server) {
        server.middlewares.use('/__local-media', async (req, res) => {
          const finish = (status, body) => {
            res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify(body));
          };
          if (req.method !== 'POST' || req.headers.origin !== origin || req.headers.host !== '127.0.0.1:5173' ||
              req.headers['content-type'] !== 'image/webp') return finish(403, { error: 'Envio reservado ao editor local.' });
          const length = Number(req.headers['content-length']);
          if (!Number.isSafeInteger(length) || length < 16 || length > maxSize) return finish(413, { error: 'Imagem acima do limite de 350 KB.' });
          try {
            const auth = /^Bearer ([A-Za-z0-9._-]+)$/.exec(req.headers.authorization || '')?.[1];
            const uid = auth && JSON.parse(Buffer.from(auth.split('.')[1], 'base64url').toString('utf8')).user_id;
            if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return finish(401, { error: 'Entre de novo para enviar a imagem.' });
            const member = await fetch('http://127.0.0.1:8080/v1/projects/' + project + '/databases/(default)/documents/orgs/' + org + '/members/' + uid, {
              headers: { Authorization: 'Bearer ' + auth }, signal: AbortSignal.timeout(6000)
            });
            if (!member.ok || !['admin', 'editor'].includes((await member.json()).fields?.role?.stringValue))
              return finish(403, { error: 'Somente editores podem salvar a imagem da pesquisa.' });
            const chunks = [];
            let size = 0;
            for await (const chunk of req) {
              size += chunk.length;
              if (size > length || size > maxSize) return finish(413, { error: 'Imagem acima do limite.' });
              chunks.push(chunk);
            }
            const image = Buffer.concat(chunks);
            if (size !== length || image.toString('ascii', 0, 4) !== 'RIFF' || image.toString('ascii', 8, 12) !== 'WEBP')
              return finish(422, { error: 'Arquivo de imagem inválido.' });
            const name = randomUUID().replaceAll('-', '') + '.webp';
            const directory = resolve(server.config.root, 'public', 'media');
            await mkdir(directory, { recursive: true });
            await writeFile(resolve(directory, name), image, { flag: 'wx' });
            return finish(201, { src: '/media/' + name });
          } catch {
            return finish(500, { error: 'Não foi possível salvar a imagem no ambiente local.' });
          }
        });
      }
    }] : []
  };
});
