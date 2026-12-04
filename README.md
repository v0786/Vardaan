# Vardaan OS

Manage. Grow. Prosper.

A modular business SaaS foundation with a React dashboard and a server-side demo API.

Run `npm install` and `npm run dev` to start both components on the same origin. For a built demo, run `npm run build` followed by `npm run preview`. Run `npm test` for the domain and API tests.

`GET /api/overview?days=14` serves dashboard metrics, daily sales for the current and previous periods, and recent activity. Supported ranges are 7, 14, and 30 days. The API uses sample data. Edits within individual modules remain temporary browser records. Authentication, database persistence, and live payments are planned.

See [documentation](docs/README.md) and [product specifications](docs/PRODUCTS.md).
