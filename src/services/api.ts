// Thin fetch wrapper for the Django backend: JSON in/out, JWT auth and a
// single transparent token refresh when the access token has expired.

const ENV = (import.meta as unknown as { env: Record<string, string | undefined> }).env ?? {};

export const BACKEND_BASE_URL: string = (ENV.VITE_BACKEND_URL || 'http://localhost:5000').replace(/\/$/, '');
export const ADMIN_URL = `${BACKEND_BASE_URL}/admin/`;

const ACCESS_KEY = 'speakuz-access';
const REFRESH_KEY = 'speakuz-refresh';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const tokens = {
  get access() {
    return read(ACCESS_KEY);
  },
  get refresh() {
    return read(REFRESH_KEY);
  },
  set(access: string, refresh?: string) {
    try {
      localStorage.setItem(ACCESS_KEY, access);
      if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
    } catch {
      /* storage unavailable: session lasts until reload */
    }
  },
  clear() {
    try {
      localStorage.removeItem(ACCESS_KEY);
      localStorage.removeItem(REFRESH_KEY);
    } catch {
      /* ignore */
    }
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    public data: unknown,
  ) {
    super(ApiError.describe(status, data));
  }

  // Turn DRF error payloads ({"field": ["msg"]}, {"error": "msg"}, {"detail": "msg"}) into one sentence
  static describe(status: number, data: unknown): string {
    if (data && typeof data === 'object') {
      const d = data as Record<string, unknown>;
      if (typeof d.error === 'string') return d.error;
      if (typeof d.detail === 'string') return d.detail;
      const first = Object.values(d).flat()[0];
      if (typeof first === 'string') return first;
    }
    return status === 0 ? 'Cannot reach the server. Is the backend running?' : `Request failed (${status})`;
  }

  fieldErrors(): Record<string, string> {
    if (!this.data || typeof this.data !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(this.data as Record<string, unknown>)) {
      const msg = Array.isArray(v) ? v[0] : v;
      if (typeof msg === 'string') out[k] = msg;
    }
    return out;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  timeoutMs?: number;
}

let refreshing: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  const refresh = tokens.refresh;
  if (!refresh) return false;
  // Share one refresh between concurrent requests (refresh tokens rotate)
  refreshing ??= fetch(`${BACKEND_BASE_URL}/api/v1/auth/token/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })
    .then(async (res) => {
      if (!res.ok) return false;
      const data = await res.json();
      tokens.set(data.access, data.refresh);
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function apiRequest<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const { method = 'GET', body, auth = true, timeoutMs = 15000 } = opts;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const access = auth ? tokens.access : null;
  if (access) headers.Authorization = `Bearer ${access}`;

  let res: Response;
  try {
    res = await fetch(`${BACKEND_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError(0, null);
  }

  if (res.status === 401 && access && !retried) {
    if (await refreshAccessToken()) return apiRequest<T>(path, opts, true);
    tokens.clear();
    window.dispatchEvent(new Event('speakuz:logged-out'));
    // The endpoint may still work anonymously (e.g. AI practice)
    return apiRequest<T>(path, { ...opts, auth: false }, true);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}
