import fallbackConfig from '../firebase-applet-config.json';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId: string;
}

export function getFirebaseConfig(): FirebaseClientConfig {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || fallbackConfig.apiKey,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || fallbackConfig.authDomain,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || fallbackConfig.projectId,
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || fallbackConfig.storageBucket,
    messagingSenderId:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
      fallbackConfig.messagingSenderId,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || fallbackConfig.appId,
    measurementId:
      process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || fallbackConfig.measurementId || '',
    firestoreDatabaseId:
      process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ||
      fallbackConfig.firestoreDatabaseId ||
      '(default)',
  };
}

export function getFirebaseProjectId(): string {
  return getFirebaseConfig().projectId;
}

export function getFirestoreDatabaseId(): string {
  return getFirebaseConfig().firestoreDatabaseId;
}

export function getFirestoreRestDocumentsBaseUrl(): string {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const dbId = encodeURIComponent(firestoreDatabaseId);
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbId}/documents`;
}

export function getFirestoreRestCommitUrl(): string {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const dbId = encodeURIComponent(firestoreDatabaseId);
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbId}/documents:commit`;
}
