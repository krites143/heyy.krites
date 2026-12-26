/* Kotwari International Ltd. — Zero-Backend Static Admin CMS */
(function () {
  'use strict';

  const STORAGE_PASS_KEY = 'kotwari_admin_pass_hash';
  const STORAGE_LOCK_KEY = 'kotwari_admin_lockout';
  const STORAGE_PREVIEW_KEY = 'kotwari_admin_preview_catalog';
  const STORAGE_PREVIEW_IMGS_KEY = 'kotwari_admin_preview_images';
  const STORAGE_ORDERS_KEY = 'kotwari_orders';
  const STORAGE_GH_KEY = 'kotwari_admin_gh_config';
  const MAX_ATTEMPTS = 5;
  const LOCKOUT_MS = 60000;
  const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

  const CORE_PAGES = [
    { file: 'index.html', label: 'Home Page (Main Portal)' },
    { file: 'fmcg.html', label: 'Kotwari FMCG Hub' },
    { file: 'dairy.html', label: 'Kotwari Dairy' },
    { file: 'water.html', label: 'KooA Mineral Water' },
    { file: 'eggs.html', label: 'Kotwari Eggs' },
    { file: 'retail.html', label: 'Kotwari One Retail' },
    { file: 'exports.html', label: 'Kotwari Global Exports' },
    { file: 'about.html', label: 'About & Leadership' },
    { file: 'farmers.html', label: 'Farmers Network' },
    { file: 'fpo.html', label: 'FPO Alliance' },
    { file: 'sustainability.html', label: 'Sustainability & ESG' },
    { file: 'investors.html', label: 'Investor Relations' },
    { file: 'partners.html', label: 'Partner With Kotwari' },
    { file: 'news.html', label: 'News & Insights' },
    { file: 'careers.html', label: 'Careers' },
    { file: 'contact.html', label: 'Contact & Trade Desk' },
    { file: 'privacy.html', label: 'Privacy Policy' },
    { file: 'terms.html', label: 'Terms & Conditions' },
    { file: 'cookie-policy.html', label: 'Cookie Policy' }
  ];

  const CATEGORIES = [
    ['spices', 'Spices'],
    ['staples', 'Staples & Grains'],
    ['dairy', 'Dairy & Ghee'],
    ['water', 'Water & Beverages'],
    ['snacks', 'Snacks & Dry Fruits'],
    ['pickles', 'Pickles & Chutneys'],
    ['oils', 'Cooking Oils'],
    ['eggs', 'Eggs & Poultry'],
    ['beverages', 'Beverages & Juices']
  ];

  const state = {
    products: [],
    orders: [],
    ordersLimit: 50,
    savingProduct: false,
    editingGallery: [],
    pendingFiles: {},   // path -> { content: string, encoding: 'utf-8'|'base64', summary: string }
    previewImages: {},  // path -> dataURL for local UI rendering
    activeTab: 'products',
    activePageFile: 'index.html',
    activePageHtml: '',
    editingId: null,
    gh: { owner: 'krites143', repo: 'heyy.krites', branch: 'main', token: '' }
  };

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  async function sha256(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function showToast(msg) {
    const el = $('#adm-toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.hidden = true; }, 3400);
  }

  let idleTimer = null;
  function resetIdleTimer() {
    if (sessionStorage.getItem('kotwari_admin_unlocked') !== '1') return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      sessionStorage.removeItem('kotwari_admin_unlocked');
      location.reload();
    }, IDLE_TIMEOUT_MS);
  }

  function getLockState() {
    try { return JSON.parse(localStorage.getItem(STORAGE_LOCK_KEY) || '{"fails":0,"until":0}'); }
    catch (e) { return { fails: 0, until: 0 }; }
  }

  async function initAuth() {
    const storedHash = localStorage.getItem(STORAGE_PASS_KEY);
    const isSetup = !storedHash;
    const authTitle = $('#adm-auth-title');
    const authDesc = $('#adm-auth-desc');
    const authBtn = $('#adm-auth-submit');
    const confirmWrap = $('#adm-pass-confirm-wrap');

    if (isSetup) {
      if (authTitle) authTitle.textContent = 'Create Private Admin Passcode';
      if (authDesc) authDesc.textContent = 'First-time setup: choose a strong private passcode (min 8 characters) to lock this Admin Portal on your browser. For full server-level protection on Hostinger/GoDaddy, also enable .htpasswd in .htaccess.';
      if (authBtn) authBtn.textContent = 'Set Passcode & Enter Admin';
      if (confirmWrap) confirmWrap.hidden = false;
      $('#adm-passcode').setAttribute('minlength', '8');
      $('#adm-passcode').placeholder = 'Create private passcode (min 8 chars)';
    }

    if (sessionStorage.getItem('kotwari_admin_unlocked') === '1' && storedHash) {
      unlockApp();
    }

    $('#adm-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('#adm-auth-error');
      const lock = getLockState();
      if (lock.until && Date.now() < lock.until) {
        const secs = Math.ceil((lock.until - Date.now()) / 1000);
        errEl.textContent = `Too many failed attempts. Locked for ${secs}s.`;
        errEl.hidden = false;
        return;
      }

      const val = $('#adm-passcode').value.trim();
      const currentHash = localStorage.getItem(STORAGE_PASS_KEY);

      if (!currentHash) {
        if (val.length < 8) {
          errEl.textContent = 'Passcode must be at least 8 characters.';
          errEl.hidden = false;
          return;
        }
        const confirmVal = ($('#adm-passcode-confirm')?.value || '').trim();
        if (val !== confirmVal) {
          errEl.textContent = 'Passcodes do not match.';
          errEl.hidden = false;
          return;
        }
        localStorage.setItem(STORAGE_PASS_KEY, await sha256(val));
        localStorage.removeItem(STORAGE_LOCK_KEY);
        sessionStorage.setItem('kotwari_admin_unlocked', '1');
        errEl.hidden = true;
        unlockApp();
        return;
      }

      const h = await sha256(val);
      if (h === currentHash) {
        localStorage.removeItem(STORAGE_LOCK_KEY);
        sessionStorage.setItem('kotwari_admin_unlocked', '1');
        errEl.hidden = true;
        unlockApp();
      } else {
        const fails = (lock.fails || 0) + 1;
        const until = fails >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0;
        localStorage.setItem(STORAGE_LOCK_KEY, JSON.stringify({ fails: until ? 0 : fails, until }));
        errEl.textContent = until
          ? `Too many failed attempts. Locked for ${LOCKOUT_MS / 1000} seconds.`
          : `Invalid passcode (${MAX_ATTEMPTS - fails} attempts remaining).`;
        errEl.hidden = false;
      }
    });

    ['click', 'keydown', 'mousemove'].forEach((ev) => document.addEventListener(ev, resetIdleTimer, { passive: true }));
  }

  async function unlockApp() {
    $('#adm-auth-screen').hidden = true;
    $('#adm-app').hidden = false;
    loadGhConfig();
    loadOrders();
    await Promise.all([loadCatalog(), selectPage('index.html')]);
    renderStats();
    renderProducts();
    renderOrders();
    renderPageList();
    renderPendingQueue();
  }

  function loadGhConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_GH_KEY) || '{}');
      if (saved.owner) state.gh.owner = saved.owner;
      if (saved.repo) state.gh.repo = saved.repo;
      if (saved.branch) state.gh.branch = saved.branch;
      if (saved.token) state.gh.token = saved.token;
    } catch (e) {}
    if ($('#gh-owner')) $('#gh-owner').value = state.gh.owner;
    if ($('#gh-repo')) $('#gh-repo').value = state.gh.repo;
    if ($('#gh-branch')) $('#gh-branch').value = state.gh.branch;
    if ($('#gh-token')) $('#gh-token').value = state.gh.token;
  }

  async function loadCatalog() {
    try {
      const draft = localStorage.getItem(STORAGE_PREVIEW_KEY);
      if (draft) {
        const parsed = JSON.parse(draft);
        if (Array.isArray(parsed) && parsed.length) {
          state.products = parsed;
          return;
        }
      }
    } catch (e) {}
    const res = await fetch('catalog-data/products.json', { cache: 'no-store' });
    state.products = res.ok ? await res.json() : [];
  }

  function savePreviewCatalog() {
    localStorage.setItem(STORAGE_PREVIEW_KEY, JSON.stringify(state.products));
    state.pendingFiles['catalog-data/products.json'] = {
      content: JSON.stringify(state.products, null, 2),
      encoding: 'utf-8',
      summary: `Update product catalog (${state.products.length} products)`
    };
    renderStats();
    renderPendingQueue();
  }

  function renderStats() {
    const total = state.products.length;
    const pub = state.products.filter((p) => p.published !== false).length;
    const hidden = total - pub;
    const pending = Object.keys(state.pendingFiles).length;
    $('#stat-total').textContent = total;
    $('#stat-published').textContent = pub;
    $('#stat-hidden').textContent = hidden;
    $('#stat-pending').textContent = pending;
    $('#pending-badge').textContent = pending;
    if ($('#orders-badge')) $('#orders-badge').textContent = state.orders.length;
  }

  function loadOrders() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_ORDERS_KEY) || '[]');
      state.orders = Array.isArray(saved) ? saved : [];
    } catch (e) {
      state.orders = [];
    }
  }

  function renderOrders() {
    const kpiBox = $('#adm-order-kpis');
    if (kpiBox) {
      const totalOrd = state.orders.length;
      const pendingOrd = state.orders.filter((o) => o.status === 'Pending').length;
      const b2bOrd = state.orders.filter((o) => o.buyerType === 'B2B').length;
      const rev = state.orders.filter((o) => o.status !== 'Cancelled').reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
      kpiBox.innerHTML = `
        <div class="adm-stat-card"><div class="adm-stat-label">Total Orders</div><div class="adm-stat-val">${totalOrd}</div></div>
        <div class="adm-stat-card"><div class="adm-stat-label">Pending Action</div><div class="adm-stat-val" style="color:#9a6700">${pendingOrd}</div></div>
        <div class="adm-stat-card"><div class="adm-stat-label">B2B Wholesale</div><div class="adm-stat-val">${b2bOrd}</div></div>
        <div class="adm-stat-card"><div class="adm-stat-label">Order Value</div><div class="adm-stat-val">₹${rev.toLocaleString('en-IN')}</div></div>`;
    }

    const box = $('#adm-orders-list');
    if (!box) return;
    const q = ($('#adm-order-search')?.value || '').trim().toLowerCase();
    const typeF = $('#adm-order-type-filter')?.value || 'all';
    const statusF = $('#adm-order-status-filter')?.value || 'all';
    const list = state.orders.filter((o) => {
      if (typeF !== 'all' && o.buyerType !== typeF) return false;
      if (statusF !== 'all' && o.status !== statusF) return false;
      if (!q) return true;
      return (o.orderCode || '').toLowerCase().includes(q) ||
             (o.customerName || '').toLowerCase().includes(q) ||
             (o.phone || '').toLowerCase().includes(q) ||
             (o.companyName || '').toLowerCase().includes(q) ||
             (o.city || '').toLowerCase().includes(q) ||
             (o.items || []).some((i) => (i.name || '').toLowerCase().includes(q));
    });

    if (!list.length) {
      box.innerHTML = '<div class="adm-panel"><p style="color:var(--adm-muted);margin:0">No orders match your filter. Orders placed from <strong>shop.html</strong> appear here.</p></div>';
      return;
    }

    const visibleOrders = list.slice(0, state.ordersLimit);
    box.innerHTML = `
      <div class="adm-table-wrap">
        <table class="adm-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Date</th>
              <th>Customer / Company</th>
              <th>Type</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${visibleOrders.map((o) => {
              const itemCount = (o.items || []).reduce((s, i) => s + (Number(i.qty) || 1), 0);
              const dateStr = (o.createdAt || '').slice(0, 16).replace('T', ' ');
              return `
                <tr>
                  <td><strong style="color:var(--adm-navy)">${esc(o.orderCode)}</strong></td>
                  <td style="white-space:nowrap;color:var(--adm-muted)">${esc(dateStr)}</td>
                  <td>
                    <strong>${esc(o.customerName)}</strong>
                    ${o.companyName ? `<div style="font-size:.78rem;color:#7a5818">${esc(o.companyName)}</div>` : ''}
                    <div style="font-size:.78rem;color:var(--adm-muted)">${esc(o.phone)} · ${esc(o.city)}</div>
                  </td>
                  <td><span class="adm-badge">${esc(o.buyerType)}</span></td>
                  <td>${itemCount} unit(s)</td>
                  <td><strong>${o.totalAmount > 0 ? '₹' + Number(o.totalAmount).toLocaleString('en-IN') : 'Quote'}</strong></td>
                  <td><span class="adm-status-pill adm-status-${esc(o.status)}">${esc(o.status)}</span></td>
                  <td><button type="button" class="adm-btn adm-btn-sm" data-view-order="${esc(o.orderCode)}">Manage</button></td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${list.length > state.ordersLimit ? `<div style="text-align:center;margin-top:14px"><button type="button" id="adm-load-more-orders" class="adm-btn adm-btn-outline adm-btn-sm">Load More Orders (${list.length - state.ordersLimit} remaining)</button></div>` : ''}`;
    $('#adm-load-more-orders')?.addEventListener('click', () => { state.ordersLimit += 50; renderOrders(); });
  }

  function openOrderInspector(code) {
    const o = state.orders.find((x) => x.orderCode === code);
    if (!o) return;
    $('#adm-order-modal-title').textContent = `Order ${o.orderCode}`;
    const itemsRows = (o.items || []).map((i) => `
      <tr>
        <td>${esc(i.name)}</td>
        <td>${i.qty}</td>
        <td>${i.unitPrice > 0 ? '₹' + Number(i.unitPrice).toLocaleString('en-IN') : 'Quote'}</td>
        <td><strong>${i.unitPrice > 0 ? '₹' + (i.unitPrice * i.qty).toLocaleString('en-IN') : 'Quote'}</strong></td>
      </tr>`).join('');

    const waUpdate = encodeURIComponent(`Hello ${o.customerName}, update on your Kotwari International order ${o.orderCode}: Status is now "${o.status}".${o.trackingRef ? ' Tracking Ref: ' + o.trackingRef : ''}`);
    const phoneDigits = String(o.phone || '').replace(/\D/g, '');
    const waHref = `https://wa.me/${phoneDigits.length === 10 ? '91' + phoneDigits : phoneDigits}?text=${waUpdate}`;

    $('#adm-order-modal-body').innerHTML = `
      <div class="adm-grid-2" style="margin-bottom:16px">
        <div style="background:#faf8f2;padding:14px;border-radius:10px;border:1px solid var(--adm-line)">
          <div class="adm-stat-label">Customer Details (${esc(o.buyerType)})</div>
          <p style="margin:6px 0 0;font-size:.9rem;line-height:1.55">
            <strong>${esc(o.customerName)}</strong><br>
            ${o.companyName ? `Company: <strong>${esc(o.companyName)}</strong><br>` : ''}
            ${o.gstNumber ? `GST: ${esc(o.gstNumber)}<br>` : ''}
            Phone: <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a><br>
            ${o.email ? `Email: ${esc(o.email)}<br>` : ''}
          </p>
        </div>
        <div style="background:#faf8f2;padding:14px;border-radius:10px;border:1px solid var(--adm-line)">
          <div class="adm-stat-label">Shipping &amp; Payment</div>
          <p style="margin:6px 0 0;font-size:.9rem;line-height:1.55">
            ${esc(o.address)}<br>
            ${esc(o.city)}, ${esc(o.state)} - ${esc(o.pincode)}<br>
            Payment: <strong>${esc(o.paymentMethod)}</strong><br>
            ${o.notes ? `Customer Note: <em>${esc(o.notes)}</em>` : ''}
          </p>
        </div>
      </div>

      <div class="adm-table-wrap" style="margin-bottom:16px">
        <table class="adm-table">
          <thead><tr><th>Product</th><th>Qty</th><th>Unit Price</th><th>Line Total</th></tr></thead>
          <tbody>${itemsRows}</tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="text-align:right;font-weight:700">Total Amount</td>
              <td><strong>${o.totalAmount > 0 ? '₹' + Number(o.totalAmount).toLocaleString('en-IN') : 'Quote on Confirmation'}</strong></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div id="adm-order-modal-actions" style="background:#f8f5ed;padding:16px;border-radius:10px;border:1px solid var(--adm-line)">
        <div class="adm-grid-2">
          <div class="adm-field">
            <label for="ord-insp-status">Order Status</label>
            <select id="ord-insp-status" class="adm-select">
              ${['Pending', 'Confirmed', 'Dispatched', 'Delivered', 'Cancelled'].map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field">
            <label for="ord-insp-track">Courier / Dispatch Tracking Ref</label>
            <input id="ord-insp-track" class="adm-input" type="text" value="${esc(o.trackingRef || '')}" placeholder="e.g. Delhivery AWB #12345">
          </div>
        </div>
        <div class="adm-field">
          <label for="ord-insp-note">Internal Dispatch Note</label>
          <input id="ord-insp-note" class="adm-input" type="text" value="${esc(o.adminNote || '')}" placeholder="Warehouse / dispatch remarks...">
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" id="ord-insp-save" data-code="${esc(o.orderCode)}" class="adm-btn adm-btn-gold">Save Status &amp; Tracking</button>
          <a class="adm-btn adm-btn-outline" href="${waHref}" target="_blank" rel="noopener noreferrer">Notify Customer on WhatsApp ↗</a>
          <button type="button" id="ord-insp-print" class="adm-btn adm-btn-outline">Print Packing Slip</button>
        </div>
      </div>`;

    $('#adm-order-modal').hidden = false;

    $('#ord-insp-print')?.addEventListener('click', () => window.print());
    $('#ord-insp-save')?.addEventListener('click', () => {
      o.status = $('#ord-insp-status').value;
      o.trackingRef = $('#ord-insp-track').value.trim();
      o.adminNote = $('#ord-insp-note').value.trim();
      localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(state.orders));
      renderOrders();
      showToast(`Order ${o.orderCode} saved (${o.status}).`);
      $('#adm-order-modal').hidden = true;
    });
  }

  function resolveImgSrc(path) {
    return state.previewImages[path] || path || 'kotwari_emblem_new.png';
  }

  function renderProducts() {
    const q = ($('#adm-search').value || '').trim().toLowerCase();
    const cat = $('#adm-cat-filter').value;
    const filtered = state.products.filter((p) => {
      if (cat !== 'all' && p.category !== cat) return false;
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q) ||
             (p.subtitle || '').toLowerCase().includes(q) ||
             (p.category || '').toLowerCase().includes(q);
    });

    const grid = $('#adm-product-grid');
    if (!filtered.length) {
      grid.innerHTML = '<p style="color:var(--adm-muted)">No matching products found.</p>';
      return;
    }

    grid.innerHTML = filtered.map((p) => {
      const isPub = p.published !== false;
      const isNewAdded = !p.restocked && p.addedAt && (Date.now() - Date.parse(p.addedAt) <= 3 * 86400000);
      const statusTag = p.restocked
        ? '<span class="adm-badge" style="background:#c5a15b;color:#092840">Restocked</span>'
        : (isNewAdded ? '<span class="adm-badge adm-badge-ok">New Added (3d)</span>' : '');
      return `
        <article class="adm-product-card ${isPub ? '' : 'is-hidden'}">
          <img class="adm-product-img" src="${esc(resolveImgSrc(p.primaryImage))}" alt="${esc(p.name)}" loading="lazy">
          <div class="adm-product-body">
            <div class="adm-product-meta">
              <span class="adm-badge">${esc(p.category)}</span>
              <span style="display:flex;gap:6px;align-items:center">
                ${statusTag}
                <span class="adm-badge ${isPub ? 'adm-badge-ok' : 'adm-badge-muted'}">${isPub ? 'Published' : 'Hidden'}</span>
              </span>
            </div>
            <h3 class="adm-product-title">${esc(p.name)}</h3>
            <p class="adm-product-sub">${esc(p.subtitle || '')}</p>
            <div class="adm-product-actions">
              <button type="button" class="adm-btn adm-btn-sm" data-act="edit" data-id="${esc(p.id)}">Edit</button>
              <button type="button" class="adm-btn adm-btn-outline adm-btn-sm" data-act="toggle" data-id="${esc(p.id)}">${isPub ? 'Hide' : 'Publish'}</button>
              <a class="adm-btn adm-btn-outline adm-btn-sm" href="${esc(p.filename)}" target="_blank" rel="noopener">View</a>
              <button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-act="delete" data-id="${esc(p.id)}">Delete</button>
            </div>
          </div>
        </article>`;
    }).join('');
  }

  function renderModalGallery() {
    const box = $('#p-gallery-list');
    if (!box) return;
    if (!state.editingGallery.length) {
      box.innerHTML = '<small style="color:var(--adm-muted)">No gallery images added yet.</small>';
      $('#p-img-preview').src = 'kotwari_emblem_new.png';
      return;
    }
    $('#p-img-preview').src = resolveImgSrc(state.editingGallery[0]);
    $('#p-img-path').value = state.editingGallery[0];
    box.innerHTML = state.editingGallery.map((src, idx) => `
      <div style="border:1px solid ${idx === 0 ? 'var(--adm-gold)' : 'var(--adm-line)'};border-radius:8px;padding:6px;background:#fff;width:104px;text-align:center">
        <img src="${esc(resolveImgSrc(src))}" alt="Gallery ${idx + 1}" style="width:90px;height:66px;object-fit:contain;background:#faf8f2;border-radius:4px">
        <div style="margin-top:4px;display:flex;gap:4px;justify-content:center;flex-wrap:wrap">
          ${idx === 0
            ? '<span class="adm-badge">Primary</span>'
            : `<button type="button" class="adm-btn adm-btn-outline adm-btn-sm" style="padding:2px 6px;font-size:.7rem" data-gal-primary="${idx}">Main</button>`}
          <button type="button" class="adm-btn adm-btn-danger adm-btn-sm" style="padding:2px 6px;font-size:.7rem" data-gal-rm="${idx}">✕</button>
        </div>
      </div>`).join('');
  }

  function openProductModal(product) {
    state.editingId = product ? product.id : null;
    const initGallery = product
      ? Array.from(new Set([...(product.primaryImage ? [product.primaryImage] : []), ...(product.galleryImages || [])])).filter(Boolean)
      : [];
    state.editingGallery = initGallery;
    $('#adm-modal-title').textContent = product ? `Edit: ${product.name}` : 'Add New Product';
    $('#p-name').value = product?.name || '';
    $('#p-name-hi').value = product?.nameHi || '';
    $('#p-name-ar').value = product?.nameAr || '';
    $('#p-brand').value = product?.brand || 'Kotwari';
    $('#p-category').value = product?.category || 'snacks';
    $('#p-badge').value = product?.badge || 'Arabian Choice';
    $('#p-sub').value = product?.subtitle || '';
    $('#p-desc').value = product?.desc || '';
    $('#p-packs').value = product?.packs || '250g Canister · 500g Luxury Canister';
    $('#p-tags').value = (product?.tags || ['100% Natural', 'Halal Certified']).join(', ');
    $('#p-img-path').value = product?.primaryImage || '';
    $('#p-halal').checked = product ? !!product.halal : true;
    $('#p-published').checked = product ? product.published !== false : true;
    $('#p-restocked').checked = product ? !!product.restocked : false;
    if ($('#p-retail-price')) $('#p-retail-price').value = product?.retailPrice || 0;
    if ($('#p-b2b-price')) $('#p-b2b-price').value = product?.b2bPrice || 0;
    $('#p-origin').value = product?.specs?.Origin || 'India';
    $('#p-shelf').value = product?.specs?.['Shelf Life'] || '12 Months from Packaging';
    renderModalGallery();
    $('#adm-product-modal').hidden = false;
  }

  function slugify(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || ('product-' + Date.now());
  }

  function buildProductPageHtml(p) {
    const waText = encodeURIComponent(`Hello Kotwari, I am interested in distributorship / wholesale order for ${p.name}. Please share product specifications, MOQ, and trade pricing.`);
    const mailSub = encodeURIComponent(`Trade Enquiry: ${p.name}`);
    const tagsHtml = (p.tags || []).map((t) => `<span class="spec-pill">${esc(t)}</span>`).join('');
    const specsRows = Object.entries(p.specs || {}).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
    const gallery = Array.isArray(p.galleryImages) && p.galleryImages.length ? p.galleryImages : [p.primaryImage];
    const thumbsHtml = gallery.length > 1 ? `<div class="gallery-thumbs" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:14px">${gallery.map((src, i) => `<button type="button" class="thumb-btn ${i === 0 ? 'active' : ''}" data-img="${esc(src)}" onclick="document.getElementById('mainImage').src='${esc(src)}'" style="border:1px solid #c5a15b;border-radius:8px;padding:4px;background:#fff;cursor:pointer"><img src="${esc(src)}" alt="${esc(p.name)} ${i + 1}" style="width:58px;height:58px;object-fit:contain"></button>`).join('')}</div>` : '';
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#092840">
<title>${esc(p.name)} | Kotwari International</title>
<meta name="description" content="${esc(p.subtitle || p.desc)}">
<link rel="canonical" href="https://www.kotwari.com/${esc(p.filename)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(p.name)} | Kotwari International">
<meta property="og:description" content="${esc(p.subtitle || p.desc)}">
<meta property="og:image" content="https://www.kotwari.com/${esc(p.primaryImage)}">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
<link rel="stylesheet" href="kotwari-design-system.css">
<link rel="stylesheet" href="kotwari-search.css">
<link rel="stylesheet" href="kotwari-consent.css">
<link rel="stylesheet" href="kotwari-motion.css">
</head>
<body>
<a href="#main" class="skip-to-content">Skip to main content</a>
<header class="site-header"><div class="wrap header-row"><a class="brand" href="index.html"><img src="kotwari_emblem_new.png" alt="Kotwari Emblem" width="44" height="44"><span class="brand-name">Kotwari<sup>&trade;</sup></span></a><nav class="header-nav"><a href="index.html">Home</a><a href="fmcg.html">Products</a><a href="about.html">About</a><a href="contact.html">Contact</a></nav></div></header>
<main id="main" class="wrap" style="padding:48px 0">
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:40px;align-items:start">
    <div style="background:#fff;border:1px solid #e2dfd3;border-radius:14px;padding:24px;text-align:center">
      <img id="mainImage" src="${esc(p.primaryImage)}" alt="${esc(p.name)}" style="max-width:100%;max-height:420px;object-fit:contain;margin:auto">
      ${thumbsHtml}
    </div>
    <div>
      <p style="font-weight:700;color:#7a5818;text-transform:uppercase;font-size:.82rem">${esc(p.brand)} · ${esc(p.categoryLabel || p.category)}</p>
      <h1 class="product-title" style="font-family:'Playfair Display',serif;color:#092840;margin:8px 0 12px">${esc(p.name)}</h1>
      <p class="product-sub" style="color:#556270;font-size:1.05rem">${esc(p.subtitle)}</p>
      <p class="product-desc" style="line-height:1.7;margin:18px 0">${esc(p.desc)}</p>
      <div class="spec-tags" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px">${tagsHtml}</div>
      <div class="packs-box" style="background:#f8f5ed;padding:14px 18px;border-radius:8px;margin-bottom:20px"><strong>Available Pack Sizes:</strong><p style="margin:6px 0 0">${esc(p.packs)}</p></div>
      <table class="specs-table" style="width:100%;border-collapse:collapse;margin-bottom:24px"><tbody>${specsRows}</tbody></table>
      <div class="cta-group" style="display:flex;gap:12px;flex-wrap:wrap">
        <a class="btn" href="https://wa.me/919978648583?text=${waText}" target="_blank" rel="noopener noreferrer">Enquire via WhatsApp ↗</a>
        <a class="btn outline" href="mailto:kotwarigroup18@gmail.com?subject=${mailSub}">Institutional &amp; Export</a>
      </div>
    </div>
  </div>
</main>
<script src="kotwari-search.js"></script>
<script src="kotwari-consent.js"></script>
<script src="kotwari-analytics.js"></script>
<script src="kotwari-motion.js"></script>
<script src="catalog-live.js"></script>
</body>
</html>`;
  }

  function handleProductSave(e) {
    e.preventDefault();
    if (state.savingProduct) return;
    const name = $('#p-name').value.trim();
    if (!name) return;
    state.savingProduct = true;
    const submitBtn = e.target.querySelector('button[type="submit"]');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Saving...'; }
    try {
    const isNew = !state.editingId;
    const slug = slugify(name);
    const id = isNew ? `kotwari-${slug}` : state.editingId;
    const filename = isNew ? `product-${id}.html` : (state.products.find((x) => x.id === id)?.filename || `product-${id}.html`);
    const cat = $('#p-category').value;
    const catLabel = CATEGORIES.find((c) => c[0] === cat)?.[1] || cat;
    let imgPath = state.editingGallery[0] || $('#p-img-path').value.trim() || `products/${id}.jpeg`;
    const galleryList = state.editingGallery.length ? [...state.editingGallery] : [imgPath];

    const existing = state.products.find((x) => x.id === id);
    const productObj = {
      id,
      filename,
      name,
      nameHi: $('#p-name-hi').value.trim() || name,
      nameAr: $('#p-name-ar').value.trim() || name,
      brand: $('#p-brand').value.trim() || 'Kotwari',
      category: cat,
      categoryLabel: catLabel,
      subtitle: $('#p-sub').value.trim(),
      desc: $('#p-desc').value.trim(),
      primaryImage: imgPath,
      galleryImages: galleryList,
      badge: $('#p-badge').value.trim() || 'Arabian Choice',
      tags: $('#p-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
      packs: $('#p-packs').value.trim(),
      specs: {
        Brand: `${$('#p-brand').value.trim() || 'Kotwari'} (A Global Indian Company)`,
        Origin: $('#p-origin').value.trim() || 'India',
        Packaging: 'Food-Grade Airtight Packaging',
        'Shelf Life': $('#p-shelf').value.trim() || '12 Months',
        Certification: 'FSSAI / Halal Certified / Export Grade'
      },
      halal: $('#p-halal').checked,
      published: $('#p-published').checked,
      restocked: $('#p-restocked').checked,
      retailPrice: Number($('#p-retail-price')?.value || 0),
      b2bPrice: Number($('#p-b2b-price')?.value || 0),
      addedAt: isNew ? new Date().toISOString() : (existing?.addedAt || ''),
      modified: true
    };

    if (isNew) {
      state.products.unshift(productObj);
      state.pendingFiles[filename] = {
        content: buildProductPageHtml(productObj),
        encoding: 'utf-8',
        summary: `Create product page ${filename}`
      };
    } else {
      const idx = state.products.findIndex((x) => x.id === id);
      if (idx >= 0) state.products[idx] = productObj;
    }

    savePreviewCatalog();
    renderProducts();
    renderPageList();
    $('#adm-product-modal').hidden = true;
    showToast(isNew ? `Added "${name}" to catalog & publish queue.` : `Updated "${name}".`);
    } finally {
      state.savingProduct = false;
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Save Product'; }
    }
  }

  function renderPageList() {
    const productPages = state.products.map((p) => ({ file: p.filename, label: p.name }));
    const all = [...CORE_PAGES, ...productPages];
    const list = $('#adm-page-list');
    list.innerHTML = all.map((pg) => {
      const isActive = pg.file === state.activePageFile;
      const isDirty = !!state.pendingFiles[pg.file];
      return `
        <button type="button" class="adm-page-item ${isActive ? 'is-active' : ''}" data-page="${esc(pg.file)}">
          <span>
            <strong style="display:block;font-size:.86rem">${esc(pg.label)}</strong>
            <small style="opacity:.78">${esc(pg.file)}</small>
          </span>
          ${isDirty ? '<span class="adm-badge">Edited</span>' : ''}
        </button>`;
    }).join('');
  }

  async function selectPage(file) {
    state.activePageFile = file;
    renderPageList();
    $('#pg-file-label').textContent = file;
    $('#pg-open-link').href = file;

    let html = state.pendingFiles[file]?.content;
    if (!html) {
      try {
        const res = await fetch(file, { cache: 'no-store' });
        if (res.ok) html = await res.text();
      } catch (e) {}
    }
    state.activePageHtml = html || '';
    if (!html) {
      $('#pg-title').value = '';
      $('#pg-desc').value = '';
      $('#pg-h1').value = '';
      $('#pg-lead').value = '';
      $('#pg-raw-html').value = '';
      return;
    }

    const doc = new DOMParser().parseFromString(html, 'text/html');
    $('#pg-title').value = doc.querySelector('title')?.textContent || '';
    $('#pg-desc').value = doc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
    const main = doc.querySelector('main') || doc.body;
    $('#pg-h1').value = main?.querySelector('h1')?.textContent?.trim() || '';
    $('#pg-lead').value = (main?.querySelector('.lead, .product-sub, p.muted, p'))?.textContent?.trim() || '';
    $('#pg-raw-html').value = html;
  }

  function savePageEdits(e) {
    e.preventDefault();
    const file = state.activePageFile;
    let html = $('#pg-raw-toggle').checked ? $('#pg-raw-html').value : state.activePageHtml;
    if (!html) {
      showToast('Page HTML not loaded.');
      return;
    }

    if (!$('#pg-raw-toggle').checked) {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const titleEl = doc.querySelector('title');
      if (titleEl) titleEl.textContent = $('#pg-title').value.trim();

      const setMeta = (sel, val) => {
        const m = doc.querySelector(sel);
        if (m && val) m.setAttribute('content', val);
      };
      setMeta('meta[name="description"]', $('#pg-desc').value.trim());
      setMeta('meta[property="og:title"]', $('#pg-title').value.trim());
      setMeta('meta[property="og:description"]', $('#pg-desc').value.trim());
      setMeta('meta[name="twitter:title"]', $('#pg-title').value.trim());
      setMeta('meta[name="twitter:description"]', $('#pg-desc').value.trim());

      const main = doc.querySelector('main') || doc.body;
      const h1 = main?.querySelector('h1');
      if (h1 && $('#pg-h1').value.trim()) h1.textContent = $('#pg-h1').value.trim();
      const lead = main?.querySelector('.lead, .product-sub, p.muted, p');
      if (lead && $('#pg-lead').value.trim()) lead.textContent = $('#pg-lead').value.trim();

      html = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
    }

    state.activePageHtml = html;
    $('#pg-raw-html').value = html;
    state.pendingFiles[file] = {
      content: html,
      encoding: 'utf-8',
      summary: `Update page ${file}`
    };
    renderStats();
    renderPageList();
    renderPendingQueue();
    showToast(`Saved ${file} to Publish Queue.`);
  }

  function renderPendingQueue() {
    const entries = Object.entries(state.pendingFiles);
    const box = $('#adm-pending-list');
    if (!entries.length) {
      box.innerHTML = '<p style="color:var(--adm-muted);margin:0">No pending unpublished changes. Edit a product or page to queue changes.</p>';
      return;
    }
    box.innerHTML = entries.map(([path, info]) => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #f1efe6">
        <div>
          <strong>${esc(path)}</strong>
          <div style="font-size:.82rem;color:var(--adm-muted)">${esc(info.summary)}</div>
        </div>
        <div style="display:flex;gap:8px">
          ${info.encoding === 'utf-8' ? `<button type="button" class="adm-btn adm-btn-outline adm-btn-sm" data-dl="${esc(path)}">Download</button>` : ''}
          <button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-drop="${esc(path)}">Discard</button>
        </div>
      </div>`).join('');
  }

  async function ghFetch(url, token, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(opts.headers || {})
      }
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`GitHub API ${res.status}: ${errText}`);
    }
    return res.json();
  }

  async function publishToGitHub() {
    const owner = $('#gh-owner').value.trim();
    const repo = $('#gh-repo').value.trim();
    const branch = $('#gh-branch').value.trim() || 'main';
    const token = $('#gh-token').value.trim();
    const commitMsg = ($('#gh-commit-msg').value || '').trim() || 'chore(admin): update products and pages via Kotwari Admin';
    const log = $('#gh-log');

    if (!owner || !repo || !token) {
      showToast('Enter GitHub Owner, Repo, and Personal Access Token first.');
      return;
    }

    if ($('#gh-remember').checked) {
      localStorage.setItem(STORAGE_GH_KEY, JSON.stringify({ owner, repo, branch, token }));
    }

    const entries = Object.entries(state.pendingFiles);
    if (!entries.length) {
      showToast('Nothing in publish queue.');
      return;
    }

    log.hidden = false;
    log.textContent = `Connecting to ${owner}/${repo}@${branch}...\n`;

    try {
      const base = `https://api.github.com/repos/${owner}/${repo}`;
      const refData = await ghFetch(`${base}/git/ref/heads/${branch}`, token);
      const latestCommitSha = refData.object.sha;
      const commitData = await ghFetch(`${base}/git/commits/${latestCommitSha}`, token);
      const baseTreeSha = commitData.tree.sha;

      const treeItems = [];
      for (const [path, fileObj] of entries) {
        log.textContent += `Uploading ${path}...\n`;
        const blob = await ghFetch(`${base}/git/blobs`, token, {
          method: 'POST',
          body: JSON.stringify({ content: fileObj.content, encoding: fileObj.encoding })
        });
        treeItems.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      }

      log.textContent += 'Creating atomic Git tree...\n';
      const newTree = await ghFetch(`${base}/git/trees`, token, {
        method: 'POST',
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
      });

      const newCommit = await ghFetch(`${base}/git/commits`, token, {
        method: 'POST',
        body: JSON.stringify({ message: commitMsg, tree: newTree.sha, parents: [latestCommitSha] })
      });

      await ghFetch(`${base}/git/refs/heads/${branch}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ sha: newCommit.sha })
      });

      log.textContent += `SUCCESS! Committed ${entries.length} file(s): ${newCommit.sha.slice(0, 7)}\nYour static host will redeploy automatically.`;
      state.pendingFiles = {};
      localStorage.removeItem(STORAGE_PREVIEW_KEY);
      localStorage.removeItem(STORAGE_PREVIEW_IMGS_KEY);
      renderStats();
      renderPageList();
      renderPendingQueue();
      showToast('Published live to GitHub!');
    } catch (err) {
      log.textContent += `ERROR: ${err.message}\n`;
      showToast('Publish failed — check GitHub log.');
    }
  }

  function wireEvents() {
    // Tabs
    document.querySelectorAll('.adm-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        state.activeTab = tab;
        document.querySelectorAll('.adm-tab').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
        document.querySelectorAll('.adm-tabpanel').forEach((p) => { p.hidden = p.id !== `tab-${tab}`; });
      });
    });

    // Product search & filter
    $('#adm-search').addEventListener('input', renderProducts);
    $('#adm-cat-filter').addEventListener('change', renderProducts);
    $('#adm-add-btn').addEventListener('click', () => openProductModal(null));
    $('#adm-modal-close').addEventListener('click', () => { $('#adm-product-modal').hidden = true; });
    $('#adm-product-form').addEventListener('submit', handleProductSave);

    // Product grid actions
    $('#adm-product-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const id = btn.dataset.id;
      const prod = state.products.find((p) => p.id === id);
      if (!prod) return;
      if (btn.dataset.act === 'edit') openProductModal(prod);
      if (btn.dataset.act === 'toggle') {
        prod.published = prod.published === false;
        prod.modified = true;
        savePreviewCatalog();
        renderProducts();
        showToast(`${prod.name} is now ${prod.published ? 'Published' : 'Hidden'}.`);
      }
      if (btn.dataset.act === 'delete') {
        if (!confirm(`Delete "${prod.name}" from the catalog?`)) return;
        state.products = state.products.filter((p) => p.id !== id);
        savePreviewCatalog();
        renderProducts();
        renderPageList();
        showToast(`Deleted "${prod.name}".`);
      }
    });

    // Multiple Image Upload -> base64 for GitHub + preview + gallery
    $('#p-img-file').addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      const baseSlug = slugify($('#p-name').value || files[0].name.replace(/\.[^.]+$/, ''));
      const cat = $('#p-category').value;
      files.forEach((file, idx) => {
        const ext = (file.name.split('.').pop() || 'jpeg').toLowerCase();
        const suffix = (state.editingGallery.length + idx) === 0 ? '' : `-${state.editingGallery.length + idx + 1}`;
        const targetPath = `products/kotwari-${cat}-${baseSlug}${suffix}.${ext}`;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result;
          const base64 = String(dataUrl).split(',')[1];
          state.previewImages[targetPath] = dataUrl;
          try {
            const savedImgs = JSON.parse(localStorage.getItem(STORAGE_PREVIEW_IMGS_KEY) || '{}');
            savedImgs[targetPath] = dataUrl;
            localStorage.setItem(STORAGE_PREVIEW_IMGS_KEY, JSON.stringify(savedImgs));
          } catch (err) {}
          state.pendingFiles[targetPath] = {
            content: base64,
            encoding: 'base64',
            summary: `Upload product image ${targetPath}`
          };
          if (!state.editingGallery.includes(targetPath)) state.editingGallery.push(targetPath);
          renderModalGallery();
          renderStats();
          renderPendingQueue();
          showToast(`Staged ${files.length} image(s) for product gallery.`);
        };
        reader.readAsDataURL(file);
      });
      e.target.value = '';
    });

    $('#p-add-img-path')?.addEventListener('click', () => {
      const val = $('#p-img-path').value.trim();
      if (!val) return;
      if (!state.editingGallery.includes(val)) state.editingGallery.push(val);
      renderModalGallery();
    });

    $('#p-gallery-list')?.addEventListener('click', (e) => {
      const pBtn = e.target.closest('button[data-gal-primary]');
      if (pBtn) {
        const idx = Number(pBtn.dataset.galPrimary);
        const [picked] = state.editingGallery.splice(idx, 1);
        if (picked) state.editingGallery.unshift(picked);
        renderModalGallery();
        return;
      }
      const rBtn = e.target.closest('button[data-gal-rm]');
      if (rBtn) {
        state.editingGallery.splice(Number(rBtn.dataset.galRm), 1);
        renderModalGallery();
      }
    });

    // Page list & editor
    $('#adm-page-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-page]');
      if (btn) selectPage(btn.dataset.page);
    });
    $('#adm-page-form').addEventListener('submit', savePageEdits);
    $('#pg-raw-toggle').addEventListener('change', (e) => {
      $('#pg-raw-wrap').hidden = !e.target.checked;
    });

    // Pending queue actions
    $('#adm-pending-list').addEventListener('click', (e) => {
      const dl = e.target.closest('button[data-dl]');
      if (dl) {
        const path = dl.dataset.dl;
        const info = state.pendingFiles[path];
        if (!info) return;
        const blob = new Blob([info.content], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = path.split('/').pop();
        a.click();
      }
      const drop = e.target.closest('button[data-drop]');
      if (drop) {
        delete state.pendingFiles[drop.dataset.drop];
        renderStats();
        renderPageList();
        renderPendingQueue();
      }
    });

    function crc32(bytes) {
      let c = -1;
      for (let i = 0; i < bytes.length; i++) {
        c ^= bytes[i];
        for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
      }
      return (c ^ -1) >>> 0;
    }

    function buildZipBlob(filesMap) {
      const enc = new TextEncoder();
      const chunks = [];
      const central = [];
      let offset = 0;

      for (const [name, info] of Object.entries(filesMap)) {
        const nameBytes = enc.encode(name);
        let dataBytes;
        if (info.encoding === 'base64') {
          const bin = atob(info.content);
          dataBytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) dataBytes[i] = bin.charCodeAt(i);
        } else {
          dataBytes = enc.encode(info.content);
        }
        const crc = crc32(dataBytes);
        const lfh = new Uint8Array(30 + nameBytes.length);
        const lv = new DataView(lfh.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(8, 0, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, dataBytes.length, true);
        lv.setUint32(22, dataBytes.length, true);
        lv.setUint16(26, nameBytes.length, true);
        lfh.set(nameBytes, 30);
        chunks.push(lfh, dataBytes);

        const cdh = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(cdh.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, dataBytes.length, true);
        cv.setUint32(24, dataBytes.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint32(42, offset, true);
        cdh.set(nameBytes, 46);
        central.push(cdh);
        offset += lfh.length + dataBytes.length;
      }

      const cdSize = central.reduce((s, a) => s + a.length, 0);
      const eocd = new Uint8Array(22);
      const ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, central.length, true);
      ev.setUint16(10, central.length, true);
      ev.setUint32(12, cdSize, true);
      ev.setUint32(16, offset, true);

      return new Blob([...chunks, ...central, eocd], { type: 'application/zip' });
    }

    function downloadExportZip() {
      const entries = Object.keys(state.pendingFiles);
      if (!entries.length) {
        showToast('No pending changes to export yet. Add a product or edit a page first.');
        return;
      }
      const zipBlob = buildZipBlob(state.pendingFiles);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zipBlob);
      a.download = `kotwari-site-update-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      showToast(`Exported ${entries.length} file(s) in ZIP — extract into public_html on Hostinger / GoDaddy!`);
    }

    $('#adm-export-zip-btn')?.addEventListener('click', downloadExportZip);
    $('#gh-publish-btn')?.addEventListener('click', publishToGitHub);
    $('#adm-reset-preview').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_PREVIEW_KEY);
      localStorage.removeItem(STORAGE_PREVIEW_IMGS_KEY);
      state.pendingFiles = {};
      loadCatalog().then(() => { renderStats(); renderProducts(); renderPendingQueue(); showToast('Local draft preview cleared.'); });
    });

    $('#adm-pass-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const np = $('#adm-new-pass').value.trim();
      if (np.length < 8) { showToast('Passcode must be at least 8 characters.'); return; }
      localStorage.setItem(STORAGE_PASS_KEY, await sha256(np));
      $('#adm-new-pass').value = '';
      showToast('Admin passcode updated on this browser.');
    });

    $('#adm-order-search')?.addEventListener('input', renderOrders);
    $('#adm-order-type-filter')?.addEventListener('change', renderOrders);
    $('#adm-order-status-filter')?.addEventListener('change', renderOrders);
    $('#adm-orders-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-view-order]');
      if (btn) openOrderInspector(btn.dataset.viewOrder);
    });
    $('#adm-order-modal-close')?.addEventListener('click', () => { $('#adm-order-modal').hidden = true; });
    $('#adm-export-orders-csv')?.addEventListener('click', () => {
      const headers = ['OrderID', 'Date', 'Type', 'Customer', 'Company', 'Phone', 'City', 'State', 'Total', 'Status', 'Items'];
      const rows = state.orders.map((o) => [
        o.orderCode, o.createdAt, o.buyerType, o.customerName, o.companyName || '', o.phone, o.city, o.state, o.totalAmount, o.status,
        (o.items || []).map((i) => `${i.name} x${i.qty}`).join(' | ')
      ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
      const csv = [headers.join(','), ...rows].join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `kotwari-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
    });
    $('#adm-export-orders-btn')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.orders, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `kotwari-orders-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    });

    $('#adm-backup-btn')?.addEventListener('click', () => {
      const snapshot = {
        exportedAt: new Date().toISOString(),
        schemaVersion: 3,
        products: state.products,
        orders: state.orders
      };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
      a.download = `kotwari-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      showToast('Full static backup downloaded.');
    });

    $('#adm-restore-file')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result));
          if (!Array.isArray(data.products)) throw new Error('Invalid backup format');
          state.products = data.products;
          if (Array.isArray(data.orders)) {
            state.orders = data.orders;
            localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(state.orders));
          }
          savePreviewCatalog();
          renderProducts();
          renderOrders();
          renderPageList();
          showToast(`Restored ${state.products.length} products and ${state.orders.length} orders.`);
        } catch (err) {
          showToast('Restore failed: invalid backup JSON.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('#adm-logout-btn').addEventListener('click', () => {
      sessionStorage.removeItem('kotwari_admin_unlocked');
      location.reload();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    wireEvents();
    initAuth();
  });
})();
