import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHashForRoute, getRouteFromHash } from '../src/router.mjs';
import { computePosTotals, formatMinorInr } from '../src/apps/posData.mjs';

test('getRouteFromHash resolves overview and valid product hashes', () => {
  assert.deepEqual(getRouteFromHash(''), { view: 'landing', productId: 'crm' });
  assert.deepEqual(getRouteFromHash('#/overview'), { view: 'landing', productId: 'crm' });
  assert.deepEqual(getRouteFromHash('#/pos'), { view: 'workspace', productId: 'pos' });
  assert.deepEqual(getRouteFromHash('#/inventory'), { view: 'workspace', productId: 'inventory' });
  assert.deepEqual(getRouteFromHash('#/unknown-app'), { view: 'workspace', productId: 'os' });
});

test('buildHashForRoute produces canonical hash routes', () => {
  assert.equal(buildHashForRoute('landing', 'crm'), '#/overview');
  assert.equal(buildHashForRoute('workspace', 'pos'), '#/pos');
  assert.equal(buildHashForRoute('workspace', 'invalid'), '#/os');
});

test('computePosTotals uses integer arithmetic for subtotal, tax, and grand total', () => {
  const totals = computePosTotals([
    { id: 'sku-1', name: 'Item A', unitMinor: 45000, quantity: 2 },
    { id: 'sku-2', name: 'Item B', unitMinor: 10000, quantity: 1 },
  ]);
  assert.equal(totals.subtotalMinor, 100000);
  assert.equal(totals.taxMinor, 5000);
  assert.equal(totals.grandTotalMinor, 105000);
  assert.equal(totals.itemCount, 3);
  assert.equal(formatMinorInr(105000), '₹1,050.00');
});
