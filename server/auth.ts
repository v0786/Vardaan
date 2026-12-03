export interface AuthIdentity {
  email: string;
  subject: string;
  issuer: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

type AuthStatus = 400 | 401 | 429 | 503;
type AuthCode = 'auth_invalid_request' | 'auth_unauthorized' | 'auth_rate_limited' | 'auth_unavailable';

export class AuthError extends Error {
  readonly status: AuthStatus;
  readonly code: AuthCode;

  constructor(status: AuthStatus, code: AuthCode, message: string) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.code = code;
  }
}

function unavailable() {
  return new AuthError(503, 'auth_unavailable', 'Authentication is temporarily unavailable.');
}

function unauthorized() {
  return new AuthError(401, 'auth_unauthorized', 'Sign in with a confirmed email address.');
}

function objectValue(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw unavailable();
  }

  return value as Record<string, unknown>;
}

function validText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function sessionFrom(data: Record<string, unknown>): AuthSession {
  const { access_token, refresh_token, expires_in } = data;
  if (
    !validText(access_token) || !validText(refresh_token) ||
    typeof expires_in !== 'number' || !Number.isSafeInteger(expires_in) || expires_in <= 0
  ) {
    throw unavailable();
  }

  return { accessToken: access_token, refreshToken: refresh_token, expiresIn: expires_in };
}

export function createSupabaseAuth(config: { url: string; publishableKey: string; redirectTo?: string }) {
  const origin = new URL(config.url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (
    (origin.protocol !== 'https:' && !(local && origin.protocol === 'http:')) ||
    origin.username || origin.password || origin.pathname !== '/' ||
    origin.search || origin.hash || !config.publishableKey.trim()
  ) {
    throw new Error('Invalid Supabase Auth configuration.');
  }

  const issuer = new URL('/auth/v1', origin).href;

  async function request(
    path: string,
    {
      method = 'GET',
      accessToken,
      payload,
      allowClientError = false,
    }: {
      method?: 'GET' | 'POST';
      accessToken?: string;
      payload?: Record<string, string>;
      allowClientError?: boolean;
    } = {},
  ): Promise<Response> {
    const headers = new Headers({ apikey: config.publishableKey, accept: 'application/json' });
    if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
    if (payload) headers.set('content-type', 'application/json');

    let response: Response;
    try {
      response = await fetch(`${issuer}${path}`, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined,
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw unavailable();
    }

    if (response.ok) return response;

    if (response.status === 429) {
      throw new AuthError(429, 'auth_rate_limited', 'Too many authentication requests. Try again later.');
    }
    if (response.status === 400 || response.status === 422) {
      if (allowClientError) {
        throw new AuthError(400, 'auth_invalid_request', 'Unable to complete signup with those details.');
      }
      throw unauthorized();
    }
    if ([401, 403].includes(response.status)) throw unauthorized();
    throw unavailable();
  }

  async function json(response: Response): Promise<Record<string, unknown>> {
    try {
      return objectValue(await response.json());
    } catch {
      throw unavailable();
    }
  }

  return {
    async signUp(email: string, password: string): Promise<{ session?: AuthSession }> {
      const redirect = config.redirectTo ? '?' + new URLSearchParams({ redirect_to: config.redirectTo }) : '';
      const response = await request('/signup' + redirect, {
        method: 'POST',
        payload: { email, password },
        allowClientError: true,
      });
      const data = await json(response);

      // Confirm-email responses contain a user but no token pair.
      if ('access_token' in data || 'refresh_token' in data) {
        return { session: sessionFrom(data) };
      }
      return {};
    },

    async signIn(email: string, password: string): Promise<AuthSession> {
      const response = await request('/token?grant_type=password', {
        method: 'POST',
        payload: { email, password },
      });
      return sessionFrom(await json(response));
    },

    async verify(accessToken: string): Promise<AuthIdentity> {
      if (!validText(accessToken)) throw unauthorized();
      const data = await json(await request('/user', { accessToken }));
      if (
        !validText(data.id) || !validText(data.email) ||
        !validText(data.email_confirmed_at) || data.is_anonymous === true
      ) {
        throw unauthorized();
      }

      return { subject: data.id, email: data.email, issuer };
    },

    async refresh(refreshToken: string): Promise<AuthSession> {
      if (!validText(refreshToken)) throw unauthorized();
      const response = await request('/token?grant_type=refresh_token', {
        method: 'POST',
        payload: { refresh_token: refreshToken },
      });
      return sessionFrom(await json(response));
    },

    async signOut(accessToken: string): Promise<void> {
      if (!validText(accessToken)) return;
      await request('/logout?scope=local', { method: 'POST', accessToken });
    },
  };
}
