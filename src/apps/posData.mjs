import { totalMinor } from '../domain.mjs';

export const POS_CATALOG = [
  { id: 'sku-1', name: 'Espresso Blend 250g', category: 'Beverage', unitMinor: 45000, stock: 24 },
  { id: 'sku-2', name: 'Ceramic Pour-Over Dripper', category: 'Hardware', unitMinor: 125000, stock: 12 },
  { id: 'sku-3', name: 'Thermal Paper Roll (Pack)', category: 'Supplies', unitMinor: 18000, stock: 45 },
  { id: 'sku-4', name: 'Artisan Matcha Tin 100g', category: 'Beverage', unitMinor: 69000, stock: 18 },
  { id: 'sku-5', name: 'Wireless Barcode Scanner', category: 'Hardware', unitMinor: 349000, stock: 7 },
  { id: 'sku-6', name: 'Stainless Tumbler 400ml', category: 'Merch', unitMinor: 85000, stock: 19 },
];

export function createInitialPosState() {
  return {
    cart: [{ id: 'sku-1', name: 'Espresso Blend 250g', unitMinor: 45000, quantity: 1 }],
    invoices: [
      {
        id: 'INV-1042',
        customer: 'Walk-in Customer',
        method: 'UPI',
        totalMinor: 170000,
        itemsCount: 2,
        status: 'Paid',
        createdAt: 'Today · 14:20',
      },
      {
        id: 'INV-1041',
        customer: 'Ananya Studio',
        method: 'Card',
        totalMinor: 349000,
        itemsCount: 1,
        status: 'Paid',
        createdAt: 'Today · 11:05',
      },
    ],
    nextInvoiceSeq: 1043,
  };
}

/**
 * Compute integer minor totals (subtotal, 5% tax, grand total) for POS cart items.
 */
export function computePosTotals(cart) {
  const safeItems = Array.isArray(cart)
    ? cart.filter((item) => item && Number.isSafeInteger(item.quantity) && item.quantity > 0 && Number.isSafeInteger(item.unitMinor) && item.unitMinor >= 0)
    : [];
  const subtotalMinor = totalMinor(safeItems);
  const taxMinor = Math.round(subtotalMinor * 0.05);
  return {
    subtotalMinor,
    taxMinor,
    grandTotalMinor: subtotalMinor + taxMinor,
    itemCount: safeItems.reduce((sum, item) => sum + item.quantity, 0),
  };
}

export function formatMinorInr(minor) {
  return `₹${(Number(minor || 0) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
