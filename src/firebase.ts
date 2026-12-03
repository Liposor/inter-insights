import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const env = import.meta.env;
export const useEmulators = env.VITE_USE_EMULATORS !== 'false';
export const orgId = env.VITE_ORG_ID || 'inter-limeira';
const projectId = env.VITE_FIREBASE_PROJECT_ID || 'demo-inter-insights';

if (useEmulators && !projectId.startsWith('demo-')) {
  throw new Error('Os emuladores exigem um ID de projeto que comece com demo-.');
}
if (!useEmulators && (!env.VITE_FIREBASE_API_KEY || !env.VITE_FIREBASE_APP_ID || !env.VITE_FIREBASE_AUTH_DOMAIN || projectId.startsWith('demo-'))) {
  throw new Error('Configure os dados do aplicativo Firebase Web em .env.local antes de conectar ao Firebase real.');
}

const config = {
  projectId,
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-inter-local',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  appId: env.VITE_FIREBASE_APP_ID || '1:100000000:web:interinsights'
};
const app = initializeApp(config);
export const auth = getAuth(app);
export const db = getFirestore(app);
let participation: { auth: ReturnType<typeof getAuth>; db: ReturnType<typeof getFirestore> } | undefined;

function connect(localAuth: ReturnType<typeof getAuth>, localDb: ReturnType<typeof getFirestore>) {
  if (!useEmulators) return;
  const host = location.hostname === 'localhost' ? 'localhost' : '127.0.0.1';
  connectAuthEmulator(localAuth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(localDb, host, 8080);
}
connect(auth, db);

export function respondentFirebase() {
  if (!participation) {
    const respondent = initializeApp(config, 'respondent');
    participation = { auth: getAuth(respondent), db: getFirestore(respondent) };
    connect(participation.auth, participation.db);
  }
  return participation;
}
