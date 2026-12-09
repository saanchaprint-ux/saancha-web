/* Saancha — shopping cart (localStorage) + slide-in drawer. Loaded on every page. */
(function () {
  const KEY = 'saancha_cart_v1';
  const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { return []; }
  }
  function write(items) {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) {}
    paint();
  }

  const api = {
    get: read,
    count() { return read().reduce((s, i) => s + (i.qty || 0), 0); },
    subtotal() { return read().reduce((s, i) => s + (Number(i.price) || 0) * (i.qty || 0), 0); },
    deliveryTotal() { return read().reduce((s, i) => s + (Number(i.delivery) || 0), 0); }, // once per line
    total() { return api.subtotal() + api.deliveryTotal(); },
    add(item, qty) {
      const items = read();
      const q = Math.max(1, parseInt(qty) || 1);
      const found = items.find(i => i.slug === item.slug);
      if (found) found.qty = Math.min(999, (found.qty || 0) + q);
      else items.push({ slug: item.slug, name: item.name, sku: item.sku || '', price: Number(item.price) || 0, img: item.img || '', delivery: Number(item.delivery) || 0, qty: q });
      write(items);
      try {
        if (typeof window.gtag === 'function') window.gtag('event', 'add_to_cart', {
          currency: 'INR', value: (Number(item.price) || 0) * q,
          items: [{ item_id: item.slug, item_name: item.name, price: Number(item.price) || 0, quantity: q }],
        });
      } catch (e) {}
    },
    setQty(slug, qty) {
      const items = read(); const it = items.find(i => i.slug === slug);
      if (!it) return;
      it.qty = Math.max(1, Math.min(999, parseInt(qty) || 1));
      write(items);
    },
    remove(slug) { write(read().filter(i => i.slug !== slug)); },
    clear() { write([]); },
    open() { build(); document.getElementById('cartDrawer')?.classList.add('open'); document.body.classList.add('cart-lock'); },
    close() { document.getElementById('cartDrawer')?.classList.remove('open'); document.body.classList.remove('cart-lock'); },
  };
  window.SaanchaCart = api;

  /* ---------- badge ---------- */
  function paint() {
    const n = api.count();
    document.querySelectorAll('.cart-count').forEach(el => {
      el.textContent = n;
      el.hidden = n === 0;
    });
    renderDrawer();
    if (typeof window.renderCartPage === 'function') window.renderCartPage();
  }

  /* ---------- drawer ---------- */
  function build() {
    if (document.getElementById('cartDrawer')) return;
    const style = document.createElement('style');
    style.textContent = `
      body.cart-lock{overflow:hidden}
      #cartScrim{position:fixed;inset:0;background:rgba(0,0,0,.5);opacity:0;visibility:hidden;transition:.3s;z-index:3000}
      #cartDrawer.open #cartScrim{opacity:1;visibility:visible}
      #cartPanel{position:fixed;top:0;right:0;height:100%;width:min(420px,92vw);background:#fff;color:#141414;transform:translateX(100%);transition:transform .35s cubic-bezier(.4,0,.1,1);z-index:3001;display:flex;flex-direction:column;box-shadow:-20px 0 60px rgba(0,0,0,.25)}
      #cartDrawer.open #cartPanel{transform:translateX(0)}
      #cartPanel .ch{display:flex;align-items:center;justify-content:space-between;padding:20px;border-bottom:1px solid #eee}
      #cartPanel .ch h3{margin:0;font-size:18px;letter-spacing:.02em}
      #cartPanel .cx{background:none;border:0;font-size:22px;cursor:pointer;line-height:1;color:#141414}
      #cartPanel .cbody{flex:1;overflow:auto;padding:8px 20px}
      #cartPanel .citem{display:flex;gap:12px;padding:14px 0;border-bottom:1px solid #f0f0f0}
      #cartPanel .citem img{width:64px;height:64px;object-fit:cover;border-radius:8px;background:#f3f3f3;flex:none}
      #cartPanel .citem .ci-ph{width:64px;height:64px;border-radius:8px;background:#f0efe9;display:flex;align-items:center;justify-content:center;font-size:9px;letter-spacing:.1em;color:#999;flex:none}
      #cartPanel .ci-main{flex:1;min-width:0}
      #cartPanel .ci-name{font-weight:600;font-size:14px;margin:0 0 2px;line-height:1.3}
      #cartPanel .ci-sku{font-size:11px;color:#999;margin:0 0 8px}
      #cartPanel .ci-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
      #cartPanel .qty{display:inline-flex;align-items:center;border:1px solid #ddd;border-radius:7px;overflow:hidden}
      #cartPanel .qty button{width:28px;height:28px;border:0;background:#f7f7f7;cursor:pointer;font-size:15px;color:#141414}
      #cartPanel .qty span{min-width:30px;text-align:center;font-size:13px}
      #cartPanel .ci-rm{background:none;border:0;color:#b44;font-size:11px;cursor:pointer;text-decoration:underline}
      #cartPanel .ci-price{font-weight:600;font-size:14px}
      #cartPanel .cempty{padding:48px 20px;text-align:center;color:#888}
      #cartPanel .cfoot{border-top:1px solid #eee;padding:18px 20px}
      #cartPanel .cfoot .line{display:flex;justify-content:space-between;font-size:13px;color:#555;margin-bottom:6px}
      #cartPanel .cfoot .tot{display:flex;justify-content:space-between;font-size:17px;font-weight:700;color:#141414;margin:10px 0 14px}
      #cartPanel .cgo{display:block;width:100%;text-align:center;background:#141414;color:#fff;padding:14px;border:0;border-radius:9px;font-size:15px;cursor:pointer;text-decoration:none;letter-spacing:.02em}
      #cartPanel .cgo:hover{background:#000}
      #cartPanel .cnote{font-size:11px;color:#999;text-align:center;margin:10px 0 0}
    `;
    document.head.appendChild(style);
    const d = document.createElement('div');
    d.id = 'cartDrawer';
    d.innerHTML = `<div id="cartScrim"></div><aside id="cartPanel" aria-label="Cart">
      <div class="ch"><h3>Your cart</h3><button class="cx" aria-label="Close">&times;</button></div>
      <div class="cbody" id="cartBody"></div>
      <div class="cfoot" id="cartFoot"></div></aside>`;
    document.body.appendChild(d);
    d.querySelector('#cartScrim').addEventListener('click', api.close);
    d.querySelector('.cx').addEventListener('click', api.close);
    renderDrawer();
  }

  function renderDrawer() {
    const body = document.getElementById('cartBody');
    const foot = document.getElementById('cartFoot');
    if (!body || !foot) return;
    const items = read();
    if (!items.length) {
      body.innerHTML = '<div class="cempty">Your cart is empty.</div>';
      foot.innerHTML = '';
      return;
    }
    body.innerHTML = items.map(i => `
      <div class="citem" data-slug="${esc(i.slug)}">
        ${i.img ? `<img src="${esc(i.img)}" alt="${esc(i.name)}">` : `<div class="ci-ph">SAANCHA</div>`}
        <div class="ci-main">
          <p class="ci-name">${esc(i.name)}</p>
          <p class="ci-sku">${esc(i.sku || '')}</p>
          <div class="ci-row">
            <span class="qty"><button data-dec>&minus;</button><span>${i.qty}</span><button data-inc>+</button></span>
            <span class="ci-price">${inr(i.price * i.qty)}</span>
          </div>
          <div class="ci-row" style="margin-top:6px"><button class="ci-rm" data-rm>Remove</button></div>
        </div>
      </div>`).join('');
    body.querySelectorAll('.citem').forEach(el => {
      const slug = el.dataset.slug;
      el.querySelector('[data-inc]').onclick = () => api.setQty(slug, (read().find(i => i.slug === slug)?.qty || 1) + 1);
      el.querySelector('[data-dec]').onclick = () => api.setQty(slug, (read().find(i => i.slug === slug)?.qty || 1) - 1);
      el.querySelector('[data-rm]').onclick = () => api.remove(slug);
    });
    const sub = api.subtotal(), del = api.deliveryTotal();
    foot.innerHTML = `
      <div class="line"><span>Subtotal</span><span>${inr(sub)}</span></div>
      <div class="line"><span>Delivery</span><span>${del ? inr(del) : 'Free'}</span></div>
      <div class="tot"><span>Total</span><span>${inr(sub + del)}</span></div>
      <a class="cgo" href="/checkout">Checkout</a>
      <p class="cnote">GST included. Address &amp; payment on the next step.</p>`;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  /* ---------- buttons across the site ---------- */
  document.addEventListener('click', function (e) {
    const addBtn = e.target.closest('[data-add-to-cart]');
    const buyBtn = e.target.closest('[data-buy-now]');
    const openBtn = e.target.closest('[data-cart-open], #cartBtn');
    if (openBtn) { e.preventDefault(); api.open(); return; }
    if (addBtn || buyBtn) {
      e.preventDefault();
      const b = addBtn || buyBtn;
      const qtyEl = b.getAttribute('data-qty-from') ? document.querySelector(b.getAttribute('data-qty-from')) : null;
      const qty = qtyEl ? parseInt(qtyEl.value) || 1 : 1;
      api.add({
        slug: b.dataset.slug, name: b.dataset.name, sku: b.dataset.sku,
        price: b.dataset.price, img: b.dataset.img, delivery: b.dataset.delivery,
      }, qty);
      if (buyBtn) { location.href = '/checkout'; return; }
      api.open();
    }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint);
  else paint();
})();
