import { auth, useEmulators } from './firebase';
import { validImage } from './domain';
import hero from '../prototype/assets/leao-editorial.webp';
import stands from '../prototype/assets/arquibancada-motion.webp';

const builtIn = { editorial: hero, limeirao: stands };
const hosts = (import.meta.env.VITE_IMAGE_HOSTS || 'interdelimeira.com,www.interdelimeira.com').split(',').map((host: string) => host.trim().toLowerCase());
export const allowLocalMedia = useEmulators && location.origin === 'http://127.0.0.1:5173';

export function imageSource(src: string) {
  if (!validImage(src, hosts)) return undefined;
  return Object.hasOwn(builtIn, src) ? builtIn[src as keyof typeof builtIn] : src;
}

async function resize(file: File, type: 'image/webp' | 'image/jpeg' | 'image/png', limit: number) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > 12_000_000)
    throw new Error('Selecione JPG, PNG ou WebP de até 12 MB.');
  const source = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    for (const width of [1600, 1280, 960, 640]) {
      const ratio = Math.min(1, width / Math.max(source.width, source.height));
      canvas.width = Math.max(1, Math.round(source.width * ratio));
      canvas.height = Math.max(1, Math.round(source.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) break;
      if (type === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); }
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.8));
      if (blob && blob.type === type && blob.size <= limit) return blob;
    }
  } finally { source.close(); }
  throw new Error('Não foi possível preparar a imagem. Tente um arquivo menor.');
}

export async function uploadLocalCover(file: File) {
  const user = auth.currentUser;
  if (!allowLocalMedia || !user) throw new Error('Envio disponível para editores no ambiente de testes.');
  const cover = await resize(file, 'image/webp', 350_000);
  const response = await fetch('/__local-media', {
    method: 'POST', body: cover, headers: { 'Content-Type': cover.type, Authorization: 'Bearer ' + await user.getIdToken() }
  });
  const result = await response.json();
  if (!response.ok || typeof result.src !== 'string' || !imageSource(result.src)) throw new Error(result.error || 'Falha ao salvar a imagem.');
  return result.src as string;
}

export async function localSlideImage(file: File) {
  const blob = await resize(file, file.type === 'image/png' ? 'image/png' : 'image/jpeg', 650_000);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}
