(function () {
  "use strict";

  const STORAGE_KEY = "anbarak.products.v1";
  const $ = (id) => document.getElementById(id);
  const form = $("productForm");
  const tableBody = $("productTableBody");
  let products = loadProducts();
  let toastTimer;

  function loadProducts() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value.filter((item) => item && typeof item.id === "string") : [];
    } catch (error) {
      console.error("Could not read saved inventory:", error);
      $("storageStatus").textContent = "خطا در خواندن اطلاعات ذخیره‌شده";
      return [];
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
      $("storageStatus").textContent = "اطلاعات روی این دستگاه ذخیره می‌شود";
      return true;
    } catch (error) {
      console.error("Could not save inventory:", error);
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
    toastTimer = setTimeout(() => element.classList.remove("show"), 2600);
  }

  function isLow(item) {
    return Number(item.quantity) <= Number(item.threshold);
  }

  function render() {
    const totalUnits = products.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const totalValue = products.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.price || 0), 0);
    $("totalProducts").textContent = number(products.length);
    $("totalUnits").textContent = number(totalUnits);
    $("totalValue").textContent = money(totalValue);
    $("lowStockCount").textContent = number(products.filter(isLow).length);

    const query = $("searchInput").value.trim().toLocaleLowerCase("fa");
    const filtered = products.filter((item) =>
      [item.name, item.sku, item.category].some((value) => String(value || "").toLocaleLowerCase("fa").includes(query))
    );
    tableBody.innerHTML = filtered.map((item) => {
      const low = isLow(item);
      const value = Number(item.quantity) * Number(item.price);
      return '<tr>' +
        '<td><span class="product-title">' + safe(item.name) + '</span>' +
        (item.note ? '<span class="muted">' + safe(item.note) + '</span>' : '') + '</td>' +
        '<td>' + safe(item.sku || "—") + '<span class="muted">' + safe(item.category || "بدون دسته") + '</span></td>' +
        '<td>' + number(item.quantity) + ' ' + safe(item.unit || "عدد") + '<span class="muted">حد هشدار: ' + number(item.threshold) + '</span></td>' +
        '<td>' + money(item.price) + '</td><td>' + money(value) + '</td>' +
        '<td><span class="status ' + (low ? "status-low" : "status-ok") + '">' + (low ? "نیازمند تأمین" : "موجود") + '</span></td>' +
        '<td><div class="row-actions"><button class="text-button" data-action="edit" data-id="' + safe(item.id) + '">ویرایش</button>' +
        '<button class="text-button delete-button" data-action="delete" data-id="' + safe(item.id) + '">حذف</button></div></td></tr>';
    }).join("");
    $("emptyState").hidden = filtered.length > 0;
    $("emptyState").textContent = products.length ? "موردی با این جست‌وجو پیدا نشد." : "هنوز کالایی ثبت نشده است. اولین کالا را از فرم بالا اضافه کن.";
    $("listDescription").textContent = number(filtered.length) + " کالا از " + number(products.length) + " کالا";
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
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const id = $("productId").value;
    const sku = $("productSku").value.trim();
    if (sku && products.some((item) => item.sku && item.sku.toLocaleLowerCase() === sku.toLocaleLowerCase() && item.id !== id)) {
      showToast("این کد کالا قبلاً ثبت شده است.");
      $("productSku").focus();
      return;
    }
    const previous = products.find((item) => item.id === id);
    const item = {
      id: id || (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)),
      name: $("productName").value.trim(),
      sku,
      category: $("productCategory").value.trim(),
      unit: $("productUnit").value.trim() || "عدد",
      quantity: Number($("productQuantity").value),
      threshold: Number($("productThreshold").value),
      price: Number($("productPrice").value),
      note: $("productNote").value.trim(),
      createdAt: previous ? previous.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (!item.name || !Number.isFinite(item.quantity) || item.quantity < 0 || !Number.isFinite(item.price) || item.price < 0 || !Number.isFinite(item.threshold) || item.threshold < 0) {
      showToast("لطفاً مقادیر واردشده را بررسی کن.");
      return;
    }
    const next = id ? products.map((entry) => entry.id === id ? item : entry) : products.concat(item);
    const old = products;
    products = next;
    if (!persist()) { products = old; return; }
    resetForm();
    render();
    showToast(id ? "تغییرات کالا ذخیره شد." : "کالا با موفقیت ثبت شد.");
  });

  tableBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.dataset.id;
    if (button.dataset.action === "edit") editProduct(id);
    if (button.dataset.action === "delete") {
      const item = products.find((entry) => entry.id === id);
      if (!item || !window.confirm("کالای «" + item.name + "» حذف شود؟")) return;
      const old = products;
      products = products.filter((entry) => entry.id !== id);
      if (!persist()) { products = old; return; }
      render();
      showToast("کالا حذف شد.");
    }
  });

  $("cancelEditButton").addEventListener("click", resetForm);
  $("addFirstButton").addEventListener("click", () => $("productName").focus());
  $("searchInput").addEventListener("input", render);

  $("exportButton").addEventListener("click", () => {
    if (!products.length) { showToast("هنوز کالایی برای خروجی گرفتن وجود ندارد."); return; }
    const columns = ["نام کالا", "کد کالا", "دسته‌بندی", "واحد", "تعداد موجودی", "حد هشدار", "قیمت خرید واحد", "ارزش موجودی", "یادداشت"];
    const rows = products.map((item) => [item.name, item.sku, item.category, item.unit, item.quantity, item.threshold, item.price, Number(item.quantity) * Number(item.price), item.note]);
    const csv = "\uFEFF" + [columns, ...rows].map((row) => row.map((value) => '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "anbarak-inventory.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("فایل CSV آماده شد.");
  });

  render();
})();