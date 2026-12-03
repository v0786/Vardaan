# Entity relationship diagrams

Diagrams show module relationships. The shared tenant link on every tenant table is omitted after the first view. The [SQL](schema.sql) defines exact optionality, composite keys and indexes.

## Core, CRM, HR and projects

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ BRANCHES : owns
    ORGANIZATIONS ||--o{ MEMBERSHIPS : has
    ORGANIZATIONS ||--o{ INVITATIONS : issues
    IDENTITIES ||--o{ MEMBERSHIPS : joins
    MEMBERSHIPS ||--o{ INVITATIONS : issues
    MEMBERSHIPS ||--o{ BRANCH_MEMBERSHIPS : assigned
    BRANCHES ||--o{ BRANCH_MEMBERSHIPS : allows
    CONTACTS |o--o{ LEADS : originates
    MEMBERSHIPS |o--o{ LEADS : owns
    LEADS ||--o{ CRM_ACTIVITIES : tracks
    MEMBERSHIPS |o--o{ CRM_ACTIVITIES : handles
    DEPARTMENTS |o--o{ DEPARTMENTS : contains
    BRANCHES ||--o{ EMPLOYEES : locates
    DEPARTMENTS |o--o{ EMPLOYEES : includes
    MEMBERSHIPS |o--o| EMPLOYEES : links
    EMPLOYEES ||--o{ ATTENDANCE : logs
    EMPLOYEES ||--o{ LEAVE_REQUESTS : requests
    MEMBERSHIPS |o--o{ LEAVE_REQUESTS : approves
    BRANCHES |o--o{ PROJECTS : hosts
    PROJECTS ||--o{ PROJECT_TASKS : contains
    MEMBERSHIPS |o--o{ PROJECT_TASKS : assigned
```

## Inventory, sales and finance

```mermaid
erDiagram
    PRODUCTS ||--o{ VARIANTS : contains
    SUPPLIERS ||--o{ PURCHASE_ORDERS : fulfills
    BRANCHES ||--o{ PURCHASE_ORDERS : receives
    PURCHASE_ORDERS ||--o{ PURCHASE_ITEMS : contains
    VARIANTS ||--o{ PURCHASE_ITEMS : orders
    BRANCH_MEMBERSHIPS ||--o{ SALES : posts
    CONTACTS |o--o{ SALES : purchases
    SALES |o--o{ SALES : reverses
    SALES ||--o{ SALE_ITEMS : contains
    VARIANTS ||--o{ SALE_ITEMS : sold
    SALES ||--o| INVOICES : documents
    SALES ||--o{ SALE_TENDERS : receives
    SALE_ITEMS |o--o{ STOCK_MOVEMENTS : explains
    BRANCHES ||--o{ STOCK_MOVEMENTS : tracks
    VARIANTS ||--o{ STOCK_MOVEMENTS : tracks
    BRANCHES ||--o{ STOCK_BALANCES : projects
    VARIANTS ||--o{ STOCK_BALANCES : projects
    BRANCHES ||--o{ EXPENSES : incurs
    MEMBERSHIPS ||--o{ EXPENSES : records
    BRANCHES ||--o{ LEDGER_ENTRIES : reports
    SALES |o--o{ LEDGER_ENTRIES : posts
    EXPENSES |o--o{ LEDGER_ENTRIES : posts
    LEDGER_ENTRIES |o--o{ LEDGER_ENTRIES : reverses
```

## SaaS billing and merchant payments

```mermaid
erDiagram
    PLANS ||--o{ PLAN_VERSIONS : versions
    PLAN_VERSIONS ||--o{ PLAN_FEATURES : defines
    PLAN_VERSIONS ||--o{ SUBSCRIPTIONS : prices
    PROVIDER_ACCOUNTS |o--o{ SUBSCRIPTIONS : scopes
    SUBSCRIPTIONS ||--o{ BILLING_INVOICES : incurs
    BILLING_INVOICES ||--o{ BILLING_ATTEMPTS : collects
    BILLING_ATTEMPTS ||--o{ BILLING_REFUNDS : refunds
    SUBSCRIPTIONS ||--o{ ENTITLEMENTS : grants
    PLAN_FEATURES ||--o{ ENTITLEMENTS : limits
    BILLING_ATTEMPTS |o--o{ ENTITLEMENTS : verifies
    PROVIDER_ACCOUNTS ||--o| MERCHANT_ACCOUNTS : maps
    BRANCHES ||--o{ MERCHANT_ORDERS : takes
    SALES |o--o{ MERCHANT_ORDERS : relates
    MERCHANT_ACCOUNTS ||--o{ MERCHANT_ORDERS : owns
    MERCHANT_ORDERS ||--o{ MERCHANT_ATTEMPTS : collects
    MERCHANT_ATTEMPTS ||--o{ MERCHANT_REFUNDS : refunds
    MERCHANT_ATTEMPTS ||--o{ MERCHANT_DISPUTES : disputes
    MERCHANT_ACCOUNTS ||--o{ SETTLEMENTS : receives
    SETTLEMENTS ||--o{ SETTLEMENT_ITEMS : reconciles
    MERCHANT_ATTEMPTS |o--o{ SETTLEMENT_ITEMS : credits
    MERCHANT_REFUNDS |o--o{ SETTLEMENT_ITEMS : offsets
    PROVIDER_ACCOUNTS ||--o{ WEBHOOK_EVENTS : deduplicates
```

## Marketing, analytics, automation and audit

```mermaid
erDiagram
    CONTACTS ||--o{ CONSENT_EVENTS : records
    CAMPAIGNS ||--o{ CAMPAIGN_RECIPIENTS : targets
    CONTACTS ||--o{ CAMPAIGN_RECIPIENTS : receives
    CONTACTS ||--o{ LOYALTY_ENTRIES : earns
    CONTACTS |o--o{ LOYALTY_ENTRIES : referred
    BRANCHES ||--o{ DAILY_METRICS : summarizes
    MEMBERSHIPS ||--o{ SAVED_REPORTS : owns
    WORKFLOW_VERSIONS ||--o{ WORKFLOW_RUNS : runs
    WORKFLOW_RUNS ||--o{ WORKFLOW_APPROVALS : requests
    MEMBERSHIPS ||--o{ WORKFLOW_APPROVALS : decides
    ORGANIZATIONS ||--o{ OUTBOX_JOBS : queues
    ORGANIZATIONS ||--o{ AUDIT_EVENTS : logs
    MEMBERSHIPS |o--o{ AUDIT_EVENTS : acts
    ORGANIZATIONS ||--o{ TENANT_RETENTION_HOLDS : retains
```
