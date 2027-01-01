(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AnbarakCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CSV_COLUMNS = [
    "نام کالا",
    "کد کالا",
    "دسته‌بندی",
    "واحد",
    "تعداد موجودی",
    "حد هشدار",
    "قیمت خرید واحد",
    "ارزش موجودی",
    "یادداشت"
  ];

  const HEADER_ALIASES = {
    name: ["نام کالا", "نام", "name", "product", "product name"],
    sku: ["کد کالا", "کد", "sku", "code", "product code"],
    category: ["دسته‌بندی", "دسته بندی", "دسته", "category"],
    unit: ["واحد", "واحد شمارش", "unit"],
    quantity: ["تعداد موجودی", "موجودی", "تعداد", "quantity", "stock"],
    threshold: ["حد هشدار", "حد هشدار موجودی", "threshold", "low stock threshold"],
    price: ["قیمت خرید واحد", "قیمت خرید", "قیمت", "price", "unit price"],
    note: ["یادداشت", "توضیحات", "note", "notes"]
  };

  function cleanText(value, maxLength) {
    return String(value == null ? "" : value).trim().slice(0, maxLength);
  }

  function parseNumber(value, fallback) {
    if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
    const normalized = String(value == null ? "" : value)
      .trim()
      .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[٬,_\s]/g, "")
      .replace("٫", ".");
    if (!normalized) return fallback;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function makeId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "item-" + Date.now().toString(36) + "-" + Math.random().toString(16).slice(2);
  }

  function normalizeProduct(raw, options) {
    const settings = options || {};
    if (!raw || typeof raw !== "object") return null;
    const name = cleanText(raw.name, 100);
    if (!name) return null;

    const quantity = parseNumber(raw.quantity, NaN);
    const threshold = parseNumber(raw.threshold, 5);
    const price = parseNumber(raw.price, 0);
    if (![quantity, threshold, price].every(Number.isFinite)) return null;
    if (quantity < 0 || threshold < 0 || price < 0) return null;

    const now = settings.now || new Date().toISOString();
    return {
      id: cleanText(raw.id, 100) || (settings.idFactory ? settings.idFactory() : makeId()),
      name,
      sku: cleanText(raw.sku, 40),
      category: cleanText(raw.category, 60),
      unit: cleanText(raw.unit, 20) || "عدد",
      quantity: Math.round(quantity),
      threshold: Math.round(threshold),
      price: Math.round(price),
      note: cleanText(raw.note, 240),
      createdAt: cleanText(raw.createdAt, 40) || now,
      updatedAt: cleanText(raw.updatedAt, 40) || now
    };
  }

  function isLowStock(item) {
    return Number(item.quantity || 0) <= Number(item.threshold || 0);
  }

  function summarize(products) {
    const items = Array.isArray(products) ? products : [];
    return {
      productCount: items.length,
      totalUnits: items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
      totalValue: items.reduce(
        (sum, item) => sum + Number(item.quantity || 0) * Number(item.price || 0),
        0
      ),
      lowStockCount: items.filter(isLowStock).length
    };
  }

  function categories(products) {
    return [...new Set((products || []).map((item) => cleanText(item.category, 60)).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "fa"));
  }

  function filterProducts(products, options) {
    const settings = options || {};
    const query = cleanText(settings.query, 100).toLocaleLowerCase("fa");
    const category = cleanText(settings.category, 60);
    const status = settings.status || "all";
    const sort = settings.sort || "name";

    const filtered = (products || []).filter((item) => {
      const matchesQuery = !query || [item.name, item.sku, item.category, item.note]
        .some((value) => String(value || "").toLocaleLowerCase("fa").includes(query));
      const matchesCategory = !category || item.category === category;
      const matchesStatus = status === "all" ||
        (status === "low" && isLowStock(item)) ||
        (status === "ok" && !isLowStock(item));
      return matchesQuery && matchesCategory && matchesStatus;
    });

    const byName = (a, b) => String(a.name).localeCompare(String(b.name), "fa");
    const sorters = {
      name: byName,
      newest: (a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")) || byName(a, b),
      quantityAsc: (a, b) => Number(a.quantity) - Number(b.quantity) || byName(a, b),
      quantityDesc: (a, b) => Number(b.quantity) - Number(a.quantity) || byName(a, b),
      valueDesc: (a, b) =>
        Number(b.quantity) * Number(b.price) - Number(a.quantity) * Number(a.price) || byName(a, b),
      lowFirst: (a, b) => Number(isLowStock(b)) - Number(isLowStock(a)) || Number(a.quantity) - Number(b.quantity) || byName(a, b)
    };
    return filtered.sort(sorters[sort] || byName);
  }

  function parseCsv(text) {
    const source = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;

    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      const next = source[index + 1];
      if (quoted) {
        if (char === '"' && next === '"') {
          field += '"';
          index += 1;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === "," || char === ";") {
        row.push(field);
        field = "";
      } else if (char === "\n") {
        row.push(field.replace(/\r$/, ""));
        rows.push(row);
        row = [];
        field = "";
      } else if (char !== "\r") {
        field += char;
      }
    }
    if (field || row.length) {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
    }
    return rows.filter((cells) => cells.some((cell) => String(cell).trim() !== ""));
  }

  function headerKey(value) {
    const normalized = cleanText(value, 80).toLocaleLowerCase("fa").replace(/\s+/g, " ");
    return Object.keys(HEADER_ALIASES).find((key) =>
      HEADER_ALIASES[key].some((alias) => alias.toLocaleLowerCase("fa") === normalized)
    );
  }

  function productsFromCsv(text, existingProducts, options) {
    const rows = parseCsv(text);
    if (rows.length < 2) return { products: [], skipped: 0, error: "empty" };

    const headers = rows[0].map(headerKey);
    if (!headers.includes("name")) return { products: [], skipped: rows.length - 1, error: "missing-name-header" };

    const seenSkus = new Set((existingProducts || [])
      .map((item) => cleanText(item.sku, 40).toLocaleLowerCase())
      .filter(Boolean));
    const products = [];
    let skipped = 0;

    rows.slice(1).forEach((cells) => {
      const raw = {};
      headers.forEach((key, index) => {
        if (key && raw[key] === undefined) raw[key] = cells[index];
      });
      const product = normalizeProduct(raw, options);
      const skuKey = product ? product.sku.toLocaleLowerCase() : "";
      if (!product || (skuKey && seenSkus.has(skuKey))) {
        skipped += 1;
        return;
      }
      if (skuKey) seenSkus.add(skuKey);
      products.push(product);
    });

    return { products, skipped, error: null };
  }

  function escapeCsv(value) {
    const text = String(value == null ? "" : value);
    // Prevent spreadsheet formula execution when a user opens an exported file.
    const safeText = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
    return '"' + safeText.replace(/"/g, '""') + '"';
  }

  function toCsv(products) {
    const rows = (products || []).map((item) => [
      item.name,
      item.sku,
      item.category,
      item.unit,
      item.quantity,
      item.threshold,
      item.price,
      Number(item.quantity || 0) * Number(item.price || 0),
      item.note
    ]);
    return "\uFEFF" + [CSV_COLUMNS, ...rows]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\r\n");
  }

  function createBackup(products, exportedAt) {
    return {
      app: "anbarak",
      schemaVersion: 1,
      exportedAt: exportedAt || new Date().toISOString(),
      products: (products || []).map((item) => ({ ...item }))
    };
  }

  function parseBackup(text, options) {
    let parsed;
    try {
      parsed = JSON.parse(String(text || ""));
    } catch (error) {
      return { products: [], skipped: 0, error: "invalid-json" };
    }
    const source = Array.isArray(parsed) ? parsed : parsed && parsed.products;
    if (!Array.isArray(source)) return { products: [], skipped: 0, error: "invalid-backup" };
    if (!Array.isArray(parsed) && parsed.app && parsed.app !== "anbarak") {
      return { products: [], skipped: source.length, error: "wrong-app" };
    }

    const seenIds = new Set();
    const seenSkus = new Set();
    const products = [];
    let skipped = 0;
    source.forEach((raw) => {
      const product = normalizeProduct(raw, options);
      const skuKey = product ? product.sku.toLocaleLowerCase() : "";
      if (!product || seenIds.has(product.id) || (skuKey && seenSkus.has(skuKey))) {
        skipped += 1;
        return;
      }
      seenIds.add(product.id);
      if (skuKey) seenSkus.add(skuKey);
      products.push(product);
    });
    return { products, skipped, error: null };
  }

  return {
    CSV_COLUMNS,
    categories,
    cleanText,
    createBackup,
    filterProducts,
    isLowStock,
    normalizeProduct,
    parseBackup,
    parseCsv,
    parseNumber,
    productsFromCsv,
    summarize,
    toCsv
  };
});
