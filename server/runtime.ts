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

export function createRuntime() {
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
    return { app, appOrigin };
}
