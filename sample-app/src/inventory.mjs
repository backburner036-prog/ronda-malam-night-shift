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
  // TODO: validate qty and price are positive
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

export function stockValue(inv) {
  let total = 0;
  for (const { qty, price } of inv.values()) {
    if (qty >= 100) {
      total += qty * price * 0.9; // 10% bulk discount
    } else {
      total += qty * price;
    }
  }
  return total;
}

export function bulkQuote(inv, sku) {
  const item = inv.get(sku);
  if (!item) return 0;
  // TODO: extract shared bulk discount helper
  if (item.qty >= 100) {
    return item.qty * item.price * 0.9;
  }
  return item.qty * item.price;
}

export function listItems(inv) {
  // TODO: remove debug logging
  console.log("listing items", ...[...inv.entries()]);
  return [...inv.entries()].map(([sku, { qty, price }]) => ({ sku, qty, price }));
}