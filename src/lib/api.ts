const ADMIN_TOKEN_STORAGE_KEY = 'bnloc_admin_token';

let memoryAdminToken: string | null = null;
const unauthorizedListeners = new Set<() => void>();

export function getAdminAuthToken(): string | null {
  if (memoryAdminToken) return memoryAdminToken;
  try {
    const stored =
      window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) ||
      window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    if (stored) {
      memoryAdminToken = stored;
      return stored;
    }
  } catch {
    // Storage may be restricted in sandboxed iframes; fall back to memory token
  }
  return null;
}

export function setAdminAuthToken(token: string | null): void {
  memoryAdminToken = token;
  try {
    if (token) {
      window.sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
      window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in sandboxed iframes
  }
}

export function clearAdminAuthToken(): void {
  setAdminAuthToken(null);
}

export function onAdminUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };

  const isAdminEndpoint = url.startsWith('/api/admin');
  if (isAdminEndpoint) {
    const token = getAdminAuthToken();
    if (token) {
      headers['X-Admin-Token'] = token;
      if (!headers.Authorization) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  }

  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...options,
    headers,
  });

  const rawText = await response.text();
  let data: any = {};
  let jsonValid = true;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      jsonValid = false;
      data = {};
    }
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      isAdminEndpoint &&
      !url.startsWith('/api/admin/login')
    ) {
      clearAdminAuthToken();
      unauthorizedListeners.forEach((cb) => cb());
    }
    throw new ApiError(
      data?.error || `Erreur serveur (${response.status})`,
      response.status,
      data?.code
    );
  }
  if (!jsonValid || data === null || typeof data !== 'object') {
    throw new ApiError('Réponse serveur invalide.', response.status, 'INVALID_JSON');
  }
  return data as T;
}
