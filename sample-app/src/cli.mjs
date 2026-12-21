import { createInventory, addItem, listItems, stockValue } from "./inventory.mjs";

const inv = createInventory();
addItem(inv, "SKU-001", 50, 10.00);
addItem(inv, "SKU-002", 120, 5.50);

console.log("Items:", listItems(inv));
console.log("Stock value:", stockValue(inv));