/* Kotwari International Ltd. — B2C & B2B Shop Engine (Static & Database Compatible) */
(function () {
  'use strict';

  const CART_KEY = 'kotwari_shop_cart';
  const ORDERS_KEY = 'kotwari_orders';

  const state = {
    products: [],
    cart: [],
    buyerType: 'B2C', // 'B2C' or 'B2B'
    category: 'all',
    sort: 'featured',
    query: '',
    useDatabaseApi: false,
    submitting: false,
    loadError: false
  };

  async function fetchWithRetry(url, opts = {}, retries = 2) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, opts);
        if (res.status >= 500 && attempt < retries) throw new Error(`HTTP ${res.status}`);
        return res;
      } catch (err) {
        if (attempt === retries) throw err;
        const delay = Math.min(2000, (300 * Math.pow(2, attempt)) + Math.floor(Math.random() * 150));
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  function resolveBadge(p) {
    if (p && p.restocked) return { text: 'Restocked', cls: 'is-restocked' };
    if (p && p.addedAt) {
      const ageMs = Date.now() - Date.parse(p.addedAt);
      if (!isNaN(ageMs) && ageMs >= 0 && ageMs <= 3 * 86400000) {
        return { text: 'New Added', cls: 'is-new' };
      }
    }
    return { text: p?.badge || '', cls: '' };
  }

  function loadCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      if (Array.isArray(saved)) state.cart = saved;
    } catch (e) {}
  }

  function saveCart() {
    localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    updateCartBadge();
  }

  function updateCartBadge() {
    const count = state.cart.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
    const el = $('#shop-cart-count');
    if (el) el.textContent = count;
  }

  async function loadCatalog() {
    state.loadError = false;
    try {
      const previewRaw = localStorage.getItem('kotwari_admin_preview_catalog');
      const previewImgs = JSON.parse(localStorage.getItem('kotwari_admin_preview_images') || '{}');
      if (previewRaw) {
        const parsed = JSON.parse(previewRaw);
        if (Array.isArray(parsed) && parsed.length) {
          state.products = parsed.filter((p) => p && p.published !== false).map((p) => ({
            ...p,
            primaryImage: previewImgs[p.primaryImage] || p.primaryImage
          }));
          return;
        }
      }
    } catch (e) {}

    try {
      const apiRes = await fetchWithRetry('api/catalog.php', { cache: 'no-store' }, 1);
      if (apiRes.ok) {
        const rows = await apiRes.json();
        if (Array.isArray(rows)) {
          state.products = rows.filter((p) => p && p.published !== false);
          state.useDatabaseApi = true;
          return;
        }
      }
    } catch (e) {}

    try {
      const res = await fetchWithRetry('catalog-data/products.json', { cache: 'no-store' }, 2);
      if (res.ok) {
        const rows = await res.json();
        state.products = (Array.isArray(rows) ? rows : []).filter((p) => p && p.published !== false);
        return;
      }
      state.loadError = true;
    } catch (e) {
      state.loadError = true;
    }
  }

  function getUnitPrice(p) {
    if (state.buyerType === 'B2B') {
      const bp = Number(p.b2bPrice || 0);
      if (bp > 0) return bp;
    }
    const rp = Number(p.retailPrice || 0);
    return rp > 0 ? rp : 0;
  }

  function renderProducts() {
    const grid = $('#shop-grid');
    if (!grid) return;

    const q = state.query.trim().toLowerCase();
    let list = state.products.filter((p) => {
      if (state.category !== 'all' && p.category !== state.category) return false;
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q) ||
             (p.subtitle || '').toLowerCase().includes(q) ||
             (p.category || '').toLowerCase().includes(q);
    });

    if (state.sort === 'name-asc') {
      list = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (state.sort === 'price-asc') {
      list = [...list].sort((a, b) => getUnitPrice(a) - getUnitPrice(b));
    } else if (state.sort === 'price-desc') {
      list = [...list].sort((a, b) => getUnitPrice(b) - getUnitPrice(a));
    }

    if (state.loadError) {
      grid.innerHTML = `<div style="grid-column:1/-1;background:#fff5f5;border:1px solid #f2c4c4;border-radius:12px;padding:24px;text-align:center">
        <p style="color:#a62626;font-weight:700;margin:0 0 12px">Unable to load products right now. Please check your connection.</p>
        <button type="button" id="shop-retry-load" class="shop-add-btn">Retry Loading</button>
      </div>`;
      $('#shop-retry-load')?.addEventListener('click', async () => { await loadCatalog(); renderProducts(); });
      return;
    }

    if (!list.length) {
      grid.innerHTML = '<p style="color:var(--shop-muted);grid-column:1/-1">No products found for this filter.</p>';
      return;
    }

    const minQty = state.buyerType === 'B2B' ? 10 : 1;

    grid.innerHTML = list.map((p) => {
      const badge = resolveBadge(p);
      const price = getUnitPrice(p);
      const priceText = price > 0
        ? `₹${price.toLocaleString('en-IN')}${state.buyerType === 'B2B' ? ' / unit (B2B)' : ''}`
        : (state.buyerType === 'B2B' ? 'B2B Bulk Quote' : 'Order / Enquire');

      return `
        <article class="shop-card">
          <a class="shop-card-media" href="${esc(p.filename || '#')}" title="View full specifications">
            ${badge.text ? `<span class="shop-badge ${badge.cls}">${esc(badge.text)}</span>` : ''}
            <img src="${esc(p.primaryImage)}" alt="${esc(p.name)}" loading="lazy">
          </a>
          <div class="shop-card-body">
            <span class="shop-card-cat">${esc(p.categoryLabel || p.category)} · ${state.buyerType === 'B2B' ? 'Min 10' : 'Retail'}</span>
            <h3 class="shop-card-title"><a href="${esc(p.filename || '#')}" style="color:inherit;text-decoration:none">${esc(p.name)}</a></h3>
            <p class="shop-card-sub">${esc(p.subtitle || '')}</p>
            <div class="shop-price-row">
              <span class="shop-price">${esc(priceText)}</span>
              <span class="shop-pack-info">${esc((p.packs || '').split('·')[0] || '')}</span>
            </div>
            <div class="shop-card-actions">
              <input class="shop-qty" type="number" min="${minQty}" max="10000" value="${minQty}" aria-label="Quantity for ${esc(p.name)}">
              <button type="button" class="shop-add-btn" data-add-id="${esc(p.id)}">Add to Order</button>
            </div>
          </div>
        </article>`;
    }).join('');
  }

  function renderCart() {
    const box = $('#shop-cart-items');
    if (!box) return;

    if (!state.cart.length) {
      box.innerHTML = '<p style="color:var(--shop-muted);margin:8px 0">Your order list is empty. Add products from the shop.</p>';
      $('#shop-cart-total').textContent = '₹0';
      return;
    }

    let total = 0;
    let hasQuoteItems = false;

    box.innerHTML = state.cart.map((item, idx) => {
      const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.qty) || 1);
      if (lineTotal > 0) total += lineTotal; else hasQuoteItems = true;
      return `
        <div class="shop-cart-item">
          <img src="${esc(item.image)}" alt="${esc(item.name)}">
          <div style="flex:1">
            <strong style="display:block;font-size:.88rem;color:var(--shop-navy)">${esc(item.name)}</strong>
            <small style="color:var(--shop-muted)">${item.unitPrice > 0 ? '₹' + item.unitPrice + ' / unit' : 'Quote'} (${esc(item.buyerType)})</small>
            <div style="margin-top:6px">
              <span class="shop-stepper">
                <button type="button" data-dec-idx="${idx}" aria-label="Decrease quantity">-</button>
                <span>${item.qty}</span>
                <button type="button" data-inc-idx="${idx}" aria-label="Increase quantity">+</button>
              </span>
            </div>
          </div>
          <button type="button" data-rm-idx="${idx}" style="border:1px solid #e2dfd3;background:#fff;border-radius:6px;padding:4px 8px;cursor:pointer" aria-label="Remove item">✕</button>
        </div>`;
    }).join('');

    $('#shop-cart-total').textContent = total > 0
      ? `₹${total.toLocaleString('en-IN')}${hasQuoteItems ? ' + Quote Items' : ''}`
      : 'Quote on Confirmation';
  }

  function syncBuyerFields() {
    const isB2B = state.buyerType === 'B2B';
    const b2bBox = $('#shop-b2b-fields');
    if (b2bBox) b2bBox.hidden = !isB2B;
    const typeSel = $('#order-buyer-type');
    if (typeSel) typeSel.value = state.buyerType;
    document.querySelectorAll('.shop-mode-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.mode === state.buyerType);
    });
  }

  function generateSecureOrderCode() {
    const arr = new Uint8Array(3);
    crypto.getRandomValues(arr);
    const hex = Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `KTW-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${hex}`;
  }

  async function submitOrder(e) {
    e.preventDefault();
    if (state.submitting) return;
    if (!state.cart.length) {
      showToast('Your Order Bag is empty — add products first.');
      return;
    }

    const hp = $('#order-hp')?.value || '';
    if (hp.trim() !== '') return;

    const phoneVal = $('#order-phone').value.trim();
    if (phoneVal.replace(/\D/g, '').length < 7) {
      alert('Please enter a valid mobile or WhatsApp number.');
      return;
    }

    const submitBtn = e.target.querySelector('button[type="submit"]');
    const origBtnText = submitBtn ? submitBtn.textContent : 'Place Order';
    state.submitting = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Placing Order...'; }

    try {

    const total = state.cart.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.qty) || 1), 0);
    const orderCode = generateSecureOrderCode();

    const orderPayload = {
      orderCode,
      buyerType: $('#order-buyer-type').value,
      customerName: $('#order-name').value.trim(),
      phone: phoneVal,
      email: $('#order-email').value.trim(),
      companyName: $('#order-company')?.value.trim() || '',
      gstNumber: $('#order-gst')?.value.trim() || '',
      address: $('#order-address').value.trim(),
      city: $('#order-city').value.trim(),
      state: $('#order-state').value.trim(),
      pincode: $('#order-pincode').value.trim(),
      paymentMethod: $('#order-payment').value,
      notes: $('#order-notes').value.trim(),
      items: state.cart,
      totalAmount: total,
      status: 'Pending',
      createdAt: new Date().toISOString(),
      _hp: hp
    };

    let savedInDb = false;
    try {
      const res = await fetch('api/orders.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload)
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          orderPayload.orderCode = data.orderCode || orderCode;
          if (typeof data.totalAmount === 'number') orderPayload.totalAmount = data.totalAmount;
          if (Array.isArray(data.items)) orderPayload.items = data.items;
          savedInDb = true;
        }
      } else if (res.status === 400 || res.status === 429) {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Unable to submit order. Please check your details.');
        return;
      }
    } catch (err) {}

    // Always mirror to localStorage so static/GitHub admin preview also sees orders immediately
    try {
      const existing = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      existing.unshift(orderPayload);
      localStorage.setItem(ORDERS_KEY, JSON.stringify(existing));
    } catch (err) {}

    const lines = orderPayload.items.map((i, idx) => `${idx + 1}. ${i.name} — Qty: ${i.qty}${i.unitPrice > 0 ? ' (₹' + (i.unitPrice * i.qty) + ')' : ''}`).join('\n');
    const waMsg = encodeURIComponent(
      `New ${orderPayload.buyerType} Order (${orderPayload.orderCode})\n` +
      `Name: ${orderPayload.customerName}\nPhone: ${orderPayload.phone}\n` +
      (orderPayload.companyName ? `Company: ${orderPayload.companyName}\n` : '') +
      `Address: ${orderPayload.address}, ${orderPayload.city}, ${orderPayload.state} - ${orderPayload.pincode}\n` +
      `Payment: ${orderPayload.paymentMethod}\n\nItems:\n${lines}`
    );

    const statusBox = $('#shop-order-status');
    const checkoutView = $('#shop-checkout-view');
    if (checkoutView) checkoutView.hidden = true;
    statusBox.hidden = false;

    const itemRows = orderPayload.items.map((i) => `
      <li style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid #ece8dc">
        <span>${esc(i.name)} × <strong>${i.qty}</strong></span>
        <span>${i.unitPrice > 0 ? '₹' + (i.unitPrice * i.qty).toLocaleString('en-IN') : 'Quote'}</span>
      </li>`).join('');

    statusBox.innerHTML = `
      <div class="shop-confirm-card">
        <div style="display:flex;align-items:center;gap:10px;color:#145232">
          <span style="font-size:1.5rem">✓</span>
          <div>
            <h3 style="margin:0;font-family:'Playfair Display',serif;color:#092840">Order Confirmed!</h3>
            <small style="color:#5b6b79">${savedInDb ? 'Saved to Kotwari Order Database' : 'Recorded & ready for dispatch'}</small>
          </div>
        </div>
        <div class="shop-order-id-box">
          <div>
            <small style="display:block;color:#5b6b79;font-size:.75rem">YOUR ORDER NUMBER</small>
            <strong id="confirmed-order-code" style="font-size:1.05rem;color:#092840">${esc(orderPayload.orderCode)}</strong>
          </div>
          <button type="button" id="btn-copy-order-id" class="shop-cat-btn" style="padding:6px 12px">Copy ID</button>
        </div>
        <div style="font-size:.85rem;color:#0f2233;line-height:1.55;margin-bottom:10px">
          <strong>${esc(orderPayload.customerName)}</strong> (${esc(orderPayload.buyerType)}) · ${esc(orderPayload.phone)}<br>
          ${orderPayload.companyName ? `Company: <strong>${esc(orderPayload.companyName)}</strong><br>` : ''}
          Deliver to: ${esc(orderPayload.address)}, ${esc(orderPayload.city)}, ${esc(orderPayload.state)} - ${esc(orderPayload.pincode)}<br>
          Payment: <strong>${esc(orderPayload.paymentMethod)}</strong>
        </div>
        <ul style="list-style:none;padding:0;margin:0 0 12px;font-size:.85rem">${itemRows}</ul>
        <div style="display:flex;justify-content:space-between;font-weight:800;color:#092840;margin-bottom:14px">
          <span>Estimated Total</span>
          <span>${orderPayload.totalAmount > 0 ? '₹' + orderPayload.totalAmount.toLocaleString('en-IN') : 'Quote on Confirmation'}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="btn-track-this-order" data-code="${esc(orderPayload.orderCode)}" class="shop-add-btn" style="background:var(--shop-gold);border-color:var(--shop-gold);color:var(--shop-navy)">Track Order</button>
          <a class="shop-add-btn" style="text-decoration:none;text-align:center" href="https://wa.me/919978648583?text=${waMsg}" target="_blank" rel="noopener noreferrer">Send on WhatsApp ↗</a>
          <button type="button" id="btn-print-receipt" class="shop-cat-btn" style="flex:1">Print / Save Receipt</button>
          <button type="button" id="btn-continue-shopping" class="shop-cat-btn" style="width:100%;margin-top:4px">Continue Shopping</button>
        </div>
      </div>`;

    $('#btn-copy-order-id')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(orderPayload.orderCode);
      $('#btn-copy-order-id').textContent = 'Copied ✓';
    });
    $('#btn-print-receipt')?.addEventListener('click', () => window.print());
    $('#btn-track-this-order')?.addEventListener('click', () => {
      $('#shop-drawer-backdrop').hidden = true;
      $('#shop-track-input').value = orderPayload.orderCode;
      $('#shop-track-backdrop').hidden = false;
      lookupOrder(orderPayload.orderCode);
    });
    $('#btn-continue-shopping')?.addEventListener('click', () => {
      $('#shop-drawer-backdrop').hidden = true;
      if (checkoutView) checkoutView.hidden = false;
      statusBox.hidden = true;
    });

    state.cart = [];
    saveCart();
    renderCart();
    e.target.reset();
    } finally {
      state.submitting = false;
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origBtnText; }
    }
  }

  function showToast(msg) {
    const t = $('#shop-toast');
    if (!t) return;
    $('#shop-toast-msg').textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.hidden = true; }, 3500);
  }

  function renderRecentOrdersChips() {
    const box = $('#shop-recent-orders');
    if (!box) return;
    try {
      const local = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      if (!local.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<small style="color:var(--shop-muted);align-self:center">Recent:</small>' +
        local.slice(0, 4).map((o) => `<button type="button" class="shop-recent-chip" data-recent-code="${esc(o.orderCode)}">${esc(o.orderCode)}</button>`).join('');
    } catch (e) {
      box.innerHTML = '';
    }
  }

  async function lookupOrder(rawCode, phone4 = '') {
    const code = String(rawCode || '').trim().toUpperCase();
    const cleanP4 = String(phone4 || '').replace(/\D/g, '').slice(-4);
    const box = $('#shop-track-result');
    if (!box) return;
    if (!code) return;
    box.innerHTML = '<p style="color:var(--shop-muted)">Checking order status...</p>';

    let order = null;
    try {
      const res = await fetch(`api/orders.php?code=${encodeURIComponent(code)}&phone4=${encodeURIComponent(cleanP4)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.order) order = data.order;
      }
    } catch (e) {}

    if (!order) {
      try {
        const local = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
        order = local.find((o) => String(o.orderCode || '').toUpperCase() === code) || null;
      } catch (e) {}
    }

    if (!order) {
      box.innerHTML = `<p style="color:#a62626;font-weight:600">No order found with ID <code>${esc(code)}</code>. Please check your Order Number and try again.</p>`;
      return;
    }

    const stages = ['Pending', 'Confirmed', 'Dispatched', 'Delivered'];
    const curIdx = stages.indexOf(order.status);
    const stepsHtml = order.status === 'Cancelled'
      ? '<div style="background:#fff5f5;border:1px solid #f2c4c4;color:#a62626;padding:10px;border-radius:8px;font-weight:700;text-align:center;margin:12px 0">Order Cancelled</div>'
      : `<div class="shop-track-steps">${stages.map((st, idx) => {
          const cls = idx < curIdx ? 'is-done' : (idx === curIdx ? 'is-current' : '');
          return `<div class="shop-track-step ${cls}">${esc(st)}</div>`;
        }).join('')}</div>`;

    const itemsHtml = (order.items || []).map((i) => `<li>${esc(i.name)} × <strong>${i.qty}</strong></li>`).join('');
    box.innerHTML = `
      <div style="background:#faf8f2;border:1px solid var(--shop-line);border-radius:10px;padding:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <strong style="color:#092840;font-size:1.02rem">${esc(order.orderCode)}</strong>
          <span class="shop-badge">${esc(order.buyerType)} · ${esc(order.status)}</span>
        </div>
        ${stepsHtml}
        ${order.trackingRef ? `<p style="margin:6px 0;font-size:.84rem;color:#1b6e44"><strong>Dispatch Ref:</strong> ${esc(order.trackingRef)}</p>` : ''}
        <p style="margin:6px 0;font-size:.85rem;color:#0f2233">
          <strong>${esc(order.customerName)}</strong> · ${esc(order.city)}, ${esc(order.state)}
        </p>
        <ul style="margin:6px 0 0 18px;font-size:.84rem;color:#092840">${itemsHtml}</ul>
      </div>`;
  }

  function wire() {
    document.querySelectorAll('.shop-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.buyerType = btn.dataset.mode;
        syncBuyerFields();
        renderProducts();
      });
    });

    $('#order-buyer-type')?.addEventListener('change', (e) => {
      state.buyerType = e.target.value;
      syncBuyerFields();
      renderProducts();
    });

    document.querySelectorAll('.shop-cat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.cat;
        document.querySelectorAll('.shop-cat-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderProducts();
      });
    });

    $('#shop-search')?.addEventListener('input', (e) => {
      state.query = e.target.value;
      renderProducts();
    });
    $('#shop-sort')?.addEventListener('change', (e) => {
      state.sort = e.target.value;
      renderProducts();
    });

    $('#shop-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-add-id]');
      if (!btn) return;
      const p = state.products.find((x) => x.id === btn.dataset.addId);
      if (!p) return;
      const card = btn.closest('.shop-card');
      const qty = Math.max(1, parseInt(card?.querySelector('.shop-qty')?.value || '1', 10));
      const unitPrice = getUnitPrice(p);
      const existing = state.cart.find((i) => i.id === p.id && i.buyerType === state.buyerType);
      if (existing) {
        existing.qty += qty;
      } else {
        state.cart.push({
          id: p.id,
          name: p.name,
          image: p.primaryImage,
          qty,
          unitPrice,
          buyerType: state.buyerType
        });
      }
      saveCart();
      renderCart();
      const origTxt = btn.textContent;
      btn.textContent = '✓ Added';
      btn.classList.add('is-added');
      setTimeout(() => { btn.textContent = origTxt; btn.classList.remove('is-added'); }, 1200);
      showToast(`Added "${p.name}" (×${qty}) to Order Bag`);
    });

    $('#shop-cart-items')?.addEventListener('click', (e) => {
      const dec = e.target.closest('button[data-dec-idx]');
      if (dec) {
        const idx = Number(dec.dataset.decIdx);
        if (state.cart[idx].qty > 1) state.cart[idx].qty -= 1;
        else state.cart.splice(idx, 1);
        saveCart();
        renderCart();
        return;
      }
      const inc = e.target.closest('button[data-inc-idx]');
      if (inc) {
        const idx = Number(inc.dataset.incIdx);
        state.cart[idx].qty += 1;
        saveCart();
        renderCart();
        return;
      }
      const rm = e.target.closest('button[data-rm-idx]');
      if (!rm) return;
      state.cart.splice(Number(rm.dataset.rmIdx), 1);
      saveCart();
      renderCart();
    });

    $('#shop-clear-cart')?.addEventListener('click', () => {
      state.cart = [];
      saveCart();
      renderCart();
    });

    const openBag = () => {
      renderCart();
      if ($('#shop-checkout-view')) $('#shop-checkout-view').hidden = false;
      if ($('#shop-order-status')) $('#shop-order-status').hidden = true;
      $('#shop-drawer-backdrop').hidden = false;
    };

    $('#shop-open-cart')?.addEventListener('click', openBag);
    $('#shop-toast-view')?.addEventListener('click', () => {
      $('#shop-toast').hidden = true;
      openBag();
    });
    $('#shop-close-cart')?.addEventListener('click', () => {
      $('#shop-drawer-backdrop').hidden = true;
    });
    $('#shop-open-track')?.addEventListener('click', () => {
      renderRecentOrdersChips();
      $('#shop-track-backdrop').hidden = false;
    });
    $('#shop-recent-orders')?.addEventListener('click', (e) => {
      const chip = e.target.closest('button[data-recent-code]');
      if (!chip) return;
      $('#shop-track-input').value = chip.dataset.recentCode;
      lookupOrder(chip.dataset.recentCode, $('#shop-track-phone4')?.value || '');
    });
    $('#shop-close-track')?.addEventListener('click', () => {
      $('#shop-track-backdrop').hidden = true;
    });
    $('#shop-drawer-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'shop-drawer-backdrop') e.currentTarget.hidden = true;
    });
    $('#shop-track-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'shop-track-backdrop') e.currentTarget.hidden = true;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if ($('#shop-drawer-backdrop')) $('#shop-drawer-backdrop').hidden = true;
        if ($('#shop-track-backdrop')) $('#shop-track-backdrop').hidden = true;
      }
    });
    $('#shop-track-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      lookupOrder($('#shop-track-input').value, $('#shop-track-phone4')?.value || '');
    });
    $('#shop-order-form')?.addEventListener('submit', submitOrder);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    loadCart();
    updateCartBadge();
    await loadCatalog();
    syncBuyerFields();
    renderProducts();
    renderCart();
    wire();
  });
})();
