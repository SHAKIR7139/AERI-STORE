import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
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
        experimentalForceLongPolling: true,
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

if (isBrowser) {
  const FS_RECOVERY_KEY = 'aeri_fs_recovery_at';
  const triggerFirestoreRecovery = (rawMsg: string) => {
    const msg = rawMsg.toLowerCase();
    if (!msg.includes('firestore') || !msg.includes('internal assertion failed')) {
      return;
    }
    try {
      const now = Date.now();
      const last = Number(window.sessionStorage.getItem(FS_RECOVERY_KEY) || '0');
      if (now - last < 30000) return;
      window.sessionStorage.setItem(FS_RECOVERY_KEY, String(now));
    } catch {
      return;
    }
    window.setTimeout(() => {
      window.location.reload();
    }, 150);
  };

  window.addEventListener('error', (event) => {
    triggerFirestoreRecovery(String(event?.message || event?.error?.message || ''));
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    const msg =
      typeof reason === 'string'
        ? reason
        : String(reason?.message || reason || '');
    triggerFirestoreRecovery(msg);
  });
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
    }
  }
}

void testConnection();
