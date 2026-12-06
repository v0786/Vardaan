# Implementation status

The POS uses a Node API and PostgreSQL with Supabase staff sign-in and branch-scoped roles. The React app provides retail checkout and reservable orders, vendor purchase orders and partial receiving, supplier returns, restaurant tickets and recipe consumption, wholesale pricing and partial dispatch, recorded tenders and credit collection, customer refunds, printable documents, and till reconciliation.

The other Vardaan modules remain demo shells. The operational POS database starts empty. Browser prototype sales are excluded.

Before launch, provision a staging project, verify role assignments and restore procedures, test concurrent checkouts and print layouts on actual devices, and pilot the three business workflows. POS payments are recorded after collection. Cashfree processing, offline checkout, and direct hardware control are deferred.
