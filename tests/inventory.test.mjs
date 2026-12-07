import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStockDelta,
  computeInventoryMetrics,
  createInitialInventoryState,
  filterProducts,
} from '../src/inventory/inventoryData.mjs';

test('inventory metrics compute SKUs, low stock alerts, valuation, and open POs', () => {
  const seed = createInitialInventoryState();
  const metrics = computeInventoryMetrics(seed);
  assert.equal(metrics.totalSkus, 4);
  assert.equal(metrics.lowStockCount, 2);
  assert.equal(metrics.openPos, 2);
  assert.ok(metrics.totalValue > 0);
});

test('filterProducts filters by query, category, and lowStockOnly', () => {
  const seed = createInitialInventoryState();
  assert.equal(filterProducts(seed.products, { query: 'VRD-101' }).length, 1);
  assert.equal(filterProducts(seed.products, { category: 'Hardware' }).length, 2);
  assert.equal(filterProducts(seed.products, { lowStockOnly: true }).length, 2);
});

test('applyStockDelta updates stockQty on In, Out, and Adjustment', () => {
  const products = [{ name: 'Scanner', stockQty: 5 }];
  assert.equal(applyStockDelta(products, 'Scanner', 'In', 4)[0].stockQty, 9);
  assert.equal(applyStockDelta(products, 'Scanner', 'Out', 10)[0].stockQty, 0);
  assert.equal(applyStockDelta(products, 'Scanner', 'Adjustment', 12)[0].stockQty, 12);
});
