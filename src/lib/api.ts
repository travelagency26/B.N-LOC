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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableMethod(method?: string): boolean {
  const m = (method || 'GET').toUpperCase();
  return m === 'GET' || m === 'HEAD';
}

const publicCache = new Map<string, { timestamp: number; data: any }>();
const inFlightRequests = new Map<string, Promise<any>>();

export function invalidatePublicApiCache(): void {
  publicCache.clear();
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isPublicGet = method === 'GET' && url.startsWith('/api/public');
  const cacheKey = url;

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    invalidatePublicApiCache();
  }

  if (isPublicGet && !options.signal) {
    const cached = publicCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 30000) {
      return cached.data as T;
    }
    if (inFlightRequests.has(cacheKey)) {
      return inFlightRequests.get(cacheKey) as Promise<T>;
    }
  }

  const fetchPromise = (async () => {
    const isFormData = options.body instanceof FormData;
    const headers: Record<string, string> = {
      Accept: 'application/json',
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

    const canRetry = isRetryableMethod(options.method) && !options.signal;
    const retryDelays = canRetry ? [500, 1000, 2000, 3000] : [];
    const maxAttempts = 1 + retryDelays.length;

    const isNetworkError = (err: unknown): boolean =>
      err instanceof TypeError ||
      (err instanceof Error &&
        /failed to fetch|networkerror|load failed|network request failed/i.test(err.message));

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (isPublicGet) {
        const stale = publicCache.get(cacheKey);
        if (stale) {
          return stale.data as T;
        }
      }
      throw new ApiError(
        'Connexion réseau indisponible. Veuillez vérifier votre connexion.',
        0,
        'NETWORK_ERROR'
      );
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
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
          const isTransientStatus =
            response.status === 502 ||
            response.status === 503 ||
            response.status === 504 ||
            response.status === 408;

          if (canRetry && isTransientStatus && attempt < retryDelays.length) {
            await delay(retryDelays[attempt]);
            continue;
          }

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
          if (canRetry && attempt < retryDelays.length) {
            await delay(retryDelays[attempt]);
            continue;
          }
          throw new ApiError('Réponse serveur invalide.', response.status, 'INVALID_JSON');
        }

        if (isPublicGet) {
          publicCache.set(cacheKey, { timestamp: Date.now(), data });
        }

        return data as T;
      } catch (err) {
        lastError = err;
        const isNonRetryableApiError =
          err instanceof ApiError &&
          err.code !== 'INVALID_JSON' &&
          err.status !== 502 &&
          err.status !== 503 &&
          err.status !== 504 &&
          err.status !== 408;

        if (!canRetry || isNonRetryableApiError || attempt >= retryDelays.length) {
          if (isPublicGet && isNetworkError(err)) {
            const stale = publicCache.get(cacheKey);
            if (stale) {
              return stale.data as T;
            }
          }
          if (isNetworkError(err)) {
            throw new ApiError(
              'Impossible de joindre le serveur. Veuillez réessayer.',
              0,
              'NETWORK_ERROR'
            );
          }
          throw err;
        }
        await delay(retryDelays[attempt]);
      }
    }

    if (isPublicGet && isNetworkError(lastError)) {
      const stale = publicCache.get(cacheKey);
      if (stale) {
        return stale.data as T;
      }
    }
    if (isNetworkError(lastError)) {
      throw new ApiError(
        'Impossible de joindre le serveur. Veuillez réessayer.',
        0,
        'NETWORK_ERROR'
      );
    }

    throw lastError instanceof Error
      ? lastError
      : new ApiError('Réponse serveur invalide.', 500, 'INVALID_JSON');
  })();

  if (isPublicGet && !options.signal) {
    inFlightRequests.set(cacheKey, fetchPromise);
    fetchPromise.finally(() => {
      inFlightRequests.delete(cacheKey);
    });
  }

  return fetchPromise;
}
