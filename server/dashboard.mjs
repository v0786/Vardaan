const dayMs = 86_400_000;
const ranges = [7, 14, 30];
const sales = Array.from({ length: 60 }, (_, index) => ({
  orders: 12 + (index * 7 % 13) + Math.floor(index / 8),
  amount: 9500 + (index * 3929 % 12000) + index * 190,
}));

const activity = [
  ['Order #1048', 'POS', 'Completed', 0, 4850],
  ['Invoice #INV-0281', 'Finance', 'Pending', 0, 12400],
  ['Packaging sleeves', 'Inventory', 'Low stock', 1, null],
  ['Order #1047', 'POS', 'Completed', 1, 3200],
  ['Invoice #INV-0280', 'Finance', 'Completed', 2, 18600],
  ['New wholesale inquiry', 'CRM', 'Pending', 3, null],
  ['Order #1046', 'POS', 'Completed', 5, 6720],
  ['Paper carry bags', 'Inventory', 'Low stock', 8, null],
  ['Product catalog update', 'Projects', 'Completed', 12, null],
  ['Invoice #INV-0278', 'Finance', 'Pending', 20, 9400],
];

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

function getOverview(days) {
  const today = new Date();
  const midnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const dateAt = (offset) => new Date(midnight - offset * dayMs).toISOString().slice(0, 10);
  const current = sales.slice(-days);
  const previous = sales.slice(-2 * days, -days);
  const rows = activity.filter((row) => row[3] < days);

  return {
    start: dateAt(days - 1),
    end: dateAt(0),
    metrics: {
      sales: sum(current, 'amount'),
      previousSales: sum(previous, 'amount'),
      orders: sum(current, 'orders'),
      previousOrders: sum(previous, 'orders'),
      outstanding: activity.filter((row) => row[1] === 'Finance' && row[2] === 'Pending').length,
      lowStock: activity.filter((row) => row[2] === 'Low stock').length,
    },
    trend: current.map((row, index) => ({
      date: dateAt(days - 1 - index),
      previousDate: dateAt(2 * days - 1 - index),
      sales: row.amount,
      previousSales: previous[index].amount,
    })),
    activity: rows.map(([name, module, status, offset, amount]) => ({
      name, module, status, date: dateAt(offset), amount,
    })),
  };
}

export function dashboardApi(req, res, next) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/api/overview') return next();

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' });
    return res.end(JSON.stringify({ error: 'Only GET is supported.' }));
  }
  const range = url.searchParams.get('days') ?? '14';
  const days = ranges.find((value) => String(value) === range);
  if (days === undefined) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: 'Choose a range of 7, 14, or 30 days.' }));
  }
  res.end(JSON.stringify(getOverview(days)));
}
