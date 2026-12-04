import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

const TOKEN_KEY = 'vh_token';
const API_URL_KEY = 'vh_api_url';
const DEFAULT_API = (process.env.EXPO_PUBLIC_API_URL || 'https://vibehai.vercel.app').replace(/\/+$/, '');

let cachedToken: string | null | undefined;
let cachedApiBase: string | null = null;
let onLogoutHandler: (() => void) | null = null;
let checkingSession: Promise<boolean> | null = null;

export function setLogoutHandler(fn: () => void) {
  onLogoutHandler = fn;
}

export async function getApiBase(): Promise<string> {
  if (cachedApiBase) return cachedApiBase;
  try {
    const custom = await SecureStore.getItemAsync(API_URL_KEY);
    if (custom && /^https?:\/\//i.test(custom)) {
      cachedApiBase = custom.replace(/\/+$/, '');
      return cachedApiBase;
    }
  } catch {}
  cachedApiBase = DEFAULT_API;
  return DEFAULT_API;
}

export async function setApiBase(url: string | null): Promise<void> {
  if (!url || !url.trim()) {
    cachedApiBase = DEFAULT_API;
    try { await SecureStore.deleteItemAsync(API_URL_KEY); } catch {}
    return;
  }
  const clean = url.trim().replace(/\/+$/, '');
  cachedApiBase = clean;
  try { await SecureStore.setItemAsync(API_URL_KEY, clean); } catch {}
}

export async function getToken(): Promise<string | null> {
  if (cachedToken !== undefined) return cachedToken;
  try {
    cachedToken = await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    cachedToken = null;
  }
  return cachedToken ?? null;
}

export async function setToken(token: string | null): Promise<void> {
  cachedToken = token;
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {}
}

async function sessionAlive(): Promise<boolean> {
  if (!checkingSession) {
    checkingSession = (async () => {
      try {
        const base = await getApiBase();
        const token = await getToken();
        if (!token) return false;
        const r = await fetch(`${base}/api/auth/me`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Client': 'app',
          },
        });
        const d = await r.json();
        return !!d?.user;
      } catch {
        // Network error is not a logout
        return true;
      } finally {
        setTimeout(() => {
          checkingSession = null;
        }, 1500);
      }
    })();
  }
  return checkingSession;
}

export async function api<TRes = any>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
  retried = false
): Promise<TRes & { error?: string }> {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 20000);
  try {
    const base = await getApiBase();
    const token = await getToken();
    const url = path.startsWith('http') ? path : `${base}${path.startsWith('/') ? '' : '/'}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Client': 'app',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const r = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });

    if (r.status === 401 && !path.startsWith('/api/auth/')) {
      clearTimeout(to);
      if (!(await sessionAlive())) {
        await setToken(null);
        onLogoutHandler?.();
        return { error: 'Please log in' } as any;
      }
      if (!retried) return api<TRes>(path, method, body, true);
      return { error: 'Please try again' } as any;
    }

    const data = await r.json().catch(() => null);
    if (!data) {
      return { error: r.ok ? undefined : `Server error (${r.status})` } as any;
    }
    return data;
  } catch {
    return { error: 'Network problem, try again' } as any;
  } finally {
    clearTimeout(to);
  }
}

export function getAppVersion(): string {
  return Constants.expoConfig?.version || '1.0.0';
}
