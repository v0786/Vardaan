import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { dashboardApi } from '../server/dashboard.mjs';

test('dashboard API returns consistent period totals and validates requests', async (t) => {
  const server = createServer((req, res) => dashboardApi(req, res, () => {
    res.writeHead(404).end();
  }));
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close((error) => {
    if (error) reject(error);
    else resolve();
  })));
  await once(server, 'listening');
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/overview';

  for (const days of [7, 14, 30]) {
    const response = await fetch(endpoint + '?days=' + days);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.trend.length, days);
    assert.equal(data.trend[0].date, data.start);
    assert.equal(data.trend.at(-1).date, data.end);
    assert.equal(data.metrics.sales, data.trend.reduce((sum, point) => sum + point.sales, 0));
    assert.equal(data.metrics.previousSales, data.trend.reduce((sum, point) => sum + point.previousSales, 0));
    assert.equal(Date.parse(data.start) - Date.parse(data.trend[0].previousDate), days * 86_400_000);
    assert.ok(data.activity.every((row) => row.date >= data.start && row.date <= data.end));
  }

  assert.equal((await fetch(endpoint + '?days=8')).status, 400);
  const disallowed = await fetch(endpoint, { method: 'POST' });
  assert.equal(disallowed.status, 405);
  assert.equal(disallowed.headers.get('allow'), 'GET');
});
