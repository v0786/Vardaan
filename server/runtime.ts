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

function databasePool(name: string, max: number) {
    const url = new URL(required(name));
    const ca = process.env.DATABASE_CA_CERT;
    if (!ca) return new pg.Pool({ connectionString: url.href, max });
    for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey']) url.searchParams.delete(key);
    return new pg.Pool({ connectionString: url.href, max, ssl: { ca: ca.replace(/\\n/g, '\n'), rejectUnauthorized: true } });
}

export function createRuntime() {
    const appOrigin = required('APP_ORIGIN');
    const checkoutEnabled = process.env.CASHFREE_SANDBOX_ENABLED === 'true';
    const billing = checkoutEnabled ? {
        provider: createCashfree({
            clientId: required('CASHFREE_SANDBOX_APP_ID'),
            clientSecret: required('CASHFREE_SANDBOX_SECRET_KEY'),
        }),
        webhookSecret: required('CASHFREE_SANDBOX_SECRET_KEY'),
        workerPool: databasePool('BILLING_DATABASE_URL', 2),
    } : undefined;
    const app = createApp({
        appOrigin,
        billing,
        db: createDatabase(databasePool('DATABASE_URL', 5)),
        auth: createSupabaseAuth({
            url: required('SUPABASE_URL'),
            publishableKey: required('SUPABASE_PUBLISHABLE_KEY'),
            redirectTo: new URL('/', appOrigin).href,
        }),
    });
    return { app, appOrigin };
}
