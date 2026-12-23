import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getFirebaseConfig } from './firebase-env';

const resolvedConfig = getFirebaseConfig();

// Optional same-domain auth proxy for custom domains (e.g., q4r.ir on Vercel)
const useAuthProxy =
  typeof window !== 'undefined' && process.env.NEXT_PUBLIC_FIREBASE_USE_AUTH_PROXY === 'true';

const runtimeFirebaseConfig = {
  apiKey: resolvedConfig.apiKey,
  authDomain: useAuthProxy ? window.location.hostname : resolvedConfig.authDomain,
  projectId: resolvedConfig.projectId,
  storageBucket: resolvedConfig.storageBucket,
  messagingSenderId: resolvedConfig.messagingSenderId,
  appId: resolvedConfig.appId,
  measurementId: resolvedConfig.measurementId || undefined,
};

// Singleton initialization so serverless/SSR never re-initializes Firebase
const app = getApps().length ? getApp() : initializeApp(runtimeFirebaseConfig);

// Pass firestoreDatabaseId explicitly to target the provisioned Enterprise database
export const db = getFirestore(app, resolvedConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let connectionChecked = false;

export async function testConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
