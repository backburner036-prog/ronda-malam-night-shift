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

// Validated test: rejects negative quantity
test("rejects negative quantity", () => {
  const inv = createInventory();
  // addItem should throw on negative qty
  try {
    addItem(inv, "X-001", -5, 10.00);
    throw new Error('Expected addItem to throw on negative qty');
  } catch (e) {
    if (!e.message.includes('Qty must be positive')) throw e;
  }
});

// Replaced flaky test with deterministic test for bulk quote validation
test("bulk quote computes 10% discount for qty >= 100", () => {
  const inv = createInventory();
  addItem(inv, "B-001", 100, 10.00);
  const result = bulkQuote(inv, "B-001");
  if (result !== 900) throw new Error(`Expected 900, got ${result}`);
});
