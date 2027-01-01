(function () {
  "use strict";

  const core = window.AnbarakCore;
  const STORAGE_KEY = "anbarak.products.v1";
  const THEME_KEY = "anbarak.theme";
  const $ = (id) => document.getElementById(id);
  const form = $("productForm");
  const tableBody = $("productTableBody");
  let products = loadProducts();
  let toastTimer;

  function loadProducts() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(value)) return [];
      return value.map((item) => core.normalizeProduct(item)).filter(Boolean);
    } catch (error) {
      console.error("Could not read saved inventory:", error);
      $("storageStatus").textContent = "خطا در خواندن اطلاعات ذخیره‌شده";
      return [];
    }
  }

  function replaceProducts(nextProducts) {
    const previous = products;
    products = nextProducts;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
      $("storageStatus").textContent = "اطلاعات روی این دستگاه ذخیره می‌شود";
      return true;
    } catch (error) {
      console.error("Could not save inventory:", error);
      products = previous;
      showToast("ذخیره‌سازی انجام نشد؛ فضای مرورگر را بررسی کن.");
      return false;
    }
  }

  function number(value) {
    return new Intl.NumberFormat("fa-IR").format(Number(value) || 0);
  }

  function money(value) {
    return number(value) + " تومان";
  }

  function safe(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function showToast(message) {
    const element = $("toast");
    element.textContent = message;
    element.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove("show"), 4200);
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function updateCategoryControls() {
    const available = core.categories(products);
    const selected = $("categoryFilter").value;
    $("categoryFilter").innerHTML = '<option value="">همه دسته‌ها</option>' + available
      .map((category) => '<option value="' + safe(category) + '">' + safe(category) + "</option>")
      .join("");
    $("categoryFilter").value = available.includes(selected) ? selected : "";
    $("categoryOptions").innerHTML = available
      .map((category) => '<option value="' + safe(category) + '"></option>')
      .join("");
  }

  function visibleProducts() {
    return core.filterProducts(products, {
      query: $("searchInput").value,
      category: $("categoryFilter").value,
      status: $("statusFilter").value,
      sort: $("sortSelect").value
    });
  }

  function render() {
    updateCategoryControls();
    const summary = core.summarize(products);
    $("totalProducts").textContent = number(summary.productCount);
    $("totalUnits").textContent = number(summary.totalUnits);
    $("totalValue").textContent = money(summary.totalValue);
    $("lowStockCount").textContent = number(summary.lowStockCount);

    const filtered = visibleProducts();
    tableBody.innerHTML = filtered.map((item) => {
      const low = core.isLowStock(item);
      const value = Number(item.quantity) * Number(item.price);
      return "<tr>" +
        '<td><span class="product-title">' + safe(item.name) + "</span>" +
        (item.note ? '<span class="muted">' + safe(item.note) + "</span>" : "") + "</td>" +
        "<td>" + safe(item.sku || "—") + '<span class="muted">' + safe(item.category || "بدون دسته") + "</span></td>" +
        "<td>" + number(item.quantity) + " " + safe(item.unit || "عدد") +
        '<span class="muted">حد هشدار: ' + number(item.threshold) + "</span></td>" +
        "<td>" + money(item.price) + "</td><td>" + money(value) + "</td>" +
        '<td><span class="status ' + (low ? "status-low" : "status-ok") + '">' +
        (low ? "نیازمند تأمین" : "موجود") + "</span></td>" +
        '<td class="actions-column"><div class="row-actions">' +
        '<button class="text-button" type="button" data-action="decrement" data-id="' + safe(item.id) +
        '" aria-label="کم‌کردن موجودی ' + safe(item.name) + '">−</button>' +
        '<button class="text-button" type="button" data-action="increment" data-id="' + safe(item.id) +
        '" aria-label="افزایش موجودی ' + safe(item.name) + '">+</button>' +
        '<button class="text-button" type="button" data-action="edit" data-id="' + safe(item.id) +
        '" aria-label="ویرایش ' + safe(item.name) + '">ویرایش</button>' +
        '<button class="text-button delete-button" type="button" data-action="delete" data-id="' + safe(item.id) +
        '" aria-label="حذف ' + safe(item.name) + '">حذف</button></div></td></tr>';
    }).join("");

    $("emptyState").hidden = filtered.length > 0;
    $("emptyState").textContent = products.length
      ? "موردی با این جست‌وجو یا فیلتر پیدا نشد."
      : "هنوز کالایی ثبت نشده است. اولین کالا را از فرم بالا اضافه کن یا داده نمونه را امتحان کن.";
    $("listDescription").textContent = number(filtered.length) + " کالا از " + number(products.length) + " کالا";
    $("printReportMeta").textContent =
      "تاریخ گزارش: " + new Intl.DateTimeFormat("fa-IR", { dateStyle: "full", timeStyle: "short" }).format(new Date()) +
      " | کالاهای نمایش‌داده‌شده: " + number(filtered.length) + " از " + number(products.length);
  }

  function resetForm() {
    form.reset();
    $("productId").value = "";
    $("productUnit").value = "عدد";
    $("productQuantity").value = "0";
    $("productThreshold").value = "5";
    $("productPrice").value = "0";
    $("formTitle").textContent = "ثبت کالای جدید";
    $("saveButton").textContent = "ذخیره کالا";
    $("cancelEditButton").hidden = true;
  }

  function editProduct(id) {
    const item = products.find((product) => product.id === id);
    if (!item) return;
    $("productId").value = item.id;
    $("productName").value = item.name;
    $("productSku").value = item.sku || "";
    $("productCategory").value = item.category || "";
    $("productUnit").value = item.unit || "عدد";
    $("productQuantity").value = item.quantity;
    $("productThreshold").value = item.threshold;
    $("productPrice").value = item.price;
    $("productNote").value = item.note || "";
    $("formTitle").textContent = "ویرایش کالا";
    $("saveButton").textContent = "ذخیره تغییرات";
    $("cancelEditButton").hidden = false;
    $("formPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    $("productName").focus({ preventScroll: true });
  }

  function updateThemeButton() {
    const dark = document.documentElement.dataset.theme === "dark";
    $("themeButton").textContent = dark ? "حالت روشن" : "حالت تیره";
    $("themeButton").setAttribute("aria-pressed", String(dark));
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const id = $("productId").value;
    const sku = $("productSku").value.trim();
    if (sku && products.some((item) =>
      item.sku && item.sku.toLocaleLowerCase() === sku.toLocaleLowerCase() && item.id !== id
    )) {
      showToast("این کد کالا قبلاً ثبت شده است.");
      $("productSku").focus();
      return;
    }

    const previous = products.find((item) => item.id === id);
    const item = core.normalizeProduct({
      id: id || undefined,
      name: $("productName").value,
      sku,
      category: $("productCategory").value,
      unit: $("productUnit").value,
      quantity: $("productQuantity").value,
      threshold: $("productThreshold").value,
      price: $("productPrice").value,
      note: $("productNote").value,
      createdAt: previous ? previous.createdAt : undefined,
      updatedAt: new Date().toISOString()
    });
    if (!item) {
      showToast("لطفاً مقادیر واردشده را بررسی کن.");
      return;
    }

    const next = id
      ? products.map((entry) => entry.id === id ? item : entry)
      : products.concat(item);
    if (!replaceProducts(next)) return;
    resetForm();
    render();
    showToast(id ? "تغییرات کالا ذخیره شد." : "کالا با موفقیت ثبت شد.");
  });

  tableBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.dataset.id;
    if (button.dataset.action === "edit") editProduct(id);
    if (button.dataset.action === "increment" || button.dataset.action === "decrement") {
      const delta = button.dataset.action === "increment" ? 1 : -1;
      const next = products.map((entry) => entry.id === id
        ? { ...entry, quantity: Math.max(0, Number(entry.quantity) + delta), updatedAt: new Date().toISOString() }
        : entry);
      if (!replaceProducts(next)) return;
      render();
    }
    if (button.dataset.action === "delete") {
      const item = products.find((entry) => entry.id === id);
      if (!item || !window.confirm("کالای «" + item.name + "» حذف شود؟")) return;
      if (!replaceProducts(products.filter((entry) => entry.id !== id))) return;
      if ($("productId").value === id) resetForm();
      render();
      showToast("کالا حذف شد.");
    }
  });

  $("cancelEditButton").addEventListener("click", resetForm);
  $("addFirstButton").addEventListener("click", () => {
    $("formPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    $("productName").focus({ preventScroll: true });
  });
  ["searchInput", "categoryFilter", "statusFilter", "sortSelect"].forEach((id) => {
    $(id).addEventListener(id === "searchInput" ? "input" : "change", render);
  });

  $("themeButton").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme !== "dark";
    if (dark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch (error) {}
    updateThemeButton();
  });

  $("exportButton").addEventListener("click", () => {
    if (!products.length) { showToast("هنوز کالایی برای خروجی گرفتن وجود ندارد."); return; }
    download("anbarak-inventory.csv", core.toCsv(products), "text/csv;charset=utf-8;");
    showToast("فایل CSV آماده شد.");
  });

  $("backupButton").addEventListener("click", () => {
    if (!products.length) { showToast("هنوز کالایی برای پشتیبان‌گیری وجود ندارد."); return; }
    const date = new Date().toISOString().slice(0, 10);
    download(
      "anbarak-backup-" + date + ".json",
      JSON.stringify(core.createBackup(products), null, 2),
      "application/json;charset=utf-8;"
    );
    showToast("فایل پشتیبان JSON آماده شد.");
  });

  $("importCsvButton").addEventListener("click", () => $("csvFileInput").click());
  $("restoreButton").addEventListener("click", () => $("backupFileInput").click());

  $("csvFileInput").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const result = core.productsFromCsv(await file.text(), products);
      if (result.error === "missing-name-header") {
        showToast("ستون «نام کالا» در فایل CSV پیدا نشد.");
        return;
      }
      if (!result.products.length) {
        showToast("کالای تازه‌ای از فایل CSV وارد نشد؛ ردیف‌ها تکراری یا نامعتبر بودند.");
        return;
      }
      if (!replaceProducts(products.concat(result.products))) return;
      render();
      showToast(
        number(result.products.length) + " کالا از CSV وارد شد" +
        (result.skipped ? " و " + number(result.skipped) + " ردیف تکراری یا نامعتبر رد شد." : ".")
      );
    } catch (error) {
      console.error("Could not import CSV:", error);
      showToast("خواندن فایل CSV انجام نشد.");
    }
  });

  $("backupFileInput").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const result = core.parseBackup(await file.text());
      if (result.error || !result.products.length) {
        showToast("این فایل، پشتیبان معتبر انبارک نیست.");
        return;
      }
      const message = "بازیابی این پشتیبان، " + number(products.length) +
        " کالای فعلی را با " + number(result.products.length) + " کالای فایل جایگزین می‌کند. ادامه می‌دهی؟";
      if (!window.confirm(message)) return;
      if (!replaceProducts(result.products)) return;
      resetForm();
      render();
      showToast(
        "پشتیبان بازیابی شد" +
        (result.skipped ? " و " + number(result.skipped) + " مورد نامعتبر یا تکراری رد شد." : ".")
      );
    } catch (error) {
      console.error("Could not restore backup:", error);
      showToast("خواندن فایل پشتیبان انجام نشد.");
    }
  });

  $("sampleButton").addEventListener("click", () => {
    const samples = [
      { name: "کاغذ A4", sku: "DEMO-1001", category: "لوازم اداری", unit: "بسته", quantity: 24, threshold: 5, price: 185000, note: "داده نمونه" },
      { name: "خودکار آبی", sku: "DEMO-1002", category: "لوازم اداری", unit: "عدد", quantity: 8, threshold: 10, price: 18000, note: "داده نمونه؛ نیازمند تأمین" },
      { name: "چسب نواری", sku: "DEMO-1003", category: "بسته‌بندی", unit: "عدد", quantity: 36, threshold: 8, price: 42000, note: "داده نمونه" },
      { name: "کارتن بسته‌بندی", sku: "DEMO-1004", category: "بسته‌بندی", unit: "عدد", quantity: 4, threshold: 12, price: 65000, note: "داده نمونه؛ نیازمند تأمین" }
    ];
    const existingSkus = new Set(products.map((item) => item.sku.toLocaleLowerCase()).filter(Boolean));
    const additions = samples
      .filter((item) => !existingSkus.has(item.sku.toLocaleLowerCase()))
      .map((item) => core.normalizeProduct(item));
    if (!additions.length) { showToast("داده‌های نمونه قبلاً اضافه شده‌اند."); return; }
    if (!replaceProducts(products.concat(additions))) return;
    render();
    showToast(number(additions.length) + " کالای نمونه اضافه شد؛ هر وقت خواستی می‌توانی حذفشان کنی.");
  });

  $("printButton").addEventListener("click", () => {
    if (!products.length) { showToast("هنوز کالایی برای گزارش چاپی وجود ندارد."); return; }
    render();
    window.print();
  });

  $("copyLowStockButton").addEventListener("click", async () => {
    const lowStock = core.filterProducts(products, { status: "low", sort: "quantityAsc" });
    if (!lowStock.length) { showToast("کالای نیازمند تأمینی وجود ندارد."); return; }
    const text = "فهرست تأمین انبارک\n" + lowStock.map((item) =>
      "- " + item.name + (item.sku ? " (" + item.sku + ")" : "") + ": " +
      number(item.quantity) + " " + item.unit + " (حد هشدار: " + number(item.threshold) + ")"
    ).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("فهرست تأمین کپی شد.");
    } catch (error) {
      download("anbarak-low-stock.txt", text, "text/plain;charset=utf-8;");
      showToast("کپی ممکن نشد؛ فهرست تأمین به‌صورت فایل متنی آماده شد.");
    }
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = target && (target.matches("input, select, textarea") || target.isContentEditable);
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "/") { event.preventDefault(); $("searchInput").focus(); }
    if (event.key.toLocaleLowerCase() === "n") { event.preventDefault(); $("addFirstButton").click(); }
  });

  if ("serviceWorker" in navigator && /^https?:$/.test(window.location.protocol)) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("service-worker.js").catch((error) => {
        console.warn("Service worker registration failed:", error);
      });
    });
  }

  updateThemeButton();
  render();
})();
