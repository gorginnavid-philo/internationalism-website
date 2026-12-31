interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsBinding;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  /** Optional token for higher GitHub API rate limits (never exposed). */
  GITHUB_TOKEN?: string;
}

const GITHUB_REPO = 'gorginnavid-philo/internationalism-website';
const STATE_COOKIE_NAME = 'decap_oauth_state';

function parseCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

function generateState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function renderCallbackHtml(
  status: 'success' | 'error',
  payload: Record<string, string>,
): Response {
  const message = `authorization:github:${status}:${JSON.stringify(payload)}`;
  const safeMessage = safeJsonForScript(message);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex" />
    <title>Authentication ${status === 'success' ? 'Complete' : 'Error'}</title>
  </head>
  <body>
    <p>${status === 'success' ? 'Authentication complete. Returning to admin…' : 'Authentication failed. You may close this window.'}</p>
    <script>
      (function () {
        var message = ${safeMessage};
        function receiveMessage(e) {
          if (!e.origin) return;
          window.opener.postMessage(message, e.origin);
          window.removeEventListener('message', receiveMessage, false);
        }
        window.addEventListener('message', receiveMessage, false);
        if (window.opener) {
          window.opener.postMessage('authorizing:github', '*');
        }
      })();
    </script>
  </body>
</html>`;

  return new Response(html, {
    status: status === 'success' ? 200 : 400,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': `${STATE_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/api/callback; Max-Age=0`,
    },
  });
}

async function handleAuth(request: Request, env: Env): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID) {
    return new Response('Missing GITHUB_CLIENT_ID secret.', { status: 500 });
  }

  const url = new URL(request.url);
  const state = generateState();
  const redirectUri = `${url.origin}/api/callback`;

  const authUrl = new URL('https://github.com/login/oauth/authorize');
  authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', 'repo,user');
  authUrl.searchParams.set('state', state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      'Cache-Control': 'no-store',
      'Set-Cookie': `${STATE_COOKIE_NAME}=${encodeURIComponent(state)}; HttpOnly; Secure; SameSite=Lax; Path=/api/callback; Max-Age=600`,
    },
  });
}

async function handleCallback(request: Request, env: Env): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return renderCallbackHtml('error', {
      error: 'Missing GitHub OAuth configuration on worker.',
    });
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expectedState = parseCookie(request.headers.get('Cookie'), STATE_COOKIE_NAME);

  if (!code) {
    return renderCallbackHtml('error', {
      error: url.searchParams.get('error_description') ?? 'Missing authorization code.',
    });
  }

  if (expectedState && state !== expectedState) {
    return renderCallbackHtml('error', {
      error: 'Invalid OAuth state parameter.',
    });
  }

  try {
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'internationalism-hub-oauth',
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${url.origin}/api/callback`,
      }),
    });

    const data = (await tokenResponse.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResponse.ok || !data.access_token) {
      return renderCallbackHtml('error', {
        error: data.error_description ?? data.error ?? 'Failed to exchange token.',
      });
    }

    return renderCallbackHtml('success', {
      token: data.access_token,
      provider: 'github',
    });
  } catch {
    return renderCallbackHtml('error', {
      error: 'Unexpected error communicating with GitHub.',
    });
  }
}

interface GitHubPullRequest {
  draft?: boolean;
  head?: { ref?: string };
  labels?: Array<{ name?: string }>;
}

async function handleNotifications(env: Env): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'internationalism-hub-notifications',
  };

  if (env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }

  try {
    const res = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/pulls?state=open&per_page=100`,
      { headers },
    );

    if (!res.ok) {
      return new Response(JSON.stringify({ total: 0, byLang: {} }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=60',
        },
      });
    }

    const prs = (await res.json()) as GitHubPullRequest[];
    const byLang: Record<string, number> = {};
    let total = 0;

    for (const pr of prs) {
      const labelNames = (pr.labels ?? [])
        .map((l) => String(l?.name ?? '').toLowerCase())
        .filter(Boolean);
      const isAutoTranslation =
        labelNames.includes('auto-translation') ||
        (Boolean(pr.draft) && String(pr.head?.ref ?? '').startsWith('translations/auto-'));

      if (!isAutoTranslation) continue;
      total += 1;

      for (const name of labelNames) {
        if (name.startsWith('lang:')) {
          const code = name.slice(5);
          if (code) {
            byLang[code] = (byLang[code] ?? 0) + 1;
          }
        }
      }
    }

    return new Response(JSON.stringify({ total, byLang }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
    });
  } catch {
    return new Response(JSON.stringify({ total: 0, byLang: {} }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
    });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/api/auth') {
      return handleAuth(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/callback') {
      return handleCallback(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/notifications') {
      return handleNotifications(env);
    }

    return env.ASSETS.fetch(request);
  },
};
