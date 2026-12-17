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
    query: '',
    useDatabaseApi: false
  };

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
      const apiRes = await fetch('api/catalog.php', { cache: 'no-store' });
      if (apiRes.ok) {
        const rows = await apiRes.json();
        if (Array.isArray(rows)) {
          state.products = rows.filter((p) => p && p.published !== false);
          state.useDatabaseApi = true;
          return;
        }
      }
    } catch (e) {}

    const res = await fetch('catalog-data/products.json', { cache: 'no-store' });
    if (res.ok) {
      const rows = await res.json();
      state.products = (Array.isArray(rows) ? rows : []).filter((p) => p && p.published !== false);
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
    const list = state.products.filter((p) => {
      if (state.category !== 'all' && p.category !== state.category) return false;
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q) ||
             (p.subtitle || '').toLowerCase().includes(q) ||
             (p.category || '').toLowerCase().includes(q);
    });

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
          <div class="shop-card-media">
            ${badge.text ? `<span class="shop-badge ${badge.cls}">${esc(badge.text)}</span>` : ''}
            <img src="${esc(p.primaryImage)}" alt="${esc(p.name)}" loading="lazy">
          </div>
          <div class="shop-card-body">
            <span class="shop-card-cat">${esc(p.categoryLabel || p.category)}</span>
            <h3 class="shop-card-title">${esc(p.name)}</h3>
            <p class="shop-card-sub">${esc(p.subtitle || '')}</p>
            <div class="shop-price-row">
              <span class="shop-price">${esc(priceText)}</span>
              <span class="shop-pack-info">${esc((p.packs || '').split('·')[0] || '')}</span>
            </div>
            <div class="shop-card-actions">
              <input class="shop-qty" type="number" min="${minQty}" value="${minQty}" aria-label="Quantity for ${esc(p.name)}">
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
            <strong style="display:block;font-size:.9rem;color:var(--shop-navy)">${esc(item.name)}</strong>
            <small style="color:var(--shop-muted)">Qty: ${item.qty} × ${item.unitPrice > 0 ? '₹' + item.unitPrice : 'Quote'}</small>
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

  async function submitOrder(e) {
    e.preventDefault();
    if (!state.cart.length) {
      alert('Please add at least one product to your order.');
      return;
    }

    const hp = $('#order-hp')?.value || '';
    if (hp.trim() !== '') return;

    const total = state.cart.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.qty) || 1), 0);
    const orderCode = `KTW-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const orderPayload = {
      orderCode,
      buyerType: $('#order-buyer-type').value,
      customerName: $('#order-name').value.trim(),
      phone: $('#order-phone').value.trim(),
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
      createdAt: new Date().toISOString()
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
          savedInDb = true;
        }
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
    statusBox.hidden = false;
    statusBox.innerHTML = `
      <div class="shop-order-success">
        <strong>Order Placed: ${esc(orderPayload.orderCode)}</strong>
        <p style="margin:6px 0 10px;font-size:.86rem">${savedInDb ? 'Saved to Kotwari Order Database. Our team will confirm shortly.' : 'Recorded in your browser & ready to confirm with our dispatch desk via WhatsApp.'}</p>
        <a class="shop-add-btn" style="display:inline-block;text-decoration:none;text-align:center" href="https://wa.me/919978648583?text=${waMsg}" target="_blank" rel="noopener noreferrer">Send Order on WhatsApp ↗</a>
      </div>`;

    state.cart = [];
    saveCart();
    renderCart();
    e.target.reset();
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
      $('#shop-drawer-backdrop').hidden = false;
    });

    $('#shop-cart-items')?.addEventListener('click', (e) => {
      const rm = e.target.closest('button[data-rm-idx]');
      if (!rm) return;
      state.cart.splice(Number(rm.dataset.rmIdx), 1);
      saveCart();
      renderCart();
    });

    $('#shop-open-cart')?.addEventListener('click', () => {
      renderCart();
      $('#shop-drawer-backdrop').hidden = false;
    });
    $('#shop-close-cart')?.addEventListener('click', () => {
      $('#shop-drawer-backdrop').hidden = true;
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
