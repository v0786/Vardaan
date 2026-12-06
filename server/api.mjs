import { createServer } from 'node:http';
import { Pool } from 'pg';
import { branches, execute, PosError, workspace } from './operations.mjs';

const { DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, POS_PORT = '3001', POS_HOST = '127.0.0.1' } = process.env;
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Set DATABASE_URL, SUPABASE_URL, and SUPABASE_ANON_KEY first.');
}
const database = new Pool({ connectionString: DATABASE_URL });

function send(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function json(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 128_000) throw new PosError('Request is too large.', 413);
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new PosError('Invalid JSON request.');
  }
}

async function authenticate(request) {
  if (!request.headers.authorization?.startsWith('Bearer ')) throw new PosError('Sign in to continue.', 401);
  const response = await fetch(new URL('/auth/v1/user', SUPABASE_URL), {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: request.headers.authorization },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401 || response.status === 403) throw new PosError('Sign in again to continue.', 401);
  if (!response.ok) throw new PosError('Sign-in verification is unavailable.', 503);
  return (await response.json()).id;
}

async function signIn(request) {
  const { email, password } = await json(request) ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') throw new PosError('Enter your email and password.');
  const response = await fetch(new URL('/auth/v1/token?grant_type=password', SUPABASE_URL), {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 429) throw new PosError('Too many sign-in attempts. Try again shortly.', 429);
  if (response.status >= 500) throw new PosError('Sign-in is unavailable.', 503);
  if (!response.ok) throw new PosError('Sign-in failed. Check your credentials.', 401);
  const { access_token } = await response.json();
  return { token: access_token };
}

createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/api/pos/sign-in' && request.method === 'POST') {
      return send(response, 200, await signIn(request));
    }
    const match = path.match(/^\/api\/pos\/branches(?:\/([^/]+))?$/);
    if (!match) throw new PosError('Resource not found.', 404);
    const userId = await authenticate(request);
    const branchId = match[1];
    if (request.method === 'GET') {
      return send(response, 200, branchId ? await workspace(database, branchId, userId) : await branches(database, userId));
    }
    if (request.method === 'POST' && branchId) {
      const command = await json(request);
      const connection = await database.connect();
      try {
        return send(response, 200, await execute(connection, branchId, userId, command));
      } finally {
        connection.release();
      }
    }
    throw new PosError('Method not allowed.', 405);
  } catch (error) {
    if (!(error instanceof PosError)) console.error('POS request failed', error.code ?? error.name);
    send(response, error.status ?? 500, { error: error instanceof PosError ? error.message : 'The POS service is unavailable. Try again.' });
  }
}).listen(Number(POS_PORT), POS_HOST, () => console.log(`POS API listening on ${POS_HOST}:${POS_PORT}`));
