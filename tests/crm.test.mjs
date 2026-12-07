import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEAL_STAGES,
  computePipelineMetrics,
  createInitialCrmState,
  exportEntitiesToCsv,
  filterCompanies,
  filterContacts,
  filterDeals,
  importEntitiesFromCsv,
  sanitizeHttpUrl,
} from '../src/crm/crmData.mjs';

test('deal stages match required Kanban columns', () => {
  assert.deepEqual(DEAL_STAGES, [
    'Lead',
    'Qualified',
    'Proposal',
    'Negotiation',
    'Won',
    'Lost',
  ]);
});

test('pipeline metrics compute open value, weighted forecast, and won value', () => {
  const metrics = computePipelineMetrics([
    { value: 10000, stage: 'Proposal', probability: 50 },
    { value: 20000, stage: 'Won', probability: 100 },
    { value: 5000, stage: 'Lost', probability: 0 },
  ]);
  assert.equal(metrics.openValue, 10000);
  assert.equal(metrics.weightedForecast, 5000);
  assert.equal(metrics.wonValue, 20000);
  assert.equal(metrics.openCount, 1);
});

test('search and filter helpers filter contacts, companies, and deals', () => {
  const seed = createInitialCrmState();
  assert.equal(filterContacts(seed.contacts, { query: 'maya' }).length, 1);
  assert.equal(filterContacts(seed.contacts, { status: 'Customer' }).length, 1);
  assert.equal(filterCompanies(seed.companies, { size: '201-500' }).length, 1);
  assert.equal(filterDeals(seed.deals, { stage: 'Won' }).length, 1);
});

test('CSV export and import round-trip handles commas and quotes', () => {
  const contacts = [
    {
      id: '1',
      name: 'Lin, Maya',
      email: 'maya@example.com',
      phone: '+1 415-555-0142',
      role: 'VP "Operations"',
      company: 'Northstar, Inc.',
      status: 'Active',
      lastContacted: '2026-12-04',
    },
  ];
  const csv = exportEntitiesToCsv('contacts', contacts);
  let seq = 0;
  const imported = importEntitiesFromCsv('contacts', csv, () => `id-${++seq}`);
  assert.equal(imported.error, null);
  assert.equal(imported.skipped, 0);
  assert.equal(imported.records.length, 1);
  assert.equal(imported.records[0].name, 'Lin, Maya');
  assert.equal(imported.records[0].role, 'VP "Operations"');
  assert.equal(imported.records[0].company, 'Northstar, Inc.');
  assert.equal(imported.records[0].status, 'Active');
});

test('CSV import skips rows missing required name or title', () => {
  const csv = 'Title,Company,Value,Stage\n,Acme,5000,Lead\nNew Deal,Acme,"$12,500",Negotiation';
  const imported = importEntitiesFromCsv('deals', csv, () => 'deal-x');
  assert.equal(imported.error, null);
  assert.equal(imported.skipped, 1);
  assert.equal(imported.records.length, 1);
  assert.equal(imported.records[0].title, 'New Deal');
  assert.equal(imported.records[0].value, 12500);
  assert.equal(imported.records[0].stage, 'Negotiation');
});

test('sanitizeHttpUrl blocks javascript and data URLs and normalizes valid domains', () => {
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeHttpUrl('example.com'), 'https://example.com/');
  assert.equal(sanitizeHttpUrl('https://northstar.example.com/about'), 'https://northstar.example.com/about');
});

test('CSV export neutralizes spreadsheet formula prefixes and round-trips cleanly', () => {
  const contacts = [
    {
      id: '1',
      name: '=CMD("calc")',
      email: 'test@example.com',
      phone: '+1 415-555-0142',
      role: 'Lead',
      company: '@EvilCorp',
      status: 'Lead',
      lastContacted: '2026-12-07',
    },
  ];
  const csv = exportEntitiesToCsv('contacts', contacts);
  assert.match(csv, /'=CMD/);
  assert.match(csv, /'\+1 415-555-0142/);
  assert.match(csv, /'@EvilCorp/);

  const imported = importEntitiesFromCsv('contacts', csv, () => 'id-1');
  assert.equal(imported.records[0].name, '=CMD("calc")');
  assert.equal(imported.records[0].phone, '+1 415-555-0142');
  assert.equal(imported.records[0].company, '@EvilCorp');
});
