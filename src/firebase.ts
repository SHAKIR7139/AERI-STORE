import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  enableNetwork,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

export const OWNER_EMAIL = 'shakiraliaeri94@gmail.com';

const isBrowser = typeof window !== 'undefined';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  isBrowser
    ? {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      }
    : {
        ignoreUndefinedProperties: true,
      },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const storage = getStorage(app);
storage.maxUploadRetryTime = 60000;
storage.maxOperationRetryTime = 60000;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }

  const retryDelaysMs = [1500, 3000];
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      for (const delayMs of retryDelaysMs) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return;
        }
        try {
          await enableNetwork(db);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          await getDocFromServer(doc(db, 'test', 'connection'));
          return;
        } catch (retryError) {
          const isOfflineErr =
            retryError instanceof Error &&
            retryError.message.includes('the client is offline');
          if (!isOfflineErr) {
            return;
          }
        }
      }
      if (typeof navigator === 'undefined' || navigator.onLine) {
        console.error('Please check your Firebase configuration. Firestore client is offline.');
      }
    }
  }
}

if (isBrowser) {
  window.addEventListener('online', () => {
    void testConnection();
  });
}

void testConnection();
