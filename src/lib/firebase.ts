import { initializeApp } from 'firebase/app';
import { getAuth, indexedDBLocalPersistence, setPersistence } from 'firebase/auth';
import {
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  doc,
  getDocFromServer,
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs
} from 'firebase/firestore';
// Firebase client configuration is deliberately supplied through a local .env
// file. Do not commit a project's Firebase configuration or any credentials.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  ...(import.meta.env.VITE_FIREBASE_DATABASE_URL
    ? { databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL }
    : {}),
};

const app = initializeApp(firebaseConfig);

// Android WebView has one app window. Its multiple-tab cache manager can fail
// during startup and leave Capacitor on a blank screen. A single-tab cache keeps
// offline writes on the device; localStorage remains the safe fallback.
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      { localCache: persistentLocalCache() },
    );
  } catch (error) {
    console.warn('Persistent Firestore cache unavailable; using safe local fallback.', error);
    return initializeFirestore(
      app,
      { localCache: memoryLocalCache() },
    );
  }
})();
export const auth = getAuth(app);
// Keep the signed-in Firebase account on this device. This stores an encrypted
// Firebase session token, never the user's password.
void setPersistence(auth, indexedDBLocalPersistence).catch((error) => {
  console.warn('Firebase Auth local persistence is unavailable.', error);
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  throwToCaller = false,
): Error {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
    },
    operationType,
    path,
  };
  const reported = new Error(JSON.stringify(errInfo));
  // Snapshot listeners run in the background. Throwing from their error callback
  // can blank a Capacitor WebView, so listeners only report the error. Explicit
  // save/delete actions opt in to throwing so their caller can show an offline error.
  console.error('Firestore Error: ', reported.message);
  if (throwToCaller) throw reported;
  return reported;
}

// Connection validation
async function testConnection() {
  try {
    await getDocFromServer(doc(db, '_connection_test', 'status'));
    console.log('Firestore connection verified');
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore client offline or configuration error');
    }
  }
}

// Do not probe Firestore before a user signs in. Production rules correctly
// reject unauthenticated access, and an early probe made normal startup look
// like an application error.
