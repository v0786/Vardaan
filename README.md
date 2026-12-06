# Vardaan OS

A modular business workspace. Vardaan POS supports retail checkout, restaurant kitchen orders, wholesale dispatch and credit, vendor purchasing and returns, and till reconciliation.

## Run the POS locally

1. Install dependencies with `npm ci`. Use Node 22 or later.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` for a staging Supabase project. Keep the database connection string on the server.
3. Create a staff account in Supabase Auth. Initialize the database and create the first POS branch with `npm run pos:setup -- OWNER_AUTH_UUID "Business name" "Branch name"`. Run this command once per new organization. Additional branches can be created from POS settings.
4. Start `npm run pos:api` and `npm run dev` in separate terminals. Open the Vite URL, choose **Vardaan POS**, and sign in with the owner account.
5. Create a till, product, vendor, and purchase order. Post a goods receipt to start selling stock. Create additional staff accounts in Supabase Auth and assign their IDs to branch roles from POS settings.

Run `npm test` for domain and PostgreSQL workflow tests and `npm run build` to build the frontend. Host the frontend and the Node API behind the same HTTPS origin and route `/api/pos/*` to the Node server. Run the staging pilot before accepting live sales.

See [documentation](docs/README.md) and [product specifications](docs/PRODUCTS.md).
