/**
 * inventory library with seeded tech debt:
 * - missing input validation (negative qty/price accepted)
 * - duplicated bulk discount logic inline
 * - stray debug logging
 * - flaky test pattern documented
 */

export function createInventory() {
  return new Map();
}

export function addItem(inv, sku, qty, price) {
  if (qty <= 0) throw new Error('Qty must be positive');
  if (price <= 0) throw new Error('Price must be positive');
  inv.set(sku, { qty, price });
  return inv;
}

export function removeItem(inv, sku, qty) {
  const item = inv.get(sku);
  if (!item) return;
  item.qty = Math.max(0, item.qty - qty);
  if (item.qty === 0) inv.delete(sku);
  return inv;
}

function computeBulkDiscount(qty, price) {
  if (qty >= 100) {
    return qty * price * 0.9; // 10% bulk discount
  }
  return qty * price;
}

export function stockValue(inv) {
  let total = 0;
  for (const { qty, price } of inv.values()) {
    total += computeBulkDiscount(qty, price);
  }
  return total;
}

export function bulkQuote(inv, sku) {
  const item = inv.get(sku);
  if (!item) return 0;
  return computeBulkDiscount(item.qty, item.price);
}

export function listItems(inv) {
    return [...inv.entries()].map(([sku, { qty, price }]) => ({ sku, qty, price }));
}