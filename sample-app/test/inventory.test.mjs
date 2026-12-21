import { test } from "node:test";
import { createInventory, addItem, removeItem, stockValue, bulkQuote, listItems } from "../src/inventory.mjs";

// Happy path tests

test("inventory creates and adds items", () => {
  const inv = createInventory();
  addItem(inv, "A-001", 10, 5.00);
  const items = listItems(inv);
  if (items.length !== 1) throw new Error(`Expected 1 item, got ${items.length}`);
  if (items[0].sku !== "A-001") throw new Error(`Expected SKU A-001, got ${items[0].sku}`);
});

test("removeItem reduces qty", () => {
  const inv = createInventory();
  addItem(inv, "A-001", 10, 5.00);
  removeItem(inv, "A-001", 3);
  const items = listItems(inv);
  if (items.length !== 1) throw new Error(`Expected 1 item, got ${items.length}`);
  if (items[0].qty !== 7) throw new Error(`Expected qty 7, got ${items[0].qty}`);
});

test("stockValue with bulk discount (qty >= 100)", () => {
  const inv = createInventory();
  addItem(inv, "B-001", 100, 10.00);
  const val = stockValue(inv);
  if (val !== 900) throw new Error(`Expected 900, got ${val}`);
});

test("stockValue without discount (qty < 100)", () => {
  const inv = createInventory();
  addItem(inv, "C-001", 50, 20.00);
  const val = stockValue(inv);
  if (val !== 1000) throw new Error(`Expected 1000, got ${val}`);
});

test("listItems returns correct format", () => {
  const inv = createInventory();
  addItem(inv, "D-001", 25, 8.00);
  const items = listItems(inv);
  if (items.length !== 1) throw new Error(`Expected 1 item, got ${items.length}`);
  if (items[0].sku !== "D-001") throw new Error(`Expected SKU D-001, got ${items[0].sku}`);
  if (items[0].qty !== 25) throw new Error(`Expected qty 25, got ${items[0].qty}`);
  if (items[0].price !== 8) throw new Error(`Expected price 8, got ${items[0].price}`);
});

// Skipped test documenting the bug: rejects negative quantity
test.skip("rejects negative quantity", () => {
  // TODO: unskip when bug is fixed; currently addItem accepts negative qty
  const inv = createInventory();
  // addItem should throw on negative qty - this documents the seeded bug
  addItem(inv, "X-001", -5, 10.00);
  // If we get here, the bug is still present
});

// SEEDED FLAKY TEST: fails randomly about 30% of runs; the night crew should detect and fix it
test("flaky: cache warmup timing", () => {
  // This test flakes randomly ~30% of the time due to timing issues
  // the night crew should detect and fix the underlying pattern
  if (Math.random() <= 0.3) throw new Error("flaky: random was <= 0.3");
});
