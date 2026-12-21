import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;
let pendingInit: Promise<SupabaseClient | null> | null = null;

function createSafeBrowserClient(url: string, publishableKey: string): SupabaseClient | null {
  if (!url || !publishableKey) return null;
  if (publishableKey.startsWith('sb_secret_')) {
    console.error(
      'Security error: publishable key slot must never contain a secret key (sb_secret_*).'
    );
    return null;
  }
  return createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

/**
 * Synchronous browser-side Supabase client if VITE_SUPABASE_URL and
 * VITE_SUPABASE_PUBLISHABLE_KEY were provided at build time.
 * Respects Supabase Row Level Security (RLS) policies.
 */
export function getBrowserSupabaseClient(): SupabaseClient | null {
  if (browserClient) return browserClient;

  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
  const publishableKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
  )?.trim() || '';

  browserClient = createSafeBrowserClient(url, publishableKey);
  return browserClient;
}

/**
 * Async initializer that uses VITE_* vars if available, otherwise fetches ONLY
 * the public { url, publishableKey } from /api/public/supabase-config so
 * server-side SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY secrets (e.g. Google AI
 * Studio Secrets, Hostinger, Vercel) work safely without exposing secret keys.
 */
export async function initBrowserSupabaseClient(): Promise<SupabaseClient | null> {
  const existing = getBrowserSupabaseClient();
  if (existing) return existing;

  if (!pendingInit) {
    pendingInit = fetch('/api/public/supabase-config', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as {
          configured?: boolean;
          url?: string | null;
          publishableKey?: string | null;
        };
        if (!data.configured || !data.url || !data.publishableKey) return null;
        browserClient = createSafeBrowserClient(data.url, data.publishableKey);
        return browserClient;
      })
      .catch(() => null)
      .finally(() => {
        pendingInit = null;
      });
  }

  return pendingInit;
}
