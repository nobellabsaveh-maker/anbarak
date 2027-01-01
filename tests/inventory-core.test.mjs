import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../inventory-core.js");

const fixedOptions = {
  now: "2027-01-02T00:00:00.000Z",
  idFactory: (() => {
    let next = 0;
    return () => `test-${++next}`;
  })()
};

test("normalizeProduct accepts Persian digits and rejects invalid stock", () => {
  const product = core.normalizeProduct({
    name: " کاغذ A4 ",
    sku: "P-1",
    quantity: "۱۲",
    threshold: "۵",
    price: "۱۸۵٬۰۰۰"
  }, fixedOptions);
  assert.equal(product.name, "کاغذ A4");
  assert.equal(product.quantity, 12);
  assert.equal(product.threshold, 5);
  assert.equal(product.price, 185000);
  assert.equal(core.normalizeProduct({ name: "نامعتبر", quantity: -1 }), null);
  assert.equal(core.normalizeProduct({ name: "", quantity: 1 }), null);
});

test("summarize and categories describe the inventory", () => {
  const products = [
    core.normalizeProduct({ name: "الف", category: "اداری", quantity: 2, threshold: 2, price: 100 }, fixedOptions),
    core.normalizeProduct({ name: "ب", category: "بسته‌بندی", quantity: 3, threshold: 1, price: 50 }, fixedOptions)
  ];
  assert.deepEqual(core.summarize(products), {
    productCount: 2,
    totalUnits: 5,
    totalValue: 350,
    lowStockCount: 1
  });
  assert.deepEqual(core.categories(products), ["اداری", "بسته‌بندی"]);
});

test("filterProducts searches, filters and sorts without mutating input order", () => {
  const products = [
    { id: "1", name: "خودکار", sku: "PEN", category: "اداری", quantity: 2, threshold: 5, price: 10, note: "", updatedAt: "2027-01-01" },
    { id: "2", name: "کاغذ", sku: "PAPER", category: "اداری", quantity: 20, threshold: 5, price: 100, note: "", updatedAt: "2027-01-02" },
    { id: "3", name: "کارتن", sku: "BOX", category: "بسته‌بندی", quantity: 1, threshold: 3, price: 50, note: "", updatedAt: "2027-01-03" }
  ];
  assert.deepEqual(
    core.filterProducts(products, { category: "اداری", sort: "quantityAsc" }).map((item) => item.id),
    ["1", "2"]
  );
  assert.deepEqual(
    core.filterProducts(products, { status: "low", sort: "lowFirst" }).map((item) => item.id),
    ["3", "1"]
  );
  assert.deepEqual(products.map((item) => item.id), ["1", "2", "3"]);
});

test("CSV export can be imported again and duplicate SKUs are skipped", () => {
  const original = [
    core.normalizeProduct({
      name: "کاغذ، A4",
      sku: "P-1001",
      category: "لوازم اداری",
      unit: "بسته",
      quantity: 12,
      threshold: 5,
      price: 185000,
      note: "یادداشت \"مهم\""
    }, fixedOptions)
  ];
  const csv = core.toCsv(original);
  const imported = core.productsFromCsv(csv, [], fixedOptions);
  assert.equal(imported.error, null);
  assert.equal(imported.products.length, 1);
  assert.equal(imported.products[0].name, "کاغذ، A4");
  assert.equal(imported.products[0].note, "یادداشت \"مهم\"");

  const duplicate = core.productsFromCsv(csv, original, fixedOptions);
  assert.equal(duplicate.products.length, 0);
  assert.equal(duplicate.skipped, 1);
});

test("CSV import accepts English headers and reports a missing name column", () => {
  const result = core.productsFromCsv(
    "name,sku,quantity,threshold,price\nNotebook,N-1,4,2,25000\n",
    [],
    fixedOptions
  );
  assert.equal(result.products[0].name, "Notebook");
  assert.equal(result.products[0].quantity, 4);
  assert.equal(core.productsFromCsv("sku,quantity\nX,1\n", []).error, "missing-name-header");
});

test("JSON backup round-trips and invalid backups are rejected", () => {
  const products = [
    core.normalizeProduct({ id: "stable", name: "چسب", sku: "T-1", quantity: 9, threshold: 3, price: 42000 }, fixedOptions)
  ];
  const backup = core.createBackup(products, "2027-01-02T00:00:00.000Z");
  const restored = core.parseBackup(JSON.stringify(backup), fixedOptions);
  assert.equal(restored.error, null);
  assert.deepEqual(restored.products, products);
  assert.equal(core.parseBackup("not json").error, "invalid-json");
  assert.equal(core.parseBackup(JSON.stringify({ app: "other", products: [] })).error, "wrong-app");
});
