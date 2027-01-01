(function () {
  "use strict";

  const core = window.AnbarakCore;
  const STORAGE_KEY = "anbarak.products.v1";
  const HISTORY_KEY = "anbarak.history.v1";
  const LAST_BACKUP_KEY = "anbarak.lastBackupAt";
  const BACKUP_SNOOZE_KEY = "anbarak.backupReminderSnoozedUntil";
  const THEME_KEY = "anbarak.theme";
  const HISTORY_LIMIT = 1000;
  const $ = (id) => document.getElementById(id);
  const form = $("productForm");
  const tableBody = $("productTableBody");
  let products = loadProducts();
  let history = loadHistory();
  let toastTimer;
  let toastAction = null;
  let scannerStream = null;
  let scannerFrame = null;
  let scannerActive = false;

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

  function loadHistory() {
    try {
      const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (!Array.isArray(value)) return [];
      return core.sortHistory(value.map((entry) => core.normalizeHistoryEntry(entry)).filter(Boolean))
        .slice(0, HISTORY_LIMIT);
    } catch (error) {
      console.error("Could not read saved history:", error);
      return [];
    }
  }

  function replaceState(nextProducts, nextHistory) {
    const previousProducts = products;
    const previousHistory = history;
    products = nextProducts;
    history = core.sortHistory(nextHistory || history).slice(0, HISTORY_LIMIT);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      $("storageStatus").textContent = "اطلاعات روی این دستگاه ذخیره می‌شود";
      return true;
    } catch (error) {
      console.error("Could not save inventory:", error);
      products = previousProducts;
      history = previousHistory;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      } catch (rollbackError) {
        console.error("Could not roll back inventory:", rollbackError);
      }
      showToast("ذخیره‌سازی انجام نشد؛ فضای مرورگر را بررسی کن.");
      return false;
    }
  }

  function replaceProducts(nextProducts, historyEntries) {
    const additions = (historyEntries || []).filter(Boolean);
    return replaceState(nextProducts, additions.concat(history));
  }

  function historyEntry(product, type, quantityBefore, quantityAfter, reason) {
    return core.createHistoryEntry({
      product,
      type,
      quantityBefore,
      quantityAfter,
      delta: quantityAfter - quantityBefore,
      reason: reason || ""
    });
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

  function showToast(message, action) {
    const element = $("toast");
    $("toastMessage").textContent = message;
    toastAction = action && typeof action.handler === "function" ? action : null;
    $("toastActionButton").hidden = !toastAction;
    $("toastActionButton").textContent = toastAction ? toastAction.label : "برگردان";
    element.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      element.classList.remove("show");
      toastAction = null;
      $("toastActionButton").hidden = true;
    }, toastAction ? 9000 : 4200);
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

  const HISTORY_LABELS = {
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

  function renderHistory() {
    const query = $("historySearchInput").value.trim().toLocaleLowerCase("fa");
    const type = $("historyTypeFilter").value;
    const filtered = history.filter((entry) => {
      const matchesQuery = !query || [entry.productName, entry.sku, entry.reason]
        .some((value) => String(value || "").toLocaleLowerCase("fa").includes(query));
      const matchesType = type === "all" || entry.type === type ||
        (type === "delete" && entry.type === "undo-delete");
      return matchesQuery && matchesType;
    });
    const shown = filtered.slice(0, 100);
    $("historyTableBody").innerHTML = shown.map((entry) => {
      const deltaClass = entry.delta > 0
        ? "history-delta-positive"
        : entry.delta < 0 ? "history-delta-negative" : "";
      const deltaText = (entry.delta > 0 ? "+" : "") + number(entry.delta);
      const date = new Date(entry.createdAt);
      const dateText = Number.isNaN(date.getTime())
        ? entry.createdAt
        : new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(date);
      return "<tr><td>" + safe(dateText) + "</td>" +
        "<td>" + safe(HISTORY_LABELS[entry.type] || entry.type) + "</td>" +
        "<td><span class=\"product-title\">" + safe(entry.productName) + "</span>" +
        (entry.sku ? '<span class="muted">' + safe(entry.sku) + "</span>" : "") + "</td>" +
        '<td class="' + deltaClass + '">' + safe(deltaText) + "</td>" +
        "<td>" + number(entry.quantityBefore) + " ← " + number(entry.quantityAfter) + "</td>" +
        "<td>" + safe(entry.reason || "—") + "</td></tr>";
    }).join("");
    $("historyEmptyState").hidden = shown.length > 0;
    $("historyEmptyState").textContent = history.length
      ? "موردی با این جست‌وجو یا فیلتر در تاریخچه پیدا نشد."
      : "هنوز تغییری ثبت نشده است. با ثبت کالا یا کم‌وزیادکردن موجودی، تاریخچه اینجا دیده می‌شود.";
    $("historyDescription").textContent =
      number(shown.length) + " تغییر از " + number(filtered.length) + " تغییر" +
      (filtered.length > shown.length ? " (فقط ۱۰۰ مورد تازه‌تر نمایش داده می‌شود)" : "");
  }

  function renderBackupReminder() {
    let lastBackupAt = null;
    let snoozedUntil = null;
    try {
      lastBackupAt = localStorage.getItem(LAST_BACKUP_KEY);
      snoozedUntil = localStorage.getItem(BACKUP_SNOOZE_KEY);
    } catch (error) {}
    const state = core.backupReminderState(lastBackupAt, {
      hasProducts: products.length > 0,
      snoozedUntil,
      intervalDays: 7
    });
    $("backupBanner").hidden = !state.due;
    if (!state.due) return;
    $("backupBannerText").textContent = state.neverBackedUp
      ? "هنوز پشتیبان JSON نگرفته‌ای. اطلاعات فقط روی همین دستگاه ذخیره می‌شود و همگام‌سازی خودکار ندارد؛ یک پشتیبان بگیر و در جای امن نگه دار."
      : "از آخرین پشتیبان JSON تو " + number(state.daysSinceBackup) +
        " روز گذشته است. اطلاعات فقط روی همین دستگاه ذخیره می‌شود و همگام‌سازی خودکار ندارد.";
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
    renderHistory();
    renderBackupReminder();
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
    $("changeReason").value = "";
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
    const quantityBefore = previous ? Number(previous.quantity) : 0;
    const type = !previous
      ? "create"
      : item.quantity > quantityBefore ? "stock-in"
      : item.quantity < quantityBefore ? "stock-out" : "edit";
    const entry = historyEntry(
      item, type, quantityBefore, Number(item.quantity), $("changeReason").value.trim()
    );
    if (!replaceProducts(next, [entry])) return;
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
      const item = products.find((entry) => entry.id === id);
      if (!item) return;
      const delta = button.dataset.action === "increment" ? 1 : -1;
      const quantityAfter = Math.max(0, Number(item.quantity) + delta);
      if (quantityAfter === Number(item.quantity)) {
        showToast("موجودی «" + item.name + "» صفر است و کمتر نمی‌شود.");
        return;
      }
      const updated = { ...item, quantity: quantityAfter, updatedAt: new Date().toISOString() };
      const next = products.map((entry) => entry.id === id ? updated : entry);
      const entry = historyEntry(
        updated, delta > 0 ? "stock-in" : "stock-out",
        Number(item.quantity), quantityAfter, "تغییر سریع از فهرست"
      );
      if (!replaceProducts(next, [entry])) return;
      render();
    }
    if (button.dataset.action === "delete") {
      const item = products.find((entry) => entry.id === id);
      if (!item || !window.confirm("کالای «" + item.name + "» حذف شود؟")) return;
      const deleteEntry = historyEntry(item, "delete", Number(item.quantity), 0, "حذف کالا");
      if (!replaceProducts(products.filter((entry) => entry.id !== id), [deleteEntry])) return;
      if ($("productId").value === id) resetForm();
      render();
      showToast("کالا حذف شد.", {
        label: "برگردان",
        handler: () => {
          if (products.some((entry) => entry.id === item.id)) return;
          const undoEntry = historyEntry(item, "undo-delete", 0, Number(item.quantity), "برگرداندن حذف");
          if (!replaceProducts(products.concat(item), [undoEntry])) return;
          render();
          showToast("حذف «" + item.name + "» برگردانده شد.");
        }
      });
    }
  });

  $("toastActionButton").addEventListener("click", () => {
    const action = toastAction;
    toastAction = null;
    $("toast").classList.remove("show");
    $("toastActionButton").hidden = true;
    clearTimeout(toastTimer);
    if (action) action.handler();
  });
  $("historySearchInput").addEventListener("input", renderHistory);
  $("historyTypeFilter").addEventListener("change", renderHistory);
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

  function downloadBackup() {
    if (!products.length && !history.length) {
      showToast("هنوز داده‌ای برای پشتیبان‌گیری وجود ندارد.");
      return;
    }
    const now = new Date();
    download(
      "anbarak-backup-" + now.toISOString().slice(0, 10) + ".json",
      JSON.stringify(core.createBackup(products, now.toISOString(), history), null, 2),
      "application/json;charset=utf-8;"
    );
    try {
      localStorage.setItem(LAST_BACKUP_KEY, now.toISOString());
      localStorage.removeItem(BACKUP_SNOOZE_KEY);
    } catch (error) {}
    renderBackupReminder();
    showToast("فایل پشتیبان JSON آماده شد؛ آن را در جای امن نگه دار.");
  }

  $("backupButton").addEventListener("click", downloadBackup);
  $("backupNowButton").addEventListener("click", downloadBackup);
  $("backupLaterButton").addEventListener("click", () => {
    try {
      localStorage.setItem(
        BACKUP_SNOOZE_KEY,
        new Date(Date.now() + 7 * 86400000).toISOString()
      );
    } catch (error) {}
    renderBackupReminder();
    showToast("هفته بعد دوباره برای پشتیبان‌گیری یادآوری می‌کنم.");
  });
  $("exportHistoryButton").addEventListener("click", () => {
    if (!history.length) { showToast("هنوز تاریخچه‌ای برای خروجی گرفتن وجود ندارد."); return; }
    download("anbarak-history.csv", core.historyToCsv(history), "text/csv;charset=utf-8;");
    showToast("فایل CSV تاریخچه آماده شد.");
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
      const entries = result.products.map((item) =>
        historyEntry(item, "import", 0, Number(item.quantity), "واردکردن CSV")
      );
      if (!replaceProducts(products.concat(result.products), entries)) return;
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
      if (result.error || (!result.products.length && !result.history.length)) {
        showToast("این فایل، پشتیبان معتبر انبارک نیست.");
        return;
      }
      const message = "بازیابی این پشتیبان، " + number(products.length) +
        " کالا و " + number(history.length) + " رکورد تاریخچه فعلی را با " +
        number(result.products.length) + " کالا و " + number(result.history.length) +
        " رکورد تاریخچه فایل جایگزین می‌کند. ادامه می‌دهی؟";
      if (!window.confirm(message)) return;
      if (!replaceState(result.products, result.history)) return;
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
    const entries = additions.map((item) =>
      historyEntry(item, "sample", 0, Number(item.quantity), "داده نمونه")
    );
    if (!replaceProducts(products.concat(additions), entries)) return;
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

  function stopScanner() {
    scannerActive = false;
    if (scannerFrame) cancelAnimationFrame(scannerFrame);
    scannerFrame = null;
    if (scannerStream) scannerStream.getTracks().forEach((track) => track.stop());
    scannerStream = null;
    $("scannerVideo").srcObject = null;
  }

  function handleBarcode(code) {
    const normalized = core.normalizeBarcode(code);
    if (!normalized) {
      showToast("کدی وارد نشده است.");
      return;
    }
    stopScanner();
    if ($("scannerDialog").open) $("scannerDialog").close();
    const item = core.findProductByBarcode(products, normalized);
    if (item) {
      $("searchInput").value = item.sku || normalized;
      $("categoryFilter").value = "";
      $("statusFilter").value = "all";
      render();
      $("listTitle").scrollIntoView({ behavior: "smooth", block: "start" });
      showToast("کالا پیدا شد: «" + item.name + "» با موجودی " + number(item.quantity) + " " + item.unit + ".");
      return;
    }
    resetForm();
    $("productSku").value = normalized;
    $("formPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    $("productName").focus({ preventScroll: true });
    showToast("کالایی با کد «" + normalized + "» پیدا نشد؛ کد در فرم ثبت کالا گذاشته شد.");
  }

  async function startScanner() {
    const dialog = $("scannerDialog");
    $("manualBarcodeInput").value = "";
    if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
    else dialog.setAttribute("open", "");

    if (!("BarcodeDetector" in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $("scannerStatus").textContent =
        "اسکن با دوربین در این مرورگر پشتیبانی نمی‌شود؛ کد را دستی وارد کن یا از مرورگر دیگری استفاده کن.";
      $("manualBarcodeInput").focus();
      return;
    }

    try {
      let formats;
      try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        const wanted = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];
        formats = wanted.filter((format) => supported.includes(format));
      } catch (error) {
        formats = undefined;
      }
      const detector = new window.BarcodeDetector(formats && formats.length ? { formats } : undefined);
      scannerStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      const video = $("scannerVideo");
      video.srcObject = scannerStream;
      await video.play();
      scannerActive = true;
      $("scannerStatus").textContent = "بارکد را روبه‌روی دوربین نگه دار.";
      const scan = async () => {
        if (!scannerActive) return;
        try {
          const results = await detector.detect(video);
          const found = results.find((result) => result && result.rawValue);
          if (found) {
            handleBarcode(found.rawValue);
            return;
          }
        } catch (error) {
          // Some browsers throw while the video frame is not ready; keep scanning.
        }
        scannerFrame = requestAnimationFrame(scan);
      };
      scannerFrame = requestAnimationFrame(scan);
    } catch (error) {
      console.error("Could not start barcode scanner:", error);
      stopScanner();
      $("scannerStatus").textContent =
        "دسترسی به دوربین ممکن نشد؛ اجازه دوربین را بررسی کن یا کد را دستی وارد کن.";
      $("manualBarcodeInput").focus();
    }
  }

  $("scanBarcodeButton").addEventListener("click", startScanner);
  $("closeScannerButton").addEventListener("click", () => {
    stopScanner();
    if ($("scannerDialog").open) $("scannerDialog").close();
  });
  $("scannerDialog").addEventListener("close", stopScanner);
  $("scannerDialog").addEventListener("cancel", stopScanner);
  $("manualBarcodeForm").addEventListener("submit", (event) => {
    event.preventDefault();
    handleBarcode($("manualBarcodeInput").value);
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
