import { products } from './catalog.mjs';

const VALID_PRODUCT_IDS = new Set(products.map((item) => item.id));

/**
 * Parse a browser location hash into an application route object.
 * Supports `#/overview` (or empty hash) for the landing overview and `#/<productId>` for workspace apps.
 */
export function getRouteFromHash(hash) {
  const cleaned = String(hash || '')
    .replace(/^#\/?/, '')
    .trim()
    .toLowerCase();

  if (!cleaned || cleaned === 'overview' || cleaned === 'landing') {
    return { view: 'landing', productId: 'crm' };
  }

  if (VALID_PRODUCT_IDS.has(cleaned)) {
    return { view: 'workspace', productId: cleaned };
  }

  return { view: 'workspace', productId: 'os' };
}

/**
 * Build a canonical URL hash string for a given view and product ID.
 */
export function buildHashForRoute(view, productId = 'crm') {
  if (view === 'landing') {
    return '#/overview';
  }
  const safeId = VALID_PRODUCT_IDS.has(productId) ? productId : 'os';
  return `#/${safeId}`;
}
