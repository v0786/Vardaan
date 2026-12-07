import { generateId } from '../crm/crmData.mjs';

export const PRODUCT_CATEGORIES = [
  'Hardware',
  'Packaging',
  'Office Supplies',
  'Apparel',
  'Accessories',
  'Other',
];

export const MOVEMENT_TYPES = ['In', 'Out', 'Adjustment'];
export const PO_STATUSES = ['Draft', 'Ordered', 'Received'];

export function createInitialInventoryState() {
  return {
    products: [
      {
        id: 'prod-1',
        sku: 'VRD-101',
        name: 'Thermal Receipt Printer',
        category: 'Hardware',
        stockQty: 14,
        reorderLevel: 5,
        unitPrice: 129,
      },
      {
        id: 'prod-2',
        sku: 'VRD-102',
        name: 'Barcode Scanner USB',
        category: 'Hardware',
        stockQty: 3,
        reorderLevel: 6,
        unitPrice: 64,
      },
      {
        id: 'prod-3',
        sku: 'VRD-201',
        name: 'Kraft Shipping Box (50-pack)',
        category: 'Packaging',
        stockQty: 28,
        reorderLevel: 10,
        unitPrice: 38,
      },
      {
        id: 'prod-4',
        sku: 'VRD-301',
        name: 'Thermal Label Roll (1000x)',
        category: 'Office Supplies',
        stockQty: 4,
        reorderLevel: 8,
        unitPrice: 18,
      },
    ],
    suppliers: [
      {
        id: 'sup-1',
        name: 'Pacific Retail Hardware',
        contact: 'orders@pacificretail.example.com',
        leadTimeDays: 5,
      },
      {
        id: 'sup-2',
        name: 'EcoPack Wholesale',
        contact: 'supply@ecopack.example.com',
        leadTimeDays: 3,
      },
    ],
    movements: [
      {
        id: 'mov-1',
        productName: 'Thermal Receipt Printer',
        type: 'In',
        quantity: 10,
        date: '2026-12-03',
        note: 'PO-1041 restock',
      },
      {
        id: 'mov-2',
        productName: 'Barcode Scanner USB',
        type: 'Out',
        quantity: 4,
        date: '2026-12-05',
        note: 'Branch deployment',
      },
    ],
    purchaseOrders: [
      {
        id: 'po-1',
        poNumber: 'PO-1042',
        supplier: 'Pacific Retail Hardware',
        productName: 'Barcode Scanner USB',
        quantity: 12,
        totalCost: 768,
        status: 'Ordered',
      },
      {
        id: 'po-2',
        poNumber: 'PO-1043',
        supplier: 'EcoPack Wholesale',
        productName: 'Thermal Label Roll (1000x)',
        quantity: 20,
        totalCost: 360,
        status: 'Draft',
      },
    ],
  };
}

export function computeInventoryMetrics(state) {
  const products = state.products ?? [];
  const purchaseOrders = state.purchaseOrders ?? [];
  let totalValue = 0;
  let lowStockCount = 0;

  for (const p of products) {
    const qty = Math.max(0, Number(p.stockQty) || 0);
    const price = Math.max(0, Number(p.unitPrice) || 0);
    const reorder = Math.max(0, Number(p.reorderLevel) || 0);
    totalValue += qty * price;
    if (qty <= reorder) lowStockCount += 1;
  }

  return {
    totalSkus: products.length,
    lowStockCount,
    totalValue: Math.round(totalValue),
    openPos: purchaseOrders.filter((po) => po.status !== 'Received').length,
  };
}

export function filterProducts(
  products,
  { query = '', category = 'All', lowStockOnly = false } = {}
) {
  const q = query.trim().toLowerCase();
  return products.filter((p) => {
    if (category !== 'All' && p.category !== category) return false;
    if (lowStockOnly && Number(p.stockQty) > Number(p.reorderLevel)) return false;
    if (!q) return true;
    return [p.sku, p.name, p.category]
      .filter(Boolean)
      .some((f) => String(f).toLowerCase().includes(q));
  });
}

export function applyStockDelta(products, productName, type, quantity) {
  const qty = Math.max(0, Number(quantity) || 0);
  return products.map((p) => {
    if (p.name !== productName) return p;
    const current = Math.max(0, Number(p.stockQty) || 0);
    if (type === 'In') return { ...p, stockQty: current + qty };
    if (type === 'Out') return { ...p, stockQty: Math.max(0, current - qty) };
    return { ...p, stockQty: qty };
  });
}

export function createInventoryId() {
  return generateId();
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportInventoryCsv(products) {
  const headers = ['SKU', 'Name', 'Category', 'Stock Qty', 'Reorder Level', 'Unit Price'];
  const rows = (products || []).map((p) =>
    [p.sku, p.name, p.category, p.stockQty, p.reorderLevel, p.unitPrice]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}
