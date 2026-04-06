// ================================================================
//  CONTROL – Inventory Management System  |  app.js
//  Features: Optimistic UI · POS · PDF Reports · Stock Alerts · 
//            Barcode Scanner · Sale Delete · Category Delete
// ================================================================

// ── STATE ────────────────────────────────────────────────────────
let products     = [];
let sales        = [];
let categories   = [];
let activityLogs = [];
let cart         = [];               // POS cart
let editingProductId   = null;
let currentProductImage = '';
let selectedDateStr    = null;
let calDate            = new Date();
let scannerInstance    = null;
let scanHistory        = [];
let lastScannedProduct = null;
let alertPanelOpen     = false;

const calMonths   = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const calDayNames = ['Mo','Tu','We','Th','Fr','Sa','Su'];

// ── API HELPER ────────────────────────────────────────────────────
async function api(url, body = null) {
  const opts = body
    ? { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) }
    : { method:'GET' };
  const res = await fetch(url, opts);
  return res.json();
}

// ── FETCH ALL DATA ─────────────────────────────────────────────────
async function fetchData() {
  try {
    const data = await api('/api/data/');
    if (data.error) throw new Error(data.error);
    products     = data.products     || [];
    sales        = data.sales        || [];
    categories   = data.categories   || [];
    activityLogs = data.logs         || [];
    renderAll();
    updateStockAlerts();
  } catch (e) { console.error('Fetch error:', e); }
}

function renderAll() {
  renderDashboard();
  renderProducts();
  renderSalesFullTable();
  renderCategories();
  renderInventory();
  renderCalendar();
  renderPosGrid();
}

// ── NAVIGATION ────────────────────────────────────────────────────
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const page = document.getElementById('page-' + name);
  if (page) page.classList.add('active');
  const map = ['dashboard','products','pos','scanner','categories','inventory'];
  const idx = map.indexOf(name);
  const navItems = document.querySelectorAll('.nav-item');
  if (idx >= 0 && navItems[idx]) navItems[idx].classList.add('active');
  if (name !== 'scanner' && scannerInstance) stopScanner();
  if (name === 'pos')        { renderPosGrid(); setPosDate(); }
  if (name === 'dashboard')  renderDashboard();
  if (name === 'products')   renderProducts();
  if (name === 'categories') renderCategories();
  if (name === 'inventory')  renderInventory();
}

// ── MODALS ────────────────────────────────────────────────────────
function openModal(name, editData = null) {
  if (name === 'add-product') {
    populateCategorySelect('p-category');
    editingProductId    = null;
    currentProductImage = '';
    resetForm('add-product');
    const btn = document.getElementById('btn-save-product');
    if (editData) {
      editingProductId                              = editData.id;
      document.getElementById('p-name').value      = editData.name      || '';
      document.getElementById('p-sku').value        = editData.sku       || '';
      document.getElementById('p-category').value  = editData.catId     || '';
      document.getElementById('p-price').value     = editData.price     || '';
      document.getElementById('p-cost').value      = editData.cost_price || '';
      document.getElementById('p-stock').value     = editData.stock     || '';
      document.getElementById('p-threshold').value = editData.threshold || 5;
      document.getElementById('p-notes').value     = editData.notes     || '';
      currentProductImage = editData.image || '';
      if (btn) btn.textContent = 'Update Product';
      calcProfitPreview();
    } else {
      if (btn) btn.textContent = 'Save Product';
      calcProfitPreview();
    }
  }
  if (name === 'add-sale') {
    if (!products.length) { showToast('Add a product first!', 'warn'); return; }
    populateProductSelect(); setTodayDate();
  }
  document.getElementById('modal-' + name).classList.add('open');
}

function closeModal(name) {
  document.getElementById('modal-' + name).classList.remove('open');
  resetForm(name);
}

function resetForm(name) {
  const wrap = document.getElementById('modal-' + name);
  if (!wrap) return;
  wrap.querySelectorAll('input:not([type=button]),select,textarea').forEach(el => { el.value = ''; });
  if (name === 'add-product') { currentProductImage = ''; editingProductId = null; }
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.modal-overlay').forEach(o => {
    o.addEventListener('click', e => { if (e.target === o) o.classList.remove('open'); });
  });
  fetchData();
});

// ── TOAST ─────────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.className = 'toast toast-' + type;
  t.textContent = msg;
  t.style.display = 'flex';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.style.display = 'none'; }, 3000);
}

// ── STOCK ALERTS ──────────────────────────────────────────────────
function updateStockAlerts() {
  const low  = products.filter(p => p.stock > 0 && p.stock <= (p.threshold || 5));
  const out  = products.filter(p => p.stock === 0);
  const total = low.length + out.length;

  const badge     = document.getElementById('alert-badge');
  const statBadge = document.getElementById('stat-lowstock');
  if (badge) { badge.textContent = total; badge.style.display = total > 0 ? 'flex' : 'none'; }
  if (statBadge) statBadge.textContent = total;

  // Render alert list
  const list = document.getElementById('alert-list');
  if (!list) return;
  if (!total) {
    list.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-light);font-size:13px">✅ All stock levels healthy</div>';
    return;
  }
  list.innerHTML = [
    ...out.map(p => `<div class="alert-item alert-out">
      <span class="alert-icon">🔴</span>
      <div class="alert-info"><div class="alert-name">${p.name}</div><div class="alert-meta">OUT OF STOCK · ${p.catName || ''}</div></div>
      <button class="btn btn-primary" style="padding:4px 10px;font-size:11px" onclick="openModal('add-product',${JSON.stringify(p).replace(/"/g,'&quot;')})">Restock</button>
    </div>`),
    ...low.map(p => `<div class="alert-item alert-low">
      <span class="alert-icon">🟡</span>
      <div class="alert-info"><div class="alert-name">${p.name}</div><div class="alert-meta">${p.stock} left · Alert at ${p.threshold}</div></div>
      <button class="btn btn-secondary" style="padding:4px 10px;font-size:11px" onclick="openModal('add-product',${JSON.stringify(p).replace(/"/g,'&quot;')})">Edit</button>
    </div>`)
  ].join('');

  // Auto-toast first time low stock detected
  if (out.length > 0) showToast(`⚠️ ${out.length} product(s) out of stock!`, 'warn');
}

function toggleAlertPanel() {
  const panel = document.getElementById('alert-panel');
  alertPanelOpen = !alertPanelOpen;
  panel.style.display = alertPanelOpen ? 'block' : 'none';
}

// ── PROFIT PREVIEW ─────────────────────────────────────────────
function calcProfitPreview() {
  const priceEl = document.getElementById('p-price');
  const costEl  = document.getElementById('p-cost');
  if (!priceEl || !costEl) return;
  const price = parseFloat(priceEl.value) || 0;
  const cost  = parseFloat(costEl.value)  || 0;
  const el    = document.getElementById('profit-preview');
  if (!el) return;
  if (!price) { el.textContent = 'Enter selling price'; el.className = 'profit-preview'; return; }
  if (!cost)  { el.innerHTML = `<span style="color:var(--text-light)">Set cost to see profit</span>`; return; }
  const profit = price - cost;
  const margin = ((profit / price) * 100).toFixed(1);
  if (profit < 0) {
    el.innerHTML = `<span class="profit-neg">↓ Loss: ${formatCurrency(Math.abs(profit))} per unit</span>`;
  } else {
    el.innerHTML = `<span class="profit-pos">↑ ${formatCurrency(profit)} &nbsp; <span class="profit-pct">${margin}%</span></span>`;
  }
}

// ── PRODUCT ACTIONS ───────────────────────────────────────────────
function handleProductImage(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => { currentProductImage = e.target.result; };
  reader.readAsDataURL(file);
}

function toggleColor(el) { el.classList.toggle('selected'); }

function populateCategorySelect(id) {
  const sel = document.getElementById(id);
  if (!sel) return;
  sel.innerHTML = '<option value="">No Category</option>' +
    categories.map(c => `<option value="${c.id}">${c.icon || '📦'} ${c.name}</option>`).join('');
}

async function saveProductAction() {
  const name      = document.getElementById('p-name').value.trim();
  const priceEl = document.getElementById('p-price');
  const costEl  = document.getElementById('p-cost');
  const price     = priceEl ? parseFloat(priceEl.value) || 0 : 0;
  const cost      = costEl ? parseFloat(costEl.value) || 0 : 0;
  const profit    = cost > 0 ? price - cost : null;
  const stock     = parseInt(document.getElementById('p-stock').value)   || 0;
  const threshold = parseInt(document.getElementById('p-threshold').value) || 5;
  const sku       = document.getElementById('p-sku').value.trim() || ('SKU-' + Date.now().toString().slice(-5));
  const catId     = document.getElementById('p-category').value;
  const notes     = document.getElementById('p-notes').value.trim();
  const colors    = [...document.querySelectorAll('#color-picker .color-opt.selected')].map(c => c.dataset.color);
  const cat       = categories.find(c => c.id === catId);
  if (!name) { showToast('Product name required', 'warn'); return; }

  const payload = { name, sku, catId, price, cost_price: cost, profit_per_unit: profit,
    stock, threshold, notes, colors, image: currentProductImage,
    catName: cat ? cat.name : '', catIcon: cat ? cat.icon : '📦' };

  closeModal('add-product');

  // Optimistic update
  if (editingProductId) {
    const idx = products.findIndex(p => p.id === editingProductId);
    if (idx >= 0) products[idx] = { ...products[idx], ...payload };
    showToast('Product updated ✓');
  } else {
    products.unshift({ id: 'tmp-' + Date.now(), ...payload });
    showToast('Product saved ✓');
  }
  renderProducts(); renderDashboard(); renderInventory(); renderPosGrid(); updateStockAlerts();

  const url  = editingProductId ? '/api/product/update/' : '/api/product/add/';
  const body = editingProductId ? { ...payload, id: editingProductId } : payload;
  try { await api(url, body); await fetchData(); } catch(e) { showToast('Cloud sync failed', 'error'); }
}

function openModalEdit(encoded) {
  const data = JSON.parse(decodeURIComponent(encoded));
  openModal('add-product', data);
}

async function deleteProduct(id, name) {
  if (!confirm(`Delete "${name}"?`)) return;
  products = products.filter(p => p.id !== id);
  renderProducts(); renderDashboard(); renderInventory(); renderPosGrid(); updateStockAlerts();
  showToast('Product deleted');
  try { await api('/api/product/delete/', { id, name }); await fetchData(); }
  catch(e) { showToast('Delete sync failed', 'error'); }
}

// ── SALE ACTIONS ──────────────────────────────────────────────────
function populateProductSelect() {
  const sel = document.getElementById('s-product');
  if (!sel) return;
  sel.innerHTML = '<option value="">Select product</option>' +
    products.map(p => `<option value="${p.id}">${p.name} (${p.stock} left)</option>`).join('');
}

function fillSaleDetails() {
  const p = products.find(x => x.id === document.getElementById('s-product').value);
  if (!p) return;
  document.getElementById('s-price').value = p.price;
  const col = document.getElementById('s-color');
  col.innerHTML = '<option value="">Any</option>' +
    (p.colors || []).map(c => `<option value="${c}">${c}</option>`).join('');
  calcSaleTotal();
}

function calcSaleTotal() {
  const qty   = parseFloat(document.getElementById('s-qty').value)   || 0;
  const price = parseFloat(document.getElementById('s-price').value) || 0;
  document.getElementById('s-total').value = formatCurrency(qty * price);
}

function setTodayDate() {
  const el = document.getElementById('s-date');
  if (el) el.value = new Date().toISOString().split('T')[0];
}

async function addSale() {
  const pid   = document.getElementById('s-product').value;
  const qty   = parseInt(document.getElementById('s-qty').value)     || 0;
  const price = parseFloat(document.getElementById('s-price').value) || 0;
  const date  = document.getElementById('s-date').value;
  const notes = document.getElementById('s-notes').value.trim();
  const color = document.getElementById('s-color').value;
  const p     = products.find(x => x.id === pid);
  if (!p || qty <= 0) { showToast('Select product and quantity', 'warn'); return; }
  if (p.stock < qty)  { showToast(`Only ${p.stock} in stock!`, 'warn'); return; }

  const saleObj = { productId: pid, productName: p.name, catName: p.catName || '',
    color: color || '—', qty, price, total: qty * price, date, notes };

  closeModal('add-sale');
  sales.unshift({ id: 'tmp-' + Date.now(), ...saleObj });
  const idx = products.findIndex(x => x.id === pid);
  if (idx >= 0) products[idx] = { ...products[idx], stock: products[idx].stock - qty };
  showToast(`Sale: ${formatCurrency(qty * price)} ✓`);
  renderAll(); updateStockAlerts();

  try { await api('/api/sale/add/', saleObj); await fetchData(); }
  catch(e) { showToast('Sync failed', 'error'); }
}

async function deleteSale(id) {
  if (!confirm('Delete this sale? Stock will be restored.')) return;
  const sale = sales.find(s => s.id === id);
  // Optimistic: remove from list & restore stock
  sales = sales.filter(s => s.id !== id);
  if (sale) {
    const idx = products.findIndex(p => p.id === sale.productId);
    if (idx >= 0) products[idx] = { ...products[idx], stock: products[idx].stock + parseInt(sale.qty || 0) };
  }
  showToast('Sale deleted, stock restored');
  renderDashboard(); renderSalesFullTable(); renderInventory(); updateStockAlerts();

  try { await api('/api/sale/delete/', { id }); await fetchData(); }
  catch(e) { showToast('Delete sync failed', 'error'); }
}

// ── POS ───────────────────────────────────────────────────────────
let posSearch = '';

function filterPosProducts(val) { posSearch = val.toLowerCase(); renderPosGrid(); }

function setPosDate() {
  const el = document.getElementById('pos-date');
  if (el && !el.value) {
    // datetime-local format: YYYY-MM-DDTHH:MM
    const now = new Date();
    const pad = n => String(n).padStart(2,'0');
    el.value = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
}

function renderPosGrid() {
  const grid = document.getElementById('pos-product-grid');
  if (!grid) return;
  const filtered = products.filter(p =>
    !posSearch || p.name.toLowerCase().includes(posSearch) || (p.sku || '').toLowerCase().includes(posSearch)
  );
  if (!filtered.length) { grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">No products.</div>'; return; }
  grid.innerHTML = filtered.map(p => {
    const inCart = cart.find(c => c.id === p.id);
    const outOfStock = p.stock === 0;
    return `<div class="pos-item ${outOfStock ? 'pos-item-disabled' : ''}" onclick="${outOfStock ? '' : `addToCart('${p.id}')`}">
      ${p.image ? `<img src="${p.image}" class="pos-item-img">` : `<div class="pos-item-img-placeholder">${p.catIcon || '📦'}</div>`}
      <div class="pos-item-name">${p.name}</div>
      <div class="pos-item-price">${formatCurrency(p.price)}</div>
      <div class="pos-item-stock ${p.stock <= (p.threshold || 5) ? 'warn' : ''}">${p.stock === 0 ? 'Out of stock' : p.stock + ' left'}</div>
      ${inCart ? `<div class="pos-item-in-cart">✓ ×${inCart.qty}</div>` : ''}
    </div>`;
  }).join('');
}

function addToCart(pid) {
  const p = products.find(x => x.id === pid);
  if (!p || p.stock === 0) return;
  const existing = cart.find(c => c.id === pid);
  if (existing) {
    if (existing.qty >= p.stock) { showToast('Max stock reached', 'warn'); return; }
    existing.qty++;
  } else {
    cart.push({ id: pid, name: p.name, price: p.price, qty: 1, catName: p.catName, productId: pid, colors: p.colors || [] });
  }
  renderCart(); renderPosGrid();
}

function removeFromCart(pid) {
  cart = cart.filter(c => c.id !== pid);
  renderCart(); renderPosGrid();
}

function changeCartQty(pid, delta) {
  const item = cart.find(c => c.id === pid);
  const p    = products.find(x => x.id === pid);
  if (!item) return;
  item.qty = Math.max(1, Math.min(item.qty + delta, p ? p.stock : 999));
  renderCart(); renderPosGrid();
}

function renderCart() {
  const el = document.getElementById('pos-cart-items');
  if (!el) return;
  if (!cart.length) { el.innerHTML = '<div class="empty-state">No items added.</div>'; updatePosTotal(); return; }
  el.innerHTML = cart.map(item => `
    <div class="cart-item">
      <div class="cart-item-info">
        <div class="cart-item-name">${item.name}</div>
        <div class="cart-item-price">${formatCurrency(item.price)} each</div>
      </div>
      <div class="cart-item-controls">
        <button class="cart-qty-btn" onclick="changeCartQty('${item.id}',-1)">−</button>
        <span class="cart-qty">${item.qty}</span>
        <button class="cart-qty-btn" onclick="changeCartQty('${item.id}',1)">+</button>
      </div>
      <div class="cart-item-total">${formatCurrency(item.price * item.qty)}</div>
      <button class="cart-remove" onclick="removeFromCart('${item.id}')">✕</button>
    </div>`).join('');
  updatePosTotal();
}

function updatePosTotal() {
  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const el = document.getElementById('pos-subtotal');
  if (el) el.textContent = formatCurrency(total);
}

function clearCart() { cart = []; renderCart(); renderPosGrid(); }

async function posCheckout() {
  if (!cart.length) { showToast('Cart is empty', 'warn'); return; }

  const rawDatetime = document.getElementById('pos-date').value;
  const saleName    = (document.getElementById('pos-sale-name').value || '').trim();
  const notes       = document.getElementById('pos-notes').value.trim();

  // Parse datetime -> separate date string + time string
  let dateStr = new Date().toISOString().split('T')[0];
  let timeStr = new Date().toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' });
  if (rawDatetime) {
    dateStr = rawDatetime.split('T')[0];
    const timePart = rawDatetime.split('T')[1] || '';
    if (timePart) {
      const [h, m] = timePart.split(':');
      const hrs = parseInt(h); const mins = m || '00';
      const ampm = hrs >= 12 ? 'PM' : 'AM';
      timeStr = `${hrs % 12 || 12}:${mins} ${ampm}`;
    }
  }

  const displayDatetime = `${formatDate(dateStr)} · ${timeStr}`;

  // Optimistic: save locally
  const tempSales = [];
  for (const item of cart) {
    const saleObj = {
      productId: item.id, productName: item.name, catName: item.catName || '',
      color: '—', qty: item.qty, price: item.price,
      total: item.price * item.qty,
      date: dateStr,
      datetime: rawDatetime || new Date().toISOString(),
      sale_name: saleName || null,
      notes
    };
    sales.unshift({ id: 'tmp-' + Date.now() + Math.random(), ...saleObj });
    tempSales.push(saleObj);
    const idx = products.findIndex(p => p.id === item.id);
    if (idx >= 0) products[idx] = { ...products[idx], stock: products[idx].stock - item.qty };
  }

  const grandTotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const itemCount  = cart.reduce((s, i) => s + i.qty, 0);
  const receiptLines = cart.map(i => `${i.name} ×${i.qty}  →  ${formatCurrency(i.price * i.qty)}`).join('\n');

  // Clear cart and update UI
  cart = [];
  document.getElementById('pos-sale-name').value = '';
  document.getElementById('pos-notes').value = '';
  renderAll(); updateStockAlerts();

  // ── RECEIPT POPUP ──
  showReceiptPopup({
    saleName: saleName || 'Sale',
    datetime: displayDatetime,
    lines: tempSales,
    total: grandTotal,
    itemCount,
    notes
  });

  // Sync to cloud
  try {
    for (const saleObj of tempSales) { await api('/api/sale/add/', saleObj); }
    await fetchData();
    showToast(`✓ ${tempSales.length} item(s) saved to log`);
  } catch(e) { showToast('Cloud sync failed', 'error'); }
}

function showReceiptPopup(data) {
  let overlay = document.getElementById('receipt-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'receipt-overlay';
    overlay.className = 'modal-overlay';
    overlay.style.zIndex = '9998';
    overlay.onclick = e => { if (e.target === overlay) overlay.classList.remove('open'); };
    document.body.appendChild(overlay);
  }

  const rows = data.lines.map(s => {
    const p           = products.find(x => x.id === s.productId);
    const profitUnit  = p && p.cost_price > 0 ? (p.price - p.cost_price) : null;
    const profitTotal = profitUnit !== null ? profitUnit * s.qty : null;
    return `<div class="receipt-row">
      <div>
        <div>${s.productName} ×${s.qty}</div>
        <div style="font-size:11px;color:var(--text-light)">${formatCurrency(s.price)} / unit${profitUnit !== null ? ` · profit ${formatCurrency(profitUnit)}/unit` : ''}</div>
      </div>
      <div style="text-align:right">
        <div style="font-weight:700">${formatCurrency(s.total)}</div>
        ${profitTotal !== null ? `<div style="font-size:11px;color:var(--accent-green)">↑ ${formatCurrency(profitTotal)}</div>` : ''}
      </div>
    </div>`;
  }).join('');

  const totalProfit = data.lines.reduce((sum, s) => {
    const p          = products.find(x => x.id === s.productId);
    const profitUnit = p && p.cost_price > 0 ? (p.price - p.cost_price) : 0;
    return sum + profitUnit * s.qty;
  }, 0);
  const hasProfit = data.lines.some(s => { const p = products.find(x=>x.id===s.productId); return p && p.cost_price > 0; });

  overlay.innerHTML = `<div class="modal" style="max-width:380px">
    <div class="receipt-header">
      <div style="font-size:28px;margin-bottom:6px">✅</div>
      <div style="font-size:16px;font-weight:700">${data.saleName}</div>
      <div style="font-size:12px;color:var(--text-light);margin-top:4px">${data.datetime}</div>
    </div>
    <div class="receipt-items">${rows}</div>
    <div class="receipt-total-row">
      <span>Total (${data.itemCount} item(s))</span>
      <span style="color:var(--accent-green);font-weight:800;font-size:16px">${formatCurrency(data.total)}</span>
    </div>
    ${hasProfit ? `<div class="receipt-profit-row">
      <span>📈 Net Profit</span>
      <span style="color:${totalProfit>=0?'var(--accent-green)':'var(--accent-red)'};font-weight:700">${formatCurrency(totalProfit)}</span>
    </div>` : ''}
    ${data.notes ? `<div style="font-size:12px;color:var(--text-light);margin-top:8px;padding:8px;background:var(--bg);border-radius:8px">${data.notes}</div>` : ''}
    <div style="font-size:11px;color:var(--text-light);text-align:center;margin-top:12px">✓ Saved to activity log</div>
    <div class="modal-footer" style="margin-top:16px">
      <button class="btn btn-primary" style="flex:1" onclick="document.getElementById('receipt-overlay').classList.remove('open')">Done</button>
    </div>
  </div>`;

  overlay.classList.add('open');
}

// ── CATEGORY ACTIONS ──────────────────────────────────────────────
async function addCategory() {
  const name = document.getElementById('c-name').value.trim();
  const icon = document.getElementById('c-icon').value.trim() || '📦';
  if (!name) { showToast('Category name required', 'warn'); return; }
  closeModal('add-category');
  categories.push({ id: 'tmp-' + Date.now(), name, icon });
  renderCategories(); showToast('Category added ✓');
  try { await api('/api/category/add/', { name, icon }); await fetchData(); }
  catch(e) { showToast('Sync failed', 'error'); }
}

async function deleteCategory(id, name) {
  if (!confirm(`Delete category "${name}"?`)) return;
  categories = categories.filter(c => c.id !== id);
  renderCategories(); showToast('Category removed');
  try { await api('/api/category/delete/', { id, name }); await fetchData(); }
  catch(e) { showToast('Delete sync failed', 'error'); }
}

// ── RENDER DASHBOARD ──────────────────────────────────────────────
function renderDashboard() {
  const totalRevenue = sales.reduce((s, x) => s + (parseFloat(x.total) || 0), 0);
  const totalUnits   = products.reduce((s, x) => s + (parseInt(x.stock) || 0), 0);
  setText('stat-revenue',  formatCurrency(totalRevenue));
  setText('stat-sales',    sales.length);
  setText('stat-products', totalUnits);
  renderWeeklyChart(); renderStockProgress(); renderRecentSalesTable(); renderActivityFeed();
}

function setText(id, val) { const e = document.getElementById(id); if (e) e.textContent = val; }

function renderWeeklyChart() {
  const dayTotals = Array(7).fill(0);
  const now = new Date(); const weekAgo = new Date(now); weekAgo.setDate(now.getDate() - 6);
  sales.forEach(s => {
    const d = new Date(s.date + 'T00:00:00');
    if (d >= weekAgo) dayTotals[(d.getDay() + 6) % 7] += parseFloat(s.total) || 0;
  });
  const max = Math.max(...dayTotals, 1);
  const chart = document.getElementById('weekly-chart');
  const labels = document.getElementById('weekly-labels');
  if (!chart || !labels) return;
  chart.innerHTML = ''; labels.innerHTML = '';
  calDayNames.forEach((day, i) => {
    const pct = Math.max((dayTotals[i] / max) * 70, dayTotals[i] > 0 ? 6 : 2);
    const col = document.createElement('div'); col.className = 'bar-col';
    col.innerHTML = `<div class="bar" style="height:${pct}px" title="${formatCurrency(dayTotals[i])}"></div>`;
    chart.appendChild(col);
    const lbl = document.createElement('div'); lbl.className = 'bar-label'; lbl.textContent = day;
    labels.appendChild(lbl);
  });
}

function renderStockProgress() {
  const el = document.getElementById('stock-progress');
  if (!el) return;
  if (!products.length) { el.innerHTML = '<div class="empty-state">No products yet.</div>'; return; }
  const top = [...products].sort((a,b) => b.stock - a.stock).slice(0, 5);
  const max = Math.max(...top.map(p => p.stock), 1);
  el.innerHTML = top.map(p => {
    const pct   = Math.round((p.stock / max) * 100);
    const color = p.stock === 0 ? '#f96060' : p.stock <= (p.threshold || 5) ? '#f9c642' : '#3ecf8e';
    return `<div class="progress-row">
      <div class="progress-info"><span class="progress-label">${p.name}</span><span class="progress-val">${p.stock} units</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${color}"></div></div>
    </div>`;
  }).join('');
}

function renderRecentSalesTable() {
  const tbody = document.getElementById('sales-table-body');
  if (!tbody) return;
  if (!sales.length) { tbody.innerHTML = '<tr><td colspan="8"><div class="empty-state">No transactions yet.</div></td></tr>'; return; }
  tbody.innerHTML = sales.slice(0, 8).map(s => {
    const p          = products.find(x => x.id === s.productId);
    const profitUnit = p && p.cost_price > 0 ? (p.price - p.cost_price) : null;
    const profitTotal = profitUnit !== null ? profitUnit * (parseInt(s.qty)||0) : null;
    const profitCell  = profitTotal !== null
      ? `<span style="color:${profitTotal>=0?'var(--accent-green)':'var(--accent-red)'};font-size:11px;font-weight:600">${formatCurrency(profitTotal)}</span>`
      : '<span style="color:var(--text-light);font-size:11px">—</span>';
    return `<tr>
      <td class="td-bold">${s.sale_name ? `<span style="font-size:10px;color:var(--accent-blue);display:block">${s.sale_name}</span>` : ''}${s.productName || '—'}</td>
      <td class="td-light">${s.catName || '—'}</td>
      <td>${s.qty}</td>
      <td>${formatCurrency(s.price)}</td>
      <td class="td-light">${formatDate(s.date)}${s.datetime ? `<br><span style="font-size:10px">${formatTime(s.datetime)}</span>` : ''}</td>
      <td class="td-bold" style="color:var(--accent-green)">${formatCurrency(s.total)}</td>
      <td style="min-width:90px">${profitCell}</td>
      <td><button class="delete-sale-btn" onclick="deleteSale('${s.id}')" title="Delete sale">✕</button></td>
    </tr>`;
  }).join('');
}

// ── RENDER SALES FULL (no separate page, just used for export) ─────
function renderSalesFullTable() {
  // Used by PDF export only — no separate sales page in this version
}

// ── RENDER PRODUCTS ───────────────────────────────────────────────
let productSearch = '';
let productFilter = 'all';

function filterProductTab(el, filter) {
  document.querySelectorAll('.tabs .tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active'); productFilter = filter; renderProducts();
}

function filterProducts(val) { productSearch = val.toLowerCase(); renderProducts(); }

function renderProducts() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;
  const filtered = products.filter(p => {
    const s = !productSearch || p.name.toLowerCase().includes(productSearch) || (p.sku||'').toLowerCase().includes(productSearch);
    const f = productFilter === 'all' ? true
      : productFilter === 'in-stock' ? p.stock > (p.threshold||5)
      : productFilter === 'low'      ? (p.stock > 0 && p.stock <= (p.threshold||5))
      : productFilter === 'out'      ? p.stock === 0 : true;
    return s && f;
  });
  if (!filtered.length) { grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">No products found.</div>'; return; }
   grid.innerHTML = filtered.map(p => {
    const pCat      = categories.find(c => c.id === p.catId) || {};
    const catName   = p.catName || pCat.name || '—';
    const catIcon   = p.catIcon || pCat.icon || '📦';
    const status    = p.stock === 0 ? ['out','Empty'] : p.stock <= (p.threshold||5) ? ['low','Low Stock'] : ['ok','In Stock'];
    const dots      = (p.colors||[]).map(c => `<span class="color-dot" style="background:${c}"></span>`).join('');
    const barcodeId = 'bc-' + p.id.replace(/[^a-z0-9]/gi,'');
    const safeData  = encodeURIComponent(JSON.stringify({...p, catName, catIcon})).replace(/'/g, "%27");
    const hasCost   = p.cost_price > 0;
    const profit    = hasCost ? (p.price - p.cost_price) : null;
    const profitTag = profit !== null
      ? `<div class="product-profit ${profit >= 0 ? 'pos' : 'neg'}">
           ${profit >= 0 ? '↑' : '↓'} ${formatCurrency(Math.abs(profit))} / unit
         </div>`
      : '';
    return `<div class="product-card">
      <div class="product-actions">
        <button class="action-btn edit" onclick="event.stopPropagation();openModalEdit('${safeData}')">✎</button>
        <button class="action-btn delete" onclick="event.stopPropagation();deleteProduct('${p.id}','${p.name.replace(/'/g,"\\'")}')">✖</button>
      </div>
      ${p.image ? `<img src="${p.image}" class="product-image has-img" alt="">` : ''}
      <div class="product-tag">${catIcon} ${catName}</div>
      <div class="product-name">${p.name}</div>
      <div class="product-barcode-wrap"><svg id="${barcodeId}"></svg></div>
      <div class="product-footer">
        <span class="stock-pill stock-${status[0]}">${status[1]} · ${p.stock}</span>
        <div style="text-align:right">
          <div style="font-size:12px;font-weight:700;color:var(--text-dark)">${formatCurrency(p.price)}</div>
          ${hasCost ? `<div style="font-size:10px;color:var(--text-light)">Cost: ${formatCurrency(p.cost_price)}</div>` : ''}
        </div>
      </div>
      ${profitTag}
      <div class="product-color-dots" style="margin-top:8px">${dots}</div>
    </div>`;
  }).join('');

  filtered.forEach(p => {
    const bcId = '#bc-' + p.id.replace(/[^a-z0-9]/gi,'');
    try { JsBarcode(bcId, p.sku || p.id.slice(0,8), { format:'CODE128', width:1.2, height:28, displayValue:true, fontSize:9, background:'#ffffff', lineColor:'#666', margin:4 }); }
    catch(e) {}
  });
}

// ── RENDER CATEGORIES ─────────────────────────────────────────────
function renderCategories() {
  const grid = document.getElementById('categories-grid');
  if (!grid) return;
  if (!categories.length) { grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">No categories yet.</div>'; return; }
  grid.innerHTML = categories.map(c => {
    const count = products.filter(p => p.catId === c.id).length;
    return `<div class="category-card">
      <div class="cat-header">
        <span class="cat-icon">${c.icon||'📦'}</span>
        <div style="display:flex;gap:6px;align-items:center">
          <span class="cat-count">${count} items</span>
          <button class="action-btn delete" style="width:22px;height:22px;font-size:11px" onclick="deleteCategory('${c.id}','${c.name.replace(/'/g,"\\'")}')">✖</button>
        </div>
      </div>
      <div class="cat-name">${c.name}</div>
      <div class="cat-bar"><div class="cat-bar-fill" style="width:100%;background:#4a7cfe"></div></div>
    </div>`;
  }).join('');
}

// ── RENDER INVENTORY ──────────────────────────────────────────────
function renderInventory() {
  const tbody = document.getElementById('inventory-table');
  if (!tbody) return;
  if (!products.length) { tbody.innerHTML = '<tr><td colspan="11"><div class="empty-state">No products.</div></td></tr>'; return; }

  tbody.innerHTML = products.map(p => {
    const prodSales  = sales.filter(s => s.productId === p.id);
    const unitsSold  = prodSales.reduce((sum, s) => sum + (parseInt(s.qty) || 0), 0);
    const revenue    = prodSales.reduce((sum, s) => sum + (parseFloat(s.total) || 0), 0);
    const initStock  = (parseInt(p.stock) || 0) + unitsSold;
    const remaining  = parseInt(p.stock) || 0;
    const hasCost    = p.cost_price > 0;
    const profitUnit = hasCost ? (p.price - p.cost_price) : null;
    const profitTotal = hasCost ? profitUnit * unitsSold : null;

    const pCat       = categories.find(c => c.id === p.catId) || {};
    const dCatName   = p.catName || pCat.name || '—';
    const dCatIcon   = p.catIcon || pCat.icon || '📦';
    const s    = remaining === 0 ? ['out','Empty'] : remaining <= (p.threshold||5) ? ['low','Low Stock'] : ['ok','Healthy'];
    const dots = (p.colors||[]).map(c=>`<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c}"></span>`).join('');

    return `<tr>
      <td class="td-bold">${p.name}</td>
      <td class="td-light" style="font-family:monospace">${p.sku||'—'}</td>
      <td>${dCatIcon} ${dCatName}</td>
      <td>${dots||'—'}</td>
      <td>
        <div style="font-weight:700">${formatCurrency(p.price)}</div>
        ${hasCost ? `<div style="font-size:10px;color:var(--text-light)">Cost: ${formatCurrency(p.cost_price)}</div>` : ''}
      </td>
      <td style="color:var(--text-mid);font-weight:600">${initStock}</td>
      <td style="color:var(--accent-blue);font-weight:600">${unitsSold}</td>
      <td style="font-weight:700">${remaining}</td>
      <td style="color:var(--accent-green);font-weight:700">${formatCurrency(revenue)}</td>
      <td style="color:${profitTotal===null?'var(--text-light)':profitTotal>=0?'var(--accent-green)':'var(--accent-red)'};font-weight:700">${profitTotal !== null ? formatCurrency(profitTotal) : '—'}</td>
      <td><span class="stock-pill stock-${s[0]}">${s[1]}</span></td>
    </tr>`;
  }).join('');
}

// ── ACTIVITY FEED ─────────────────────────────────────────────────
function renderActivityFeed() {
  const list = document.getElementById('activity-list');
  if (!list) return;
  const icons = { product_added:'➕', product_updated:'✏️', product_deleted:'🗑️',
    sale_recorded:'💰', sale_deleted:'↩️', category_added:'🏷️', category_deleted:'🗑️' };
  if (!activityLogs.length) { list.innerHTML = '<div style="font-size:12px;color:var(--text-light);text-align:center;padding:12px 0">No activity yet</div>'; return; }
  list.innerHTML = activityLogs.slice(0, 8).map(log => {
    const icon = icons[log.action] || '📋';
    const time = new Date(log.created_at).toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' });
    return `<div class="task-item">
      <div class="task-dot" style="font-size:13px;line-height:1">${icon}</div>
      <div class="task-text">${log.action.replace(/_/g,' ')}: <strong>${log.detail}</strong></div>
      <div class="task-date">${time}</div>
    </div>`;
  }).join('');
}

// ── CALENDAR ──────────────────────────────────────────────────────
function renderCalendar() {
  const year = calDate.getFullYear(); const month = calDate.getMonth();
  setText('cal-month-label', calMonths[month] + ' ' + year);
  const grid = document.getElementById('calendar-grid');
  if (!grid) return;
  grid.innerHTML = calDayNames.map(d => `<div class="cal-day-name">${d}</div>`).join('');
  const firstDow    = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today       = new Date();
  for (let i = 0; i < firstDow; i++) { const el = document.createElement('div'); el.className = 'cal-day other-month'; grid.appendChild(el); }
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const el = document.createElement('div'); el.className = 'cal-day'; el.textContent = d;
    if (today.getFullYear()===year && today.getMonth()===month && today.getDate()===d) el.classList.add('today');
    if (selectedDateStr === dateStr) el.classList.add('selected');
    const daySales = sales.filter(s => s.date === dateStr);
    if (daySales.length) { el.classList.add('has-event'); el.title = `${daySales.length} sale(s) — ${formatCurrency(daySales.reduce((a,s)=>a+(parseFloat(s.total)||0),0))}`; }
    el.onclick = () => selectDay(dateStr);
    grid.appendChild(el);
  }
}

function selectDay(dateStr) {
  selectedDateStr = dateStr; renderCalendar(); showDayPanel(dateStr);
}

function showDayPanel(dateStr) {
  const daySales = sales.filter(s => s.date === dateStr);
  const dayLogs  = activityLogs.filter(l => l.created_at && l.created_at.startsWith(dateStr));
  const total    = daySales.reduce((a, s) => a + (parseFloat(s.total)||0), 0);
  const panel    = document.getElementById('day-panel');
  if (!panel) return;
  panel.style.display = 'block';
  panel.innerHTML = `
    <div class="day-panel-title">📅 ${formatDate(dateStr)}</div>
    ${daySales.length ? `<div class="day-stat">💰 ${daySales.length} sale(s) · <strong>${formatCurrency(total)}</strong></div>
    ${daySales.map(s=>`<div class="day-sale-item">${s.productName} ×${s.qty} → ${formatCurrency(s.total)}</div>`).join('')}` : ''}
    ${dayLogs.length ? `<div class="day-stat" style="margin-top:8px">📜 ${dayLogs.length} activity event(s)</div>` : ''}
    ${!daySales.length && !dayLogs.length ? '<div style="font-size:12px;color:var(--text-light)">No activity on this day.</div>' : ''}`;
}

function changeMonth(dir) {
  calDate.setMonth(calDate.getMonth() + dir); selectedDateStr = null;
  const panel = document.getElementById('day-panel');
  if (panel) panel.style.display = 'none';
  renderCalendar();
}

// ── SCANNER ───────────────────────────────────────────────────────
async function toggleScanner() {
  if (scannerInstance) { stopScanner(); return; }
  const wrap = document.getElementById('scanner-cam-wrap');
  wrap.style.display = 'block';
  try {
    scannerInstance = new Html5Qrcode('reader');
    await scannerInstance.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 120 } },
      async decoded => { await handleScanResult(decoded); },
      () => {}
    );
  } catch(e) { showToast('Camera unavailable', 'error'); wrap.style.display = 'none'; }
}

async function stopScanner() {
  if (scannerInstance) { try { await scannerInstance.stop(); } catch(e) {} scannerInstance = null; }
  const wrap = document.getElementById('scanner-cam-wrap');
  if (wrap) wrap.style.display = 'none';
}

async function handleScanResult(sku) {
  if (navigator.vibrate) navigator.vibrate(100);
  if (handleScanResult._last === sku && (Date.now() - handleScanResult._time) < 2000) return;
  handleScanResult._last = sku; handleScanResult._time = Date.now();
  showToast('Scanned: ' + sku);
  await displayScanResult(sku);
}

async function lookupManual() {
  const sku = document.getElementById('manual-sku').value.trim();
  if (!sku) { showToast('Enter a SKU or name', 'warn'); return; }
  await displayScanResult(sku);
}

async function displayScanResult(sku) {
  const panel = document.getElementById('scan-result-panel');
  panel.innerHTML = '<div class="scan-loading">🔍 Looking up product...</div>';
  try {
    const data = await api('/api/barcode/?sku=' + encodeURIComponent(sku));
    if (data.found && data.product) {
      const p = data.product; lastScannedProduct = p;
      const statusColor = p.stock === 0 ? '#f96060' : p.stock <= (p.threshold||5) ? '#f9a642' : '#3ecf8e';
      const statusText  = p.stock === 0 ? 'Out of Stock' : p.stock <= (p.threshold||5) ? 'Low Stock' : 'In Stock';
      const safeData    = encodeURIComponent(JSON.stringify(p)).replace(/'/g, "%27");
      panel.innerHTML = `<div class="scan-card">
        ${p.image ? `<img src="${p.image}" class="scan-card-img">` : `<div class="scan-card-img-placeholder">${p.catIcon||'📦'}</div>`}
        <div class="scan-card-name">${p.name}</div>
        <div class="scan-card-sku">SKU: ${p.sku || '—'}</div>
        <div class="scan-card-category">${p.catIcon||'📦'} ${p.catName||'—'}</div>
        <div class="scan-card-price">${formatCurrency(p.price)}</div>
        <div class="scan-card-stock" style="color:${statusColor}">${statusText} · ${p.stock} units</div>
        ${p.notes ? `<div class="scan-card-notes">${p.notes}</div>` : ''}
        <div class="scan-card-actions">
          <button class="btn btn-primary" onclick="addToCartFromScan('${p.id}')">⚡ Add to POS</button>
          <button class="btn btn-secondary" onclick="openModalEdit('${safeData}')">✎ Edit</button>
        </div>
      </div>`;
      scanHistory.unshift({ sku, name: p.name, price: p.price, stock: p.stock, time: new Date() });
      if (scanHistory.length > 10) scanHistory.pop();
      renderScanHistory();
    } else {
      panel.innerHTML = `<div class="scan-not-found">
        <div style="font-size:36px;margin-bottom:10px">❓</div>
        <div style="font-size:14px;font-weight:600;margin-bottom:6px">Product Not Found</div>
        <div style="font-size:12px;color:var(--text-light);margin-bottom:16px">No match for "${sku}"</div>
        <button class="btn btn-primary" onclick="openModal('add-product')">+ Add New Product</button>
      </div>`;
    }
  } catch(e) { panel.innerHTML = '<div class="scan-not-found">⚠️ Connection error</div>'; }
}

function addToCartFromScan(pid) {
  addToCart(pid); showPage('pos'); showToast('Added to cart — switch to POS');
}

function renderScanHistory() {
  const el = document.getElementById('scan-history');
  if (!el) return;
  if (!scanHistory.length) { el.innerHTML = '<div class="empty-state">No scans yet.</div>'; return; }
  el.innerHTML = scanHistory.map(s => `
    <div class="scan-history-item" onclick="displayScanResult('${s.sku}')">
      <div class="scan-history-icon">📦</div>
      <div class="scan-history-info">
        <div class="scan-history-name">${s.name}</div>
        <div class="scan-history-meta">${s.sku} · ${formatCurrency(s.price)} · ${s.stock} units</div>
      </div>
      <div class="scan-history-time">${s.time.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})}</div>
    </div>`).join('');
}

function clearScanHistory() {
  scanHistory = []; renderScanHistory();
  const panel = document.getElementById('scan-result-panel');
  panel.innerHTML = '<div class="scan-placeholder"><div style="font-size:48px;margin-bottom:12px">📷</div><div style="font-size:14px;font-weight:600;color:var(--text-dark);margin-bottom:6px">Ready to Scan</div><div style="font-size:12px;color:var(--text-light)">Start camera or enter SKU</div></div>';
}

// ── PDF REPORTS ───────────────────────────────────────────────────
function generatePDF(type) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const now = new Date().toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' });

  // Header
  doc.setFillColor(26, 29, 35);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18); doc.setFont('helvetica','bold');
  doc.text('CONTROL', 14, 12);
  doc.setFontSize(10); doc.setFont('helvetica','normal');
  doc.text('Inventory Management System', 14, 20);
  doc.text(now, 196, 12, { align: 'right' });
  doc.setTextColor(0, 0, 0);

  if (type === 'sales') {
    doc.setFontSize(14); doc.setFont('helvetica','bold');
    doc.text('Sales Report', 14, 38);

    // Summary
    const totalRev  = sales.reduce((s, x) => s + (parseFloat(x.total)||0), 0);
    doc.setFontSize(10); doc.setFont('helvetica','normal');
    doc.text(`Total Sales: ${sales.length}   |   Total Revenue: ${totalRev.toLocaleString()} IQD`, 14, 46);

    // Table
    doc.autoTable({
      startY: 52,
      head: [['Product', 'Category', 'Qty', 'Price (IQD)', 'Date', 'Total (IQD)']],
      body: sales.map(s => [
        s.productName || '—', s.catName || '—', s.qty,
        Number(s.price).toLocaleString(), s.date || '—', Number(s.total).toLocaleString()
      ]),
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [74, 124, 254], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 249, 252] },
    });
  } else {
    doc.setFontSize(14); doc.setFont('helvetica','bold');
    doc.text('Inventory Report', 14, 38);

    const totalUnits = products.reduce((s, x) => s + (parseInt(x.stock)||0), 0);
    const lowCount   = products.filter(p => p.stock > 0 && p.stock <= (p.threshold||5)).length;
    const outCount   = products.filter(p => p.stock === 0).length;
    doc.setFontSize(10); doc.setFont('helvetica','normal');
    doc.text(`Total Products: ${products.length}   |   Total Units: ${totalUnits}   |   Low Stock: ${lowCount}   |   Out: ${outCount}`, 14, 46);

    doc.autoTable({
      startY: 52,
      head: [['Product', 'SKU', 'Category', 'Price (IQD)', 'Stock', 'Alert At', 'Status']],
      body: products.map(p => {
        const status = p.stock === 0 ? 'EMPTY' : p.stock <= (p.threshold||5) ? 'LOW STOCK' : 'Healthy';
        return [ p.name, p.sku || '—', p.catName || '—', Number(p.price).toLocaleString(), p.stock, p.threshold || 5, status ];
      }),
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [26, 29, 35], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 249, 252] },
      didParseCell(data) {
        if (data.column.index === 6 && data.section === 'body') {
          const v = data.cell.raw;
          if (v === 'EMPTY')     data.cell.styles.textColor = [249, 96, 96];
          if (v === 'LOW STOCK') data.cell.styles.textColor = [249, 166, 66];
        }
      }
    });
  }

  doc.setFontSize(8); doc.setTextColor(150);
  doc.text('Generated by Control Inventory Management System', 14, doc.internal.pageSize.height - 8);
  doc.save(`control-${type}-report-${new Date().toISOString().split('T')[0]}.pdf`);
  showToast('PDF downloaded ✓');
}

// ── UTILS ─────────────────────────────────────────────────────────
function formatCurrency(n) { return Number(n || 0).toLocaleString('en-US') + ' د.ع'; }
function formatDate(str) {
  if (!str) return '—';
  return new Date(str + 'T00:00:00').toLocaleDateString('en-US', { day:'2-digit', month:'short', year:'numeric' });
}
function formatTime(str) {
  if (!str) return '';
  return new Date(str).toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' });
}
