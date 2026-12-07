import { generateId } from '../crm/crmData.mjs';

export const ENTRY_TYPES = ['Income', 'Expense'];

export const FINANCE_CATEGORIES = [
  'Client Retainer',
  'Software License',
  'Consulting',
  'Payroll',
  'Cloud Hosting',
  'Marketing',
  'Office & Ops',
  'Other',
];

export function createInitialFinanceState() {
  return {
    entries: [
      {
        id: 'fin-1',
        type: 'Income',
        title: 'Kinetix Studio — Annual Retainer',
        category: 'Client Retainer',
        amount: 24000,
        date: '2026-12-02',
      },
      {
        id: 'fin-2',
        type: 'Income',
        title: 'Apex Cloudworks — Seat License',
        category: 'Software License',
        amount: 9500,
        date: '2026-12-04',
      },
      {
        id: 'fin-3',
        type: 'Expense',
        title: 'December Team Payroll',
        category: 'Payroll',
        amount: 14200,
        date: '2026-12-01',
      },
      {
        id: 'fin-4',
        type: 'Expense',
        title: 'AWS & Supabase Infrastructure',
        category: 'Cloud Hosting',
        amount: 1450,
        date: '2026-12-03',
      },
      {
        id: 'fin-5',
        type: 'Expense',
        title: 'Q4 Paid Search Campaign',
        category: 'Marketing',
        amount: 2100,
        date: '2026-12-05',
      },
    ],
  };
}

export function computeFinanceMetrics(entries) {
  let totalIncome = 0;
  let totalExpenses = 0;

  for (const e of entries) {
    const amt = Math.max(0, Number(e.amount) || 0);
    if (e.type === 'Income') totalIncome += amt;
    else if (e.type === 'Expense') totalExpenses += amt;
  }

  const netProfit = totalIncome - totalExpenses;
  const marginPct =
    totalIncome > 0 ? Math.round((netProfit / totalIncome) * 100) : 0;

  return {
    totalIncome,
    totalExpenses,
    netProfit,
    marginPct,
  };
}

export function filterLedgerEntries(
  entries,
  { query = '', type = 'All', category = 'All' } = {}
) {
  const q = query.trim().toLowerCase();
  return entries.filter((e) => {
    if (type !== 'All' && e.type !== type) return false;
    if (category !== 'All' && e.category !== category) return false;
    if (!q) return true;
    return [e.title, e.category, e.type, e.date]
      .filter(Boolean)
      .some((f) => String(f).toLowerCase().includes(q));
  });
}

export function createFinanceId() {
  return generateId();
}
