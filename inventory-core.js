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
    "یادداشت",
    "محل نگهداری",
    "تأمین‌کننده",
    "تاریخ انقضا",
    "موجودی هدف"
  ];

  const HEADER_ALIASES = {
    name: ["نام کالا", "نام", "name", "product", "product name"],
    sku: ["کد کالا", "کد", "sku", "code", "product code"],
    category: ["دسته‌بندی", "دسته بندی", "دسته", "category"],
    unit: ["واحد", "واحد شمارش", "unit"],
    quantity: ["تعداد موجودی", "موجودی", "تعداد", "quantity", "stock"],
    threshold: ["حد هشدار", "حد هشدار موجودی", "threshold", "low stock threshold"],
    price: ["قیمت خرید واحد", "قیمت خرید", "قیمت", "price", "unit price"],
    note: ["یادداشت", "توضیحات", "note", "notes"],
    location: ["محل نگهداری", "محل", "مکان", "location", "storage location"],
    supplier: ["تأمین‌کننده", "تامین کننده", "فروشنده", "supplier", "vendor"],
    expiryDate: ["تاریخ انقضا", "انقضا", "expiry date", "expiration date", "best before"],
    targetQuantity: ["موجودی هدف", "هدف موجودی", "target quantity", "target stock"]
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

  function roundQuantity(value) {
    return Math.round(Number(value) * 1000) / 1000;
  }

  function normalizeDate(value) {
    const text = cleanText(value, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
    const date = new Date(text + "T00:00:00Z");
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : "";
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
    const targetQuantity = parseNumber(raw.targetQuantity, 0);
    if (![quantity, threshold, price, targetQuantity].every(Number.isFinite)) return null;
    if (quantity < 0 || threshold < 0 || price < 0 || targetQuantity < 0) return null;

    const now = settings.now || new Date().toISOString();
    return {
      id: cleanText(raw.id, 100) || (settings.idFactory ? settings.idFactory() : makeId()),
      name,
      sku: cleanText(raw.sku, 40),
      category: cleanText(raw.category, 60),
      unit: cleanText(raw.unit, 20) || "عدد",
      quantity: roundQuantity(quantity),
      threshold: roundQuantity(threshold),
      price: Math.round(price),
      note: cleanText(raw.note, 240),
      location: cleanText(raw.location, 80),
      supplier: cleanText(raw.supplier, 80),
      expiryDate: normalizeDate(raw.expiryDate),
      targetQuantity: roundQuantity(targetQuantity),
      createdAt: cleanText(raw.createdAt, 40) || now,
      updatedAt: cleanText(raw.updatedAt, 40) || now
    };
  }

  function isLowStock(item) {
    return Number(item.quantity || 0) <= Number(item.threshold || 0);
  }

  function expiryState(item, now) {
    if (!item || !item.expiryDate || Number(item.quantity || 0) <= 0) return "none";
    const today = now ? new Date(now) : new Date();
    if (Number.isNaN(today.getTime())) return "none";
    const expiry = new Date(item.expiryDate + "T23:59:59Z");
    const days = Math.ceil((expiry - today) / 86400000);
    if (days < 0) return "expired";
    if (days <= 30) return "expiring";
    return "ok";
  }

  function reorderSuggestions(products) {
    return (products || [])
      .filter(isLowStock)
      .map((item) => {
        const target = Number(item.targetQuantity || 0);
        const suggestedQuantity = roundQuantity(Math.max(
          1,
          target > Number(item.quantity)
            ? target - Number(item.quantity)
            : Number(item.threshold || 0) - Number(item.quantity) + 1
        ));
        return { product: item, suggestedQuantity };
      })
      .sort((a, b) => Number(a.product.quantity) - Number(b.product.quantity));
  }

  function summarize(products, now) {
    const items = Array.isArray(products) ? products : [];
    return {
      productCount: items.length,
      totalUnits: items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
      totalValue: items.reduce(
        (sum, item) => sum + Number(item.quantity || 0) * Number(item.price || 0),
        0
      ),
      lowStockCount: items.filter(isLowStock).length,
      expiringSoonCount: items.filter((item) => expiryState(item, now) === "expiring").length,
      expiredCount: items.filter((item) => expiryState(item, now) === "expired").length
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
      const matchesQuery = !query || [item.name, item.sku, item.category, item.note, item.location, item.supplier]
        .some((value) => String(value || "").toLocaleLowerCase("fa").includes(query));
      const matchesCategory = !category || item.category === category;
      const matchesStatus = status === "all" ||
        (status === "low" && isLowStock(item)) ||
        (status === "ok" && !isLowStock(item)) ||
        (status === "expiring" && expiryState(item, settings.now) === "expiring") ||
        (status === "expired" && expiryState(item, settings.now) === "expired");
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
      lowFirst: (a, b) => Number(isLowStock(b)) - Number(isLowStock(a)) || Number(a.quantity) - Number(b.quantity) || byName(a, b),
      expiry: (a, b) => String(a.expiryDate || "9999-12-31").localeCompare(String(b.expiryDate || "9999-12-31")) || byName(a, b)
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
      item.note,
      item.location || "",
      item.supplier || "",
      item.expiryDate || "",
      Number(item.targetQuantity || 0)
    ]);
    return "\uFEFF" + [CSV_COLUMNS, ...rows]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\r\n");
  }

  const HISTORY_TYPES = [
    "create", "stock-in", "stock-out", "edit", "delete", "restore",
    "import", "sample", "undo-delete"
  ];

  const HISTORY_COLUMNS = [
    "زمان", "نوع تغییر", "نام کالا", "کد کالا", "مقدار تغییر",
    "موجودی قبل", "موجودی بعد", "دلیل"
  ];

  function normalizeHistoryEntry(raw, options) {
    const settings = options || {};
    if (!raw || typeof raw !== "object") return null;
    const productName = cleanText(raw.productName || raw.name, 100);
    if (!productName) return null;
    const delta = parseNumber(raw.delta, NaN);
    const quantityBefore = parseNumber(raw.quantityBefore, NaN);
    const quantityAfter = parseNumber(raw.quantityAfter, NaN);
    if (![delta, quantityBefore, quantityAfter].every(Number.isFinite)) return null;
    if (quantityBefore < 0 || quantityAfter < 0) return null;
    const type = HISTORY_TYPES.includes(raw.type) ? raw.type : "edit";
    return {
      id: cleanText(raw.id, 100) || (settings.idFactory ? settings.idFactory() : makeId()),
      productId: cleanText(raw.productId, 100),
      productName,
      sku: cleanText(raw.sku, 40),
      type,
      delta: roundQuantity(delta),
      quantityBefore: roundQuantity(quantityBefore),
      quantityAfter: roundQuantity(quantityAfter),
      reason: cleanText(raw.reason, 240),
      createdAt: cleanText(raw.createdAt, 40) || settings.now || new Date().toISOString()
    };
  }

  function createHistoryEntry(input, options) {
    const settings = options || {};
    const product = (input && input.product) || {};
    const quantityBefore = input && input.quantityBefore != null
      ? input.quantityBefore
      : Math.max(0, Number(product.quantity || 0) - Number((input && input.delta) || 0));
    const quantityAfter = input && input.quantityAfter != null
      ? input.quantityAfter
      : Number(product.quantity || 0);
    return normalizeHistoryEntry({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      type: input && input.type,
      delta: input && input.delta != null ? input.delta : quantityAfter - quantityBefore,
      quantityBefore,
      quantityAfter,
      reason: input && input.reason,
      createdAt: (input && input.createdAt) || settings.now
    }, settings);
  }

  function sortHistory(entries) {
    return [...(entries || [])].sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );
  }

  function historyToCsv(entries) {
    const labels = {
      "create": "ثبت کالا",
      "stock-in": "ورود موجودی",
      "stock-out": "خروج موجودی",
      "edit": "ویرایش",
      "delete": "حذف کالا",
      "restore": "بازیابی پشتیبان",
      "import": "واردکردن CSV",
      "sample": "داده نمونه",
      "undo-delete": "برگرداندن حذف"
    };
    const rows = sortHistory(entries).map((entry) => [
      entry.createdAt,
      labels[entry.type] || entry.type,
      entry.productName,
      entry.sku,
      entry.delta,
      entry.quantityBefore,
      entry.quantityAfter,
      entry.reason
    ]);
    return "\uFEFF" + [HISTORY_COLUMNS, ...rows]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\r\n");
  }

  function normalizeBarcode(value) {
    return cleanText(value, 80).replace(/\s+/g, "");
  }

  function findProductByBarcode(products, code) {
    const normalized = normalizeBarcode(code).toLocaleLowerCase();
    if (!normalized) return null;
    return (products || []).find((item) =>
      normalizeBarcode(item.sku).toLocaleLowerCase() === normalized
    ) || null;
  }

  function backupReminderState(lastBackupAt, options) {
    const settings = options || {};
    const now = settings.now ? new Date(settings.now) : new Date();
    const intervalDays = Math.max(1, Number(settings.intervalDays) || 7);
    const snoozedUntil = settings.snoozedUntil ? new Date(settings.snoozedUntil) : null;
    if (!settings.hasProducts || Number.isNaN(now.getTime())) {
      return { due: false, daysSinceBackup: null, intervalDays };
    }
    if (snoozedUntil && !Number.isNaN(snoozedUntil.getTime()) && snoozedUntil > now) {
      return { due: false, daysSinceBackup: null, intervalDays, snoozed: true };
    }
    const last = lastBackupAt ? new Date(lastBackupAt) : null;
    if (!last || Number.isNaN(last.getTime())) {
      return { due: true, daysSinceBackup: null, intervalDays, neverBackedUp: true };
    }
    const daysSinceBackup = Math.floor((now - last) / 86400000);
    return {
      due: daysSinceBackup >= intervalDays,
      daysSinceBackup,
      intervalDays,
      neverBackedUp: false
    };
  }

  function createBackup(products, exportedAt, history) {
    return {
      app: "anbarak",
      schemaVersion: 2,
      exportedAt: exportedAt || new Date().toISOString(),
      products: (products || []).map((item) => ({ ...item })),
      history: sortHistory((history || []).map((entry) => ({ ...entry })))
    };
  }

  function parseBackup(text, options) {
    let parsed;
    try {
      parsed = JSON.parse(String(text || ""));
    } catch (error) {
      return { products: [], history: [], skipped: 0, error: "invalid-json" };
    }
    const source = Array.isArray(parsed) ? parsed : parsed && parsed.products;
    if (!Array.isArray(source)) return { products: [], history: [], skipped: 0, error: "invalid-backup" };
    if (!Array.isArray(parsed) && parsed.app && parsed.app !== "anbarak") {
      return { products: [], history: [], skipped: source.length, error: "wrong-app" };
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
    const historySource = !Array.isArray(parsed) && Array.isArray(parsed.history)
      ? parsed.history
      : [];
    const seenHistoryIds = new Set();
    const history = [];
    historySource.forEach((raw) => {
      const entry = normalizeHistoryEntry(raw, options);
      if (!entry || seenHistoryIds.has(entry.id)) {
        skipped += 1;
        return;
      }
      seenHistoryIds.add(entry.id);
      history.push(entry);
    });
    return { products, history: sortHistory(history), skipped, error: null };
  }

  return {
    CSV_COLUMNS,
    HISTORY_COLUMNS,
    HISTORY_TYPES,
    backupReminderState,
    categories,
    cleanText,
    createBackup,
    createHistoryEntry,
    expiryState,
    filterProducts,
    findProductByBarcode,
    historyToCsv,
    isLowStock,
    normalizeBarcode,
    normalizeHistoryEntry,
    normalizeProduct,
    parseBackup,
    parseCsv,
    parseNumber,
    productsFromCsv,
    reorderSuggestions,
    sortHistory,
    summarize,
    toCsv
  };
});
