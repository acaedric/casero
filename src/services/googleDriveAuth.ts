import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

/**
 * Least-privilege scope required to create/update daily backup CSVs in the user's Google Drive.
 */
export const SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

const TOKEN_LIFETIME_BUFFER_MS = 55 * 60 * 1000; // ~55 min in-memory validity window

// Strictly in-memory OAuth access token cache (NEVER persisted to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let isSigningIn = false;
let firebaseAuthInstance: Auth | null = null;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleGisWindow {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: { type?: string }) => void;
        }) => GisTokenClient;
      };
    };
  };
}

function getFirebaseAuthSafe(): Auth | null {
  if (!firebaseConfig?.apiKey || !firebaseConfig?.authDomain) {
    return null;
  }
  if (!firebaseAuthInstance) {
    const existing = getApps();
    const app: FirebaseApp = existing.length > 0 ? existing[0] : initializeApp(firebaseConfig);
    firebaseAuthInstance = getAuth(app);
  }
  return firebaseAuthInstance;
}

export function hasProvisionedGoogleOAuth(): boolean {
  return Boolean(firebaseConfig?.apiKey && firebaseConfig?.authDomain);
}

export function getEnvGoogleClientId(): string {
  const envVal = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_GOOGLE_CLIENT_ID;
  return (envVal ?? '').trim();
}

export function getInMemoryAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearInMemoryAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

export function subscribeGoogleAuth(onTokenInvalidated: () => void): () => void {
  const auth = getFirebaseAuthSafe();
  if (!auth) return () => {};

  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      if (cachedAccessToken) {
        clearInMemoryAccessToken();
        onTokenInvalidated();
      }
    }
  });
}

async function loadGisScript(): Promise<void> {
  const w = window as unknown as GoogleGisWindow;
  if (w.google?.accounts?.oauth2) return;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('No se pudo cargar Google Identity Services.')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('No se pudo cargar Google Identity Services.'));
    document.head.appendChild(script);
  });
}

async function fetchDriveAccountEmail(accessToken: string): Promise<{
  email: string;
  displayName: string | null;
}> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        user?: { emailAddress?: string; displayName?: string };
      };
      if (data.user?.emailAddress) {
        return {
          email: data.user.emailAddress,
          displayName: data.user.displayName ?? null,
        };
      }
    }
  } catch {
    // Fallback to generic connected label
  }
  return { email: 'Cuenta de Google conectada', displayName: null };
}

async function signInWithGisTokenClient(
  clientId: string
): Promise<{ accessToken: string; email: string; displayName: string | null }> {
  await loadGisScript();
  const w = window as unknown as GoogleGisWindow;
  const oauth2 = w.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services no está disponible en este navegador.');
  }

  const tokenResult = await new Promise<{ accessToken: string; expiresInSec: number }>(
    (resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPES.join(' '),
        callback: (resp) => {
          if (resp.error || !resp.access_token) {
            reject(new Error('No se completó el permiso con Google Drive.'));
            return;
          }
          resolve({
            accessToken: resp.access_token,
            expiresInSec: resp.expires_in ?? 3500,
          });
        },
        error_callback: () => {
          reject(new Error('Se cerró la ventana de inicio de sesión con Google.'));
        },
      });
      client.requestAccessToken({ prompt: 'consent' });
    }
  );

  cachedAccessToken = tokenResult.accessToken;
  cachedTokenExpiresAt =
    Date.now() + Math.max(60, tokenResult.expiresInSec - 120) * 1000;

  const account = await fetchDriveAccountEmail(tokenResult.accessToken);
  return {
    accessToken: tokenResult.accessToken,
    email: account.email,
    displayName: account.displayName,
  };
}

/**
 * Signs in to Google Drive on the client and caches the short-lived access token in memory.
 * Uses a custom GIS Client ID if explicitly supplied; otherwise uses the provisioned Firebase OAuth client.
 */
export async function signInGoogleDrive(
  customClientId?: string
): Promise<{ accessToken: string; email: string; displayName: string | null }> {
  const effectiveGisId = (customClientId?.trim() || getEnvGoogleClientId()).trim();

  if (effectiveGisId) {
    return signInWithGisTokenClient(effectiveGisId);
  }

  const auth = getFirebaseAuthSafe();
  if (!auth) {
    throw new Error(
      'No hay credenciales de Google Cloud configuradas. Puedes ingresar un Client ID o usar el Modo simulación (Demo).'
    );
  }

  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google no entregó un permiso de acceso a Drive. Intenta nuevamente.');
    }

    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + TOKEN_LIFETIME_BUFFER_MS;

    const email = result.user.email || (await fetchDriveAccountEmail(credential.accessToken)).email;
    return {
      accessToken: credential.accessToken,
      email,
      displayName: result.user.displayName ?? null,
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Se canceló la vinculación con Google Drive.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('El navegador bloqueó la ventana emergente. Permite pop-ups e intenta de nuevo.');
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error('No se pudo vincular tu cuenta de Google Drive.');
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleDrive(): Promise<void> {
  clearInMemoryAccessToken();
  const auth = getFirebaseAuthSafe();
  if (auth && auth.currentUser) {
    try {
      await auth.signOut();
    } catch {
      // Ignore sign-out errors
    }
  }
}
