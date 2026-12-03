import { createServer, type IncomingMessage } from 'node:http';
import pg from 'pg';
import { createApp } from './app.ts';
import { createSupabaseAuth } from './auth.ts';
import { createDatabase } from './database.ts';
import { createCashfree } from './cashfree.ts';

function required(name: string) {
    const value = process.env[name];
    if (!value) throw new Error(`Missing environment setting ${name}`);
    return value;
}

const appOrigin = required('APP_ORIGIN');
const checkoutEnabled = process.env.CASHFREE_SANDBOX_ENABLED === 'true';
const billing = checkoutEnabled ? {
    provider: createCashfree({
        clientId: required('CASHFREE_SANDBOX_APP_ID'),
        clientSecret: required('CASHFREE_SANDBOX_SECRET_KEY'),
    }),
    webhookSecret: required('CASHFREE_SANDBOX_SECRET_KEY'),
    workerPool: new pg.Pool({ connectionString: required('BILLING_DATABASE_URL'), max: 2 }),
} : undefined;
const app = createApp({
    appOrigin,
    billing,
    db: createDatabase(new pg.Pool({ connectionString: required('DATABASE_URL'), max: 5 })),
    auth: createSupabaseAuth({
        url: required('SUPABASE_URL'),
        publishableKey: required('SUPABASE_PUBLISHABLE_KEY'),
        redirectTo: new URL('/', appOrigin).href,
    }),
});

async function readRequestBody(request: IncomingMessage, maxBytes: number) {
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        const block = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += block.byteLength;
        if (bytes > maxBytes) return undefined;
        chunks.push(block);
    }
    return Buffer.concat(chunks);
}

createServer(async (incoming, outgoing) => {
    try {
        const method = incoming.method ?? 'GET';
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers)) {
            if (typeof value === 'string') headers.set(name, value);
            if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        }
        const hasBody = method !== 'GET' && method !== 'HEAD';
        const url = new URL(incoming.url ?? '/', appOrigin);
        const maxBytes = url.pathname === '/api/v1/webhooks/cashfree' ? 65536 : 8192;
        const buffer = hasBody ? await readRequestBody(incoming, maxBytes) : undefined;
        if (hasBody && !buffer) {
            outgoing.writeHead(413, { 'Content-Type': 'application/json', Connection: 'close' });
            outgoing.end(JSON.stringify({ error: { message: 'Request is too large.' } }));
            return;
        }
        const response = await app(new Request(url, {
            method,
            headers,
            body: buffer ? Uint8Array.from(buffer) : undefined,
        }));
        for (const [name, value] of response.headers) {
            if (name !== 'set-cookie') outgoing.setHeader(name, value);
        }
        const cookies = response.headers.getSetCookie();
        if (cookies.length) outgoing.setHeader('Set-Cookie', cookies);
        outgoing.writeHead(response.status);
        outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
        outgoing.writeHead(400, { 'Content-Type': 'application/json' });
        outgoing.end(JSON.stringify({ error: { message: 'Invalid request.' } }));
    }
}).listen(Number(process.env.API_PORT ?? 3001), '127.0.0.1');
