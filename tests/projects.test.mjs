import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProjectsMetrics,
  createInitialProjectsState,
  filterProjectTasks,
} from '../src/projects/projectsData.mjs';

test('projects metrics compute total, active, open tasks, and done tasks', () => {
  const seed = createInitialProjectsState();
  const metrics = computeProjectsMetrics(seed);
  assert.equal(metrics.totalProjects, 3);
  assert.equal(metrics.activeProjects, 1);
  assert.equal(metrics.openTasks, 3);
  assert.equal(metrics.doneTasks, 1);
});

test('filterProjectTasks filters by query, projectName, and status', () => {
  const seed = createInitialProjectsState();
  assert.equal(filterProjectTasks(seed.tasks, { query: 'telemetry' }).length, 1);
  assert.equal(
    filterProjectTasks(seed.tasks, { projectName: 'Northstar Fleet Portal' }).length,
    2
  );
  assert.equal(filterProjectTasks(seed.tasks, { status: 'Done' }).length, 1);
});
