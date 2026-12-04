# Vardaan OS

Vardaan is a workspace for local businesses. It supports account signup, organizations, branches, staff invitations and a module access overview.

## Run locally

Use Node.js 24 and run `npm ci`. Configure a local `.env` using the names in `.env.example`. Use a development Supabase project, with the app origin plus trailing slash in its Auth redirect allowlist. Keep email confirmation enabled. The database URL is server-only and should use a dedicated login granted only the ability to assume `vardaan_runtime`. Apply the versioned migrations for the selected development database.

Run `npm run dev:api` and `npm run dev` in separate terminals. The browser uses the Vite app at the configured origin and sends API requests to the local Node service through Vite's same-origin proxy.

## Verify

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. With native PostgreSQL binaries on PATH, run `scripts/verify-database-restore.sh --app` to provision an ephemeral database over a private Unix socket, verify tenant isolation, exercise the signup-to-workspace API with a synthetic Auth provider, and rehearse a native restore.

See the [implementation status](docs/IMPLEMENTATION_STATUS.md) for evidence and remaining phases. Use synthetic data in the development environment.

## Development HTTPS deployment

The Vercel configuration builds the Vite bundle and routes `/api/*` to the Node.js function. For an authorized test deployment, set `APP_ORIGIN` to its exact HTTPS origin and allow that origin in Supabase Auth. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and a server-only `DATABASE_URL` configured for the development project. Use a dedicated Postgres login that can assume `vardaan_runtime` and verify the connection via the pooler address shown in the Supabase dashboard. Keep `CASHFREE_SANDBOX_ENABLED=false` for app-only verification.
