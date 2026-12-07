import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFinanceMetrics,
  createInitialFinanceState,
  filterLedgerEntries,
} from '../src/finance/financeData.mjs';

test('finance metrics compute income, expenses, net profit, and margin', () => {
  const seed = createInitialFinanceState();
  const metrics = computeFinanceMetrics(seed.entries);
  assert.equal(metrics.totalIncome, 33500);
  assert.equal(metrics.totalExpenses, 17750);
  assert.equal(metrics.netProfit, 15750);
  assert.equal(metrics.marginPct, 47);
});

test('filterLedgerEntries filters by query, type, and category', () => {
  const seed = createInitialFinanceState();
  assert.equal(filterLedgerEntries(seed.entries, { query: 'Payroll' }).length, 1);
  assert.equal(filterLedgerEntries(seed.entries, { type: 'Income' }).length, 2);
  assert.equal(
    filterLedgerEntries(seed.entries, { category: 'Cloud Hosting' }).length,
    1
  );
});
