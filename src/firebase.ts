import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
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
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isGoogleProviderUser(
  user: { providerData?: { providerId?: string | null }[] } | null | undefined
): boolean {
  if (!user?.providerData?.length) return false;
  return user.providerData.some((p) => p.providerId === 'google.com');
}

export function isVerifiedOrGoogleUser(
  user: { emailVerified?: boolean | null; providerData?: { providerId?: string | null }[] } | null | undefined
): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified) || isGoogleProviderUser(user);
}

export function getFriendlyAuthErrorMessage(err: unknown): string | null {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err);
  const combined = `${code} ${msg}`;

  if (
    combined.includes('popup-closed-by-user') ||
    combined.includes('cancelled-popup-request')
  ) {
    return null;
  }
  if (combined.includes('popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (combined.includes('network-request-failed')) {
    return 'Network error during Google Sign-In. Please check your internet connection and try again.';
  }
  if (combined.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized for Google Sign-In in Firebase Authentication settings.`;
  }
  if (combined.includes('operation-not-allowed')) {
    return 'Google Sign-In is currently disabled in Firebase Authentication settings. Please enable the Google provider.';
  }
  if (combined.includes('account-exists-with-different-credential')) {
    return 'An account already exists with this email using a different sign-in method.';
  }
  if (combined.includes('user-disabled')) {
    return 'This Google account has been disabled in Firebase Authentication.';
  }
  if (combined.includes('invalid-api-key') || combined.includes('app-not-authorized')) {
    return 'Firebase authentication configuration does not match this app. Please check project settings.';
  }
  return code
    ? `Could not complete Google Sign-In (${code}). Please try again.`
    : 'Could not complete Google Sign-In. Please allow popups and try again.';
}

export function getFriendlyFirestoreMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('Quota exceeded')) {
    return 'Daily free-tier database limit reached. Quota resets tomorrow (midnight Pacific).';
  }
  if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
    const current = auth.currentUser;
    if (!current) {
      return 'Your sign-in session expired. Please sign in with Google again.';
    }
    if (!isVerifiedOrGoogleUser(current)) {
      return 'Please verify your email address or sign in with a Google account to access your shop.';
    }
    return 'Database access was denied by security rules for this account or session. Please refresh or sign out and sign in again.';
  }
  if (msg.includes('offline') || msg.includes('unavailable')) {
    return 'You appear to be offline. Please check your internet connection and try again.';
  }
  return 'Could not save to your database. Please try again.';
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
