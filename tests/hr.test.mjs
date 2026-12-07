import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHrMetrics,
  createInitialHrState,
  filterEmployees,
} from '../src/hr/hrData.mjs';

test('HR metrics compute team size, active, pending leaves, and present today', () => {
  const seed = createInitialHrState();
  const metrics = computeHrMetrics(seed);
  assert.equal(metrics.totalEmployees, 4);
  assert.equal(metrics.activeEmployees, 3);
  assert.equal(metrics.pendingLeaves, 1);
  assert.equal(metrics.presentToday, 3);
});

test('HR filterEmployees filters by query, department, and status', () => {
  const seed = createInitialHrState();
  assert.equal(filterEmployees(seed.employees, { query: 'rohan' }).length, 1);
  assert.equal(filterEmployees(seed.employees, { department: 'Sales' }).length, 2);
  assert.equal(filterEmployees(seed.employees, { status: 'On Leave' }).length, 1);
});
