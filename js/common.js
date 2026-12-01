/* UNIT.FURNITURE — общий слой всех страниц:
   i18n-хелперы, корзина заявки (localStorage — живёт между страницами),
   рендер карточек товара, шапка, reveal, мобильная CTA-планка. */

/* защита от XSS при переходе данных на CMS/API в будущем */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* QA-режим: headless-скриншоты без промежуточных состояний анимаций */
const QA = navigator.webdriver || /[?&]qa=1/.test(location.search);
if (QA) document.documentElement.classList.add('qa');

/* ---------- i18n helpers ---------- */
function t(key, lang) {
  lang = lang || window.__uf_lang || document.documentElement.lang || 'en';
  const I = window.I18N || {};
  const v = I[lang] && I[lang][key] != null ? I[lang][key] : I.en && I.en[key];
  return v != null ? v : key;
}
const curLang = () => window.__uf_lang || document.documentElement.lang || 'en';
function catLabel(cat) { return t(window.CAT_LABEL_KEY[cat] || cat); }

/* иконки-заглушки для карточек без готового фото (студийные снимки ещё не сделаны) */
const CAT_ICON_PATHS = {
  beds:    '<path d="M3 18v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4"/><path d="M3 18v2M21 18v2"/><path d="M3 12v-1a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>',
  sofas:   '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><rect x="3" y="11" width="18" height="6" rx="1.5"/><path d="M4 17v1.5M20 17v1.5"/>',
  chairs:  '<path d="M6 12V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4"/><path d="M4 12h16v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M6 18v1.5M18 18v1.5"/>',
  outdoor: '<path d="M2 16h5l3-5h9a2 2 0 0 1 2 2v1"/><path d="M2 16v2M21 14v4"/><circle cx="6" cy="9" r="1.5"/>',
  textile: '<rect x="5" y="5" width="14" height="14" rx="4"/><path d="M9 9l6 6M15 9l-6 6"/>'
};
function catIcon(cat) {
  const path = CAT_ICON_PATHS[cat] || CAT_ICON_PATHS.sofas;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3">${path}</svg>`;
}
function photoPlaceholder(cat) {
  return `<div class="p-placeholder">${catIcon(cat)}<span>${t('ph.soon')}</span></div>`;
}
// спецификации и суффиксы названий: свой перевод языка, если нет, английский
const trTable = (T, lang) => (T && (T[lang] || T.en)) || {};
function trSpecKey(k) {
  const lang = curLang();
  return lang === 'ru' ? k : trTable(window.SPEC_TR, lang).keys[k] || window.SPEC_TR.en.keys[k] || k;
}
function trSpecVal(v) {
  const lang = curLang();
  return lang === 'ru' ? v : trTable(window.SPEC_TR, lang).values[v] || window.SPEC_TR.en.values[v] || v;
}
function trDims(d) {
  if (d === '—') return t('p.dims_unknown');
  return /^(ru|uk)$/.test(curLang()) ? d.replace(' мм', '\u00a0мм') : d.replace(' мм', '\u00a0mm');
}
function trName(name, lang) {
  lang = lang || curLang();
  if (lang === 'ru') return name;
  let out = name;
  Object.entries(trTable(window.NAME_SUFFIX_TR, lang)).forEach(([ru, tr]) => { out = out.replace(ru, tr); });
  return out;
}
function productById(id) { return (window.PRODUCTS || []).find(p => p.id === id || p.slug === id); }
// у каждой модели своя страница /products/<slug>; на домене адреса без .html, локально и в превью с ним
/* на домене и Pages адреса без .html (сервер отвечает на .html редиректом), локальный файл и старые адреса — с .html */
const CLEAN_URLS = false; // пока сервер домена не отдаёт /catalog из catalog.html; когда починят, вернуть true
const HX = !CLEAN_URLS || /\.html$/.test(location.pathname) || location.protocol === 'file:' ? '.html' : '';
function prodHref(p) { return 'products/' + p.slug + HX; }

/* куда ведёт «оформить заявку» с этой страницы (index: #request, остальные: contacts.html#form) */
const REQUEST_URL = (document.body.dataset.requestUrl || 'contacts.html#form').replace(/\.html(?=[?#]|$)/, HX);

/* ---------- корзина заявки: persist в localStorage, работает на всех страницах ---------- */
const reqIds = new Set();
try { JSON.parse(localStorage.getItem('uf_cart') || '[]').forEach(id => { if (productById(id)) reqIds.add(id); }); } catch (e) {}

const reqQty = {};
try { Object.assign(reqQty, JSON.parse(localStorage.getItem('uf_cart_qty') || '{}')); } catch (e) {}
const qtyOf = id => Math.max(1, Math.min(99, parseInt(reqQty[id], 10) || 1));
function persistCart() {
  Object.keys(reqQty).forEach(id => { if (!reqIds.has(id)) delete reqQty[id]; });
  try { localStorage.setItem('uf_cart', JSON.stringify([...reqIds])); localStorage.setItem('uf_cart_qty', JSON.stringify(reqQty)); } catch (e) {}
}
function setQty(id, n) {
  if (n < 1) { reqIds.delete(id); } else { reqQty[id] = Math.min(99, n); }
  persistCart(); syncRequestUI();
}
/* список для заявки: то, что лежит в корзине, с количеством */
function cartLines() {
  return [...reqIds].map(id => { const p = productById(id); return { id, name: p.name, cat: p.cat, qty: qtyOf(id) }; });
}
function cartText() {
  return cartLines().map(l => l.name + ' × ' + l.qty).join('\n');
}
function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}
// бейдж в шапке считает модели, поэтому и тут сначала модели, потом штуки
function cartCountLabel() {
  const m = reqIds.size, n = cartLines().reduce((s, l) => s + l.qty, 0);
  const lang = curLang();
  if (lang === 'ru') return m + ' ' + plural(m, 'модель', 'модели', 'моделей') + (n > m ? ', ' + n + ' шт.' : '');
  const k = 'cnt.model.' + new Intl.PluralRules(lang).select(m);
  return m + ' ' + (t(k) !== k ? t(k) : t('cnt.model.other')) + (n > m ? ', ' + n + ' ' + t('cnt.pcs') : '');
}
function toggleRequest(id) {
  reqIds.has(id) ? reqIds.delete(id) : reqIds.add(id);
  persistCart();
  syncRequestUI();
}
function addRequest(id) {
  if (!reqIds.has(id)) { reqIds.add(id); persistCart(); syncRequestUI(); }
}
function syncAddButtons() {
  document.querySelectorAll('.p-add').forEach(b => {
    const on = reqIds.has(b.dataset.add);
    b.classList.toggle('added', on);
    b.textContent = on ? '✓' : '+';
    const pr = productById(b.dataset.add);
    b.setAttribute('aria-label', t(on ? 'p.del.aria' : 'p.add.aria') + (pr ? ': ' + trName(pr.name) : ''));
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  document.querySelectorAll('[data-req]').forEach(b => {
    const on = reqIds.has(b.dataset.req);
    b.classList.toggle('added', on);
    b.textContent = on ? t('p.in_request') : t('p.request');
  });
}
function syncRequestUI() {
  syncAddButtons();
  const reqCountIcon = document.getElementById('reqCountIcon');
  if (reqCountIcon) {
    reqCountIcon.hidden = reqIds.size === 0;
    reqCountIcon.textContent = reqIds.size;
  }
  const reqChips = document.getElementById('reqChips');
  if (reqChips) {
    reqChips.innerHTML = [...reqIds].map(id => {
      const p = productById(id);
      const q = qtyOf(id);
      return `<button type="button" class="chip" data-del="${p.id}">${escapeHtml(trName(p.name))}${q > 1 ? ' × ' + q : ''}<span>✕</span></button>`;
    }).join('');
    const prev = document.getElementById('reqCartPreview');
    if (prev) prev.hidden = reqIds.size === 0;
  }
  renderCart();
}
// плашка модели в форме: клик убирает её из корзины
document.addEventListener('click', e => {
  const chip = e.target.closest('#reqChips [data-del]');
  if (chip) toggleRequest(chip.dataset.del);
});

/* ---------- cart drawer ---------- */
const cartEl = document.getElementById('cart');
const cartOverlay = document.getElementById('cartOverlay');
const cartList = document.getElementById('cartList');

function renderCart() {
  if (!cartList) return;
  const empty = reqIds.size === 0;
  if (cartEl) cartEl.classList.toggle('is-empty', empty);
  const cnt = document.getElementById('cartCount');
  if (cnt) cnt.textContent = empty ? '' : cartCountLabel();
  if (empty) {
    cartList.innerHTML = `<div class="cart-empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><rect x="3" y="11" width="18" height="6" rx="1.5"/><path d="M4 17v1.5M20 17v1.5"/></svg>
      <h4>${t('cart.empty_t')}</h4>
      <p>${t('cart.empty')}</p>
      <a class="btn btn-line on-white" href="catalog${HX}">${t('cart.to_catalog')}</a>
    </div>`;
    return;
  }
  cartList.innerHTML = [...reqIds].map(id => {
    const p = productById(id);
    const nm = escapeHtml(trName(p.name)), q = qtyOf(id);
    const thumb = p.img
      ? `<img src="${p.img}" alt="${nm}">`
      : `<div class="cart-item-ph">${catIcon(p.cat)}</div>`;
    return `<div class="cart-item">
      <a class="cart-item-img" href="${prodHref(p)}">${thumb}</a>
      <div class="cart-item-main">
        <a class="cart-item-name" href="${prodHref(p)}">${nm}</a>
        <div class="cart-item-cat">${escapeHtml(catLabel(p.cat))}</div>
        <div class="cart-item-row">
          <div class="qty" role="group" aria-label="${escapeHtml(t('cart.qty'))}">
            <button type="button" data-qty="${p.id}" data-d="-1" aria-label="${escapeHtml(t('cart.minus'))}"${q <= 1 ? ' disabled' : ''}>−</button>
            <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" value="${q}" data-qin="${p.id}" aria-label="${escapeHtml(t('cart.qty') + ': ' + trName(p.name))}">
            <button type="button" data-qty="${p.id}" data-d="1" aria-label="${escapeHtml(t('cart.plus'))}">+</button>
          </div>
          <button type="button" class="cart-item-del" data-del="${p.id}" aria-label="${escapeHtml(t('p.del.aria') + ': ' + trName(p.name))}">${t('cart.remove')}</button>
        </div>
      </div>
    </div>`;
  }).join('');
}
function openCart() {
  if (!cartEl) return;
  renderCart();
  cartOverlay.hidden = false;
  requestAnimationFrame(() => {
    cartOverlay.classList.add('show');
    cartEl.classList.add('open');
    cartEl.setAttribute('aria-hidden', 'false');
    const x = document.getElementById('cartClose');
    if (x) x.focus();
  });
  document.body.style.overflow = 'hidden';
}
function closeCart() {
  if (!cartEl) return;
  cartOverlay.classList.remove('show');
  cartEl.classList.remove('open');
  const back = cartEl.contains(document.activeElement);
  cartEl.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (back) { const b = document.getElementById('cartBtn'); if (b) b.focus(); }
  setTimeout(() => { cartOverlay.hidden = true; }, 320);
}
if (cartEl) {
  const cartBtn = document.getElementById('cartBtn');
  if (cartBtn) cartBtn.addEventListener('click', openCart);
  document.getElementById('cartClose').addEventListener('click', closeCart);
  cartOverlay.addEventListener('click', closeCart);
  cartList.addEventListener('click', e => {
    const qb = e.target.closest('[data-qty]');
    if (qb) { setQty(qb.dataset.qty, Math.max(1, qtyOf(qb.dataset.qty) + Number(qb.dataset.d))); return; }
    const del = e.target.closest('[data-del]');
    if (del) removeWithUndo(del.dataset.del);
  });
  // число можно вписать руками: 60 стульев не надо набирать плюсом
  cartList.addEventListener('change', e => {
    const inp = e.target.closest('[data-qin]');
    if (!inp) return;
    const n = parseInt(inp.value.replace(/\D/g, ''), 10);
    setQty(inp.dataset.qin, Math.max(1, Math.min(99, n || 1)));
  });
  cartList.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('[data-qin]')) e.target.blur(); });
  cartList.addEventListener('focusin', e => { if (e.target.closest('[data-qin]')) e.target.select(); });
  document.getElementById('cartCheckout').addEventListener('click', () => {
    closeCart();
    if (REQUEST_URL.startsWith('#')) {
      const target = document.querySelector(REQUEST_URL);
      if (target) { target.scrollIntoView({ behavior: 'smooth' }); return; }
    }
    location.href = REQUEST_URL;
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCart(); });
}

/* ---------- рендер карточек товара (каталог, витрины, «похожие модели») ---------- */
function productCard(p, opt = {}) {
  const studio = opt.studio || !p.life;
  const photo = studio ? p.img : p.life;
  const teak = Object.values(p.specs).some(v => /тик/i.test(v));
  const tags = [
    `<span class="p-tag">${t(p.env === 'outdoor' ? 'tag.outdoor' : 'tag.indoor')}</span>`,
    `<span class="p-tag">${t('tag.custom')}</span>`,
    p.fabric ? `<span class="p-tag">${t('tag.fabric')}</span>` : ''
  ].join('');
  return `
  <article class="product" data-id="${p.id}">
    <a class="p-media${photo && studio ? ' is-studio-bg' : ''}" href="${prodHref(p)}" aria-label="${escapeHtml(trName(p.name))}">
      ${photo
        ? `<img class="p-photo${studio ? ' is-studio' : ''}${p.cat === 'textile' ? ' is-small' : ''}" src="${photo}" alt="${escapeHtml(trName(p.name))}" loading="${opt.eager ? 'eager' : 'lazy'}"${opt.first ? ' fetchpriority="high"' : ''}>`
        : photoPlaceholder(p.cat)}
      ${teak ? `<span class="p-badge">${escapeHtml(t('badge.teak'))}</span>` : ''}
      <button class="p-add" data-add="${p.id}" type="button">+</button>
    </a>
    <div class="p-meta">
      <div class="p-cat-row"><span class="p-cat">${escapeHtml(catLabel(p.cat))}</span></div>
      <h3 class="p-name"><a href="${prodHref(p)}">${escapeHtml(trName(p.name))}</a></h3>
      <p class="p-dims">${escapeHtml(trDims(p.dims))}</p>
      <div class="p-tags">${tags}</div>
      <div class="p-foot">
        <span class="p-price">${t('p.price')}</span>
        <a class="p-link" href="${prodHref(p)}">${t('p.more')}</a>
      </div>
    </div>
  </article>`;
}
function renderProductsInto(el, list, opt) {
  // первый ряд каталога виден сразу: без ленивой загрузки
  el.innerHTML = list.map((p, i) => productCard(p, { ...opt, eager: i < ((opt && opt.eager) || 0), first: i === 0 && (opt && opt.eager) })).join('');
  syncAddButtons();
}
let toastT;
let toastUndo = null;
function cartToast(on, undo) {
  let el = document.getElementById('cartToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cartToast'; el.className = 'cart-toast'; el.setAttribute('role', 'status');
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      el.classList.remove('show');
      if (b.dataset.undo && toastUndo) { toastUndo(); toastUndo = null; } else openCart();
    });
  }
  toastUndo = undo || null;
  el.innerHTML = undo
    ? `<span>${t('cart.removed')}</span><button type="button" data-undo="1">${t('cart.undo')}</button>`
    : `<span>${t(on ? 'cart.added' : 'cart.removed')}: ${reqIds.size}</span><button type="button">${t('cart.open')}</button>`;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 4000);
}
document.addEventListener('click', e => {
  const add = e.target.closest('.p-add');
  if (add) {
    e.preventDefault(); e.stopPropagation();
    if (reqIds.has(add.dataset.add)) removeWithUndo(add.dataset.add);
    else { toggleRequest(add.dataset.add); cartToast(true); }
  }
});
// убрали по ошибке: модель возвращается вместе с количеством и на прежнее место
function removeWithUndo(id) {
  const order = [...reqIds], q = qtyOf(id);
  reqIds.delete(id); persistCart(); syncRequestUI();
  cartToast(false, () => {
    const rest = [...reqIds]; reqIds.clear();
    order.forEach(x => { if (x === id || rest.includes(x)) reqIds.add(x); });
    rest.forEach(x => reqIds.add(x));
    reqQty[id] = q; persistCart(); syncRequestUI();
  });
}

/* ---------- scroll progress ---------- */
const bar = document.getElementById('scrollBar');
if (bar) {
  let scrollTicking = false;
  addEventListener('scroll', () => {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
      scrollTicking = false;
    });
  }, { passive: true });
}

/* ---------- reveal on scroll ----------
   Блоки секций (кроме хиро) плавно поднимаются при прокрутке. Что уже на экране
   при загрузке, не прячем; элементы со своим transform не трогаем. */
if (!QA && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  const vh = window.innerHeight;
  document.querySelectorAll('section.section > .container, section.band > .container').forEach(box => {
    let i = 0;
    [...box.children].forEach(el => {
      if (el.getBoundingClientRect().top < vh || getComputedStyle(el).transform !== 'none') return;
      el.classList.add('reveal');
      el.style.transitionDelay = Math.min(i++, 3) * 80 + 'ms';
      io.observe(el);
    });
  });
  document.documentElement.classList.add('rv');
}

/* ---------- burger ---------- */
const burger = document.getElementById('burger');
const nav = document.getElementById('nav');
const siteHeader = document.querySelector('.site-header');
function closeNav() {
  burger.classList.remove('open');
  burger.setAttribute('aria-expanded', 'false');
  nav.classList.remove('open');
  document.body.style.overflow = '';
  if (window.__uf_syncHeaderTransparency) window.__uf_syncHeaderTransparency();
}
if (burger && nav) {
  burger.addEventListener('click', () => {
    const opening = !nav.classList.contains('open');
    burger.classList.toggle('open', opening);
    burger.setAttribute('aria-expanded', String(opening));
    nav.classList.toggle('open', opening);
    if (opening) {
      /* хедер всегда сплошной, пока меню открыто — прозрачность поверх hero тут неуместна */
      if (siteHeader) siteHeader.classList.remove('is-transparent');
      document.body.style.overflow = 'hidden';
    } else {
      closeNav();
    }
  });
  nav.addEventListener('click', e => { if (e.target.closest('a')) closeNav(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { closeNav(); burger.focus(); } });
}

/* подсветка текущего раздела в меню */
(function markActiveNav() {
  // на домене nginx отдаёт адреса без .html, поэтому сравниваем имена без него
  const name = p => p.split('/').pop().replace(/\.html$/, '') || 'index';
  const page = name(location.pathname);
  document.querySelectorAll('.nav a').forEach(a => {
    const href = (a.getAttribute('href') || '').split(/[#?]/)[0];
    if (href && name(href) === page) a.classList.add('is-here');
  });
})();

/* ---------- spotlight on product cards ---------- */
document.addEventListener('mousemove', e => {
  const card = e.target.closest && e.target.closest('.product');
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
  card.style.setProperty('--my', (e.clientY - r.top) + 'px');
}, { passive: true });

/* ---------- кастомный дропдаун: оборачивает нативный <select>, держит его в синхроне ---------- */
function buildCustomSelect(select) {
  if (select.closest('.csel')) return;
  const wrap = document.createElement('div');
  wrap.className = 'csel';
  select.parentNode.insertBefore(wrap, select);
  select.classList.add('csel-native');
  wrap.appendChild(select);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'csel-btn';
  btn.innerHTML = `<span class="csel-label"></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>`;
  wrap.appendChild(btn);

  const searchable = select.hasAttribute('data-search');
  const list = document.createElement(searchable ? 'div' : 'ul');
  list.className = 'csel-list';
  wrap.appendChild(list);
  let opts = list, search = null;
  if (searchable) {
    list.classList.add('has-search');
    search = document.createElement('input');
    search.type = 'text'; search.className = 'csel-search'; search.autocomplete = 'off'; search.spellcheck = false;
    opts = document.createElement('ul');
    opts.className = 'csel-opts';
    list.append(search, opts);
  }

  function render() {
    opts.innerHTML = '';
    [...select.options].forEach((o, i) => {
      const li = document.createElement('li');
      li.className = 'csel-opt' + (i === select.selectedIndex ? ' is-sel' : '');
      li.textContent = o.dataset.label || o.textContent;
      li.dataset.i = i;
      if (o.dataset.search) li.dataset.search = o.dataset.search;
      opts.appendChild(li);
    });
    const sel = select.options[select.selectedIndex];
    btn.querySelector('.csel-label').textContent = sel ? sel.textContent : '';
    if (search) { search.placeholder = t('f.cc.search'); search.setAttribute('aria-label', search.placeholder); }
  }
  render();
  wrap._render = render;
  const filter = () => {
    const q = search.value.trim().toLowerCase().replace(/^\+/, '');
    [...opts.children].forEach(li => { li.hidden = !!q && (li.dataset.search || li.textContent.toLowerCase()).indexOf(q) < 0; });
    opts.scrollTop = 0;
  };
  const pick = li => {
    select.selectedIndex = +li.dataset.i;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    render();
    wrap.classList.remove('open');
  };

  btn.addEventListener('click', () => {
    document.querySelectorAll('.csel.open').forEach(o => { if (o !== wrap) o.classList.remove('open'); });
    wrap.classList.toggle('open');
    if (search && wrap.classList.contains('open')) {
      search.value = ''; filter();
      const cur = opts.querySelector('.is-sel'); if (cur) opts.scrollTop = cur.offsetTop - 48;
      setTimeout(() => search.focus(), 0);
    }
  });
  if (search) {
    search.addEventListener('input', filter);
    search.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); const li = [...opts.children].find(x => !x.hidden); if (li) { pick(li); btn.focus(); } }
    });
  }
  list.addEventListener('click', e => {
    const li = e.target.closest('.csel-opt');
    if (li) pick(li);
  });
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) wrap.classList.remove('open'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') wrap.classList.remove('open'); });
}
/* модели в заявке на кастомизацию: из каталога, названия на языке страницы */
function fillModelSelect() {
  const s = document.getElementById('fModel');
  if (!s) return;
  const v = s.value;
  s.querySelectorAll('option[data-id]').forEach(o => o.remove());
  (window.PRODUCTS || []).forEach(p => { const o = document.createElement('option'); o.value = p.id; o.dataset.id = p.id; o.textContent = trName(p.name); s.appendChild(o); });
  s.value = v;
}
fillModelSelect();
/* код страны: все страны по алфавиту на языке страницы, по умолчанию Индонезия */
function fillCountrySelect() {
  const s = document.getElementById('fCc'), rows = window.UF_COUNTRIES;
  if (!s || !rows) return;
  // RU и EN названия из таблицы, остальные языки браузер называет сам
  const lg = curLang(), k = lg === 'ru' ? 1 : 2;
  let dn = null;
  if (lg !== 'ru' && lg !== 'en') try { dn = new Intl.DisplayNames([lg], { type: 'region' }); } catch (e) {}
  const nm = r => { if (dn) try { return dn.of(r[0]) || r[k]; } catch (e) {} return r[k]; };
  const prev = s.selectedOptions[0] ? s.selectedOptions[0].dataset.iso : 'ID';
  s.innerHTML = '';
  rows.slice().sort((a, b) => nm(a).localeCompare(nm(b), lg)).forEach(r => {
    const o = document.createElement('option');
    o.value = r[3]; o.textContent = r[0] + ' +' + r[3];
    o.dataset.iso = r[0]; o.dataset.format = r[4] || '';
    o.dataset.label = nm(r) + ' +' + r[3];
    o.dataset.search = (r[1] + ' ' + r[2] + ' ' + r[0] + ' ' + r[3]).toLowerCase();
    o.selected = r[0] === prev;
    o.defaultSelected = r[0] === 'ID'; // после сброса формы снова Индонезия, а не первая страна списка
    s.appendChild(o);
  });
}
fillCountrySelect();
/* номер разбивается на группы по маске выбранной страны */
(function phoneMask() {
  const cc = document.getElementById('fCc'), tel = document.getElementById('fPhone');
  if (!cc || !tel) return;
  const fmt = () => {
    const d = tel.value.replace(/\D+/g, ''), o = cc.selectedOptions[0], p = o && o.dataset.format;
    if (!p) { tel.value = d; return; }
    const out = []; let i = 0;
    p.split('-').map(Number).forEach(g => { if (i < d.length) { out.push(d.slice(i, i + g)); i += g; } });
    if (i < d.length) out.push(d.slice(i));
    tel.value = out.join(' ');
  };
  tel.addEventListener('input', fmt);
  cc.addEventListener('change', fmt);
})();
function initCustomSelects() { document.querySelectorAll('.filters select, .form select').forEach(buildCustomSelect); }
function refreshCustomSelectLabels() { document.querySelectorAll('.csel').forEach(w => w._render && w._render()); }
initCustomSelects();


/* ---------- кастомная кнопка загрузки файла: браузер не переводит "Выбрать файлы" по lang сайта ---------- */
function refreshFileLabel() {
  const input = document.getElementById('fFile');
  const label = document.getElementById('fFileName');
  if (!input || !label) return;
  const n = input.files ? input.files.length : 0;
  label.textContent = n === 0 ? t('f.file_none') : n === 1 ? t('f.file_one') : t('f.file_many').replace('{n}', n);
}
document.getElementById('fFile') && document.getElementById('fFile').addEventListener('change', refreshFileLabel);
refreshFileLabel();

/* ---------- язык: у каждого свой адрес, выбор в куки ---------- */
window.__uf_onLangChange = function () {
  syncRequestUI();
  fillModelSelect();
  fillCountrySelect();
  refreshCustomSelectLabels();
  refreshFileLabel();
  if (window.__uf_onLangChangePage) window.__uf_onLangChangePage();
  fitBento();
  requestAnimationFrame(fitLeaders);
  initDots();
  rebuildDots();
};
(function langMenu() {
  const dd = document.querySelector('.lang-dd');
  if (!dd) return;
  const btn = dd.querySelector('.lang-dd-btn'), list = dd.querySelector('.lang-dd-list');
  const links = [...list.querySelectorAll('a')];
  const open = (on, kbd) => {
    btn.setAttribute('aria-expanded', on ? 'true' : 'false'); list.hidden = !on;
    if (on && kbd) (list.querySelector('[aria-current]') || links[0]).focus();
  };
  // фокус в список только с клавиатуры, иначе после клика мышью висит обводка
  btn.addEventListener('click', e => open(list.hidden, e.detail === 0));
  document.addEventListener('click', e => { if (!list.hidden && !dd.contains(e.target)) open(false); });
  dd.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !list.hidden) { open(false); btn.focus(); return; }
    if (e.key === 'ArrowDown' && list.hidden && e.target === btn) { e.preventDefault(); open(true, true); return; }
    const i = links.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); links[(i + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length].focus(); }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); links[e.key === 'Home' ? 0 : links.length - 1].focus(); }
  });
  // выбор запоминаем на год, параметры адреса и якорь переносим на ту же страницу другого языка
  list.addEventListener('click', e => {
    const a = e.target.closest('a[hreflang]');
    if (!a) return;
    document.cookie = 'uf_lang=' + a.hreflang + '; path=/; max-age=31536000; SameSite=Lax';
    const q = location.search.replace(/([?&])lang=[a-z]{2}(&|$)/, '$1').replace(/[?&]$/, '');
    a.href = a.href.split(/[?#]/)[0] + q + location.hash;
  });
})();
window.setLang(document.documentElement.lang || 'en');
syncRequestUI();

/* ---------- куки: язык и корзина нужны всегда, метку рекламной ссылки храним только с согласия ---------- */
const consentOf = () => (document.cookie.match(/(?:^|; )uf_consent=(all|min)/) || [])[1] || '';
const utmNow = (() => {
  const q = new URLSearchParams(location.search), u = {};
  ['utm_campaign', 'utm_content'].forEach(k => { if (q.get(k)) u[k] = q.get(k); });
  return u;
})();
function keepUtm() {
  try {
    if (consentOf() !== 'all') sessionStorage.removeItem('uf_utm');
    else if (Object.keys(utmNow).length) sessionStorage.setItem('uf_utm', JSON.stringify(utmNow));
  } catch (e) {}
}
keepUtm();
(function cookieBar() {
  let bar = null;
  const show = () => {
    if (bar) return;
    bar = document.createElement('section');
    bar.className = 'ck-bar';
    bar.setAttribute('aria-label', t('ck.aria'));
    // ссылка относительная: из /ru/ ведёт на русский документ
    bar.innerHTML = `<p>${glueShort(t('ck.text'))} <a href="consent${HX}#cookies">${t('ck.more')}</a></p>
      <div class="ck-btns"><button type="button" class="ck-btn" data-v="all">${t('ck.ok')}</button><button type="button" class="ck-btn" data-v="min">${t('ck.min')}</button></div>`;
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      document.cookie = 'uf_consent=' + b.dataset.v + '; path=/; max-age=15552000; SameSite=Lax';
      keepUtm();
      bar.remove(); bar = null;
    });
    document.body.prepend(bar);
  };
  document.querySelectorAll('.footer-legal').forEach(f => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ck-open'; b.textContent = t('ft.cookies');
    b.addEventListener('click', show);
    f.appendChild(b);
  });
  if (!consentOf()) show();
})();

/* ---------- форма заявки (index + contacts) ---------- */
const form = document.getElementById('leadForm');
if (form) {
  const setErr = (f, bad) => {
    f.classList.toggle('err', bad);
    f.setAttribute('aria-invalid', bad ? 'true' : 'false');
    const msg = document.getElementById(f.id + 'Err');
    if (msg) msg.hidden = !bad;
  };
  /* ошибка гаснет, как только поле поправили */
  form.addEventListener('input', e => { if (e.target.classList.contains('err') && (e.target.type === 'checkbox' ? e.target.checked : e.target.value.trim())) setErr(e.target, false); });
  form.addEventListener('change', e => { if (e.target.type === 'checkbox' && e.target.checked) setErr(e.target, false); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('fName');
    const phone = document.getElementById('fPhone');
    const agree = document.getElementById('fAgree');
    const bad = [];
    { const b = !name.value.trim(); setErr(name, b); if (b) bad.push(name); }
    {
      const v = phone.value.trim();
      const ok = v.replace(/\D/g, '').length >= 6;
      const msg = document.getElementById('fPhoneErr');
      if (msg) msg.textContent = t(v ? 'f.err.phone2' : 'f.err.phone');
      setErr(phone, !ok); if (!ok) bad.push(phone);
    }
    setErr(agree, !agree.checked); if (!agree.checked) bad.push(agree);
    if (bad.length) { bad[0].focus(); return; }
    if (sending) return;
    const btn = form.querySelector('.btn-submit');
    const fd = buildLead();
    // запрос на кастомизацию корзину не забирает, поэтому и не чистит её
    const n = form.querySelector('[name="kind"][value="custom"]') ? 0 : cartLines().length;
    sending = true; btn.disabled = true; btn.textContent = t('f.sending'); sendErr.hidden = true;
    fetch(LEAD_URL, { method: 'POST', body: fd })
      .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok || !j.ok) throw new Error(j.error || r.status); }))
      .then(() => showFormOk(n))
      .catch(() => { sendErr.hidden = false; })
      .finally(() => { sending = false; btn.disabled = false; btn.textContent = t('f.submit'); });
  });
  const LEAD_URL = 'https://unitdeveloper.com/wp-json/unit/v1/furniture-lead';
  let sending = false;
  const sendErr = document.createElement('p');
  sendErr.className = 'f-send-err'; sendErr.setAttribute('role', 'alert'); sendErr.hidden = true;
  sendErr.dataset.i18n = 'f.err.send'; sendErr.textContent = t('f.err.send');
  form.querySelector('.btn-submit').after(sendErr);
  // ловушка для ботов: человек её не видит и не заполняет
  const trap = document.createElement('input');
  trap.type = 'text'; trap.name = 'website'; trap.tabIndex = -1; trap.autocomplete = 'off';
  // в обёртке: правила полей формы растягивают сам input на всю ширину
  const trapBox = document.createElement('div');
  trapBox.className = 'vh'; trapBox.setAttribute('aria-hidden', 'true');
  trapBox.appendChild(trap); form.appendChild(trapBox);
  // в группу заявка уходит по-русски, на каком бы языке ни заполняли
  const ru = el => { const k = el && el.dataset.i18n; return (k && window.I18N && window.I18N.ru[k]) || (el ? el.textContent.trim() : ''); };
  const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  function buildLead() {
    const fd = new FormData();
    const custom = !!form.querySelector('[name="kind"][value="custom"]');
    const cc = document.getElementById('fCc');
    fd.append('kind', custom ? 'custom' : 'order');
    fd.append('name', val('fName'));
    fd.append('phone', (cc ? '+' + cc.value + ' ' : '') + val('fPhone'));
    fd.append('message', val('fMsg') || (form.querySelector('textarea') ? form.querySelector('textarea').value.trim() : ''));
    fd.append('lang', (document.documentElement.lang || 'en').toUpperCase());
    fd.append('website', trap.value);
    const q = new URLSearchParams(location.search);
    let utm = {};
    try { utm = JSON.parse(sessionStorage.getItem('uf_utm') || '{}'); } catch (e) {}
    ['utm_campaign', 'utm_content'].forEach(k => fd.append(k, consentOf() === 'all' ? q.get(k) || utm[k] || '' : ''));
    if (custom) {
      const idea = (form.querySelector('[name="base"]:checked') || {}).value === 'idea';
      const m = document.getElementById('fModel');
      fd.append('base', idea ? 'Своя идея по референсу' : 'Модель: ' + (m && m.value ? m.options[m.selectedIndex].textContent.trim() : 'не выбрана'));
      fd.append('changes', [...form.querySelectorAll('[name="change"]:checked')].map(c => ru(c.parentElement.querySelector('[data-i18n]'))).join(', '));
      const d = ['length', 'width', 'height'].map(k => { const el = form.querySelector('[name="' + k + '"]'); return el ? el.value.trim() : ''; });
      fd.append('dims', d.some(Boolean) ? d.map(x => x || '?').join(' × ') : '');
      fd.append('link', (form.querySelector('[name="link"]') || {}).value || '');
      const files = document.getElementById('fFile');
      if (files) [...files.files].slice(0, 5).forEach(f => fd.append('file[]', f, f.name));
    } else {
      fd.append('items', cartText());
    }
    return fd;
  }
  // после заявки форма пустая, корзина чистая, а на её месте понятный экран «что дальше»
  function showFormOk(n) {
    let ok = document.getElementById('formOk');
    if (!ok) {
      ok = document.createElement('div');
      ok.id = 'formOk'; ok.className = 'form-ok'; ok.tabIndex = -1; ok.setAttribute('role', 'status');
      form.after(ok);
      ok.addEventListener('click', e => {
        if (!e.target.closest('[data-again]')) return;
        ok.hidden = true; form.hidden = false;
        const first = form.querySelector('input:not([type=hidden]):not([type=radio]):not([type=checkbox])'); if (first) first.focus();
      });
    }
    ok.innerHTML = `<h3>${t('f.ok.t')}</h3><p>${t(n ? 'f.ok.items' : 'f.ok.p')}</p>
      <div class="form-ok-actions"><a class="btn btn-blue" href="catalog${HX}">${t('f.ok.catalog')}</a><button type="button" class="btn btn-line on-white" data-again="1">${t('f.ok.again')}</button></div>`;
    form.reset();
    form.querySelectorAll('.err').forEach(x => setErr(x, false));
    refreshCustomSelectLabels();
    form.querySelectorAll('[name="base"]:checked').forEach(r => r.dispatchEvent(new Event('change', { bubbles: true })));
    if (n) { reqIds.clear(); persistCart(); syncRequestUI(); }
    form.hidden = true; ok.hidden = false;
    ok.scrollIntoView({ block: 'center', behavior: 'instant' });
    ok.focus({ preventScroll: true });
  }
}

/* заявка на кастомизацию: модель или своя идея, модель из ссылки товара, карточки объектов на этой же странице */
(() => {
  const f = document.querySelector('.cz-form');
  if (!f) return;
  const field = document.getElementById('czModelField'), note = document.getElementById('czIdeaNote'), sel = document.getElementById('fModel');
  const sync = () => {
    const idea = f.querySelector('[name="base"]:checked').value === 'idea';
    field.hidden = idea; note.hidden = !idea;
    if (idea) { sel.value = ''; const w = sel.closest('.csel'); if (w && w._render) w._render(); }
  };
  f.querySelectorAll('[name="base"]').forEach(r => r.addEventListener('change', sync));
  const m = new URLSearchParams(location.search).get('model');
  if (m && sel.querySelector('option[value="' + m + '"]')) { sel.value = m; const w = sel.closest('.csel'); if (w && w._render) w._render(); }
  sync();
  document.querySelectorAll('a[href^="customization.html?object="], a[href^="customization?object="]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    document.getElementById('form').scrollIntoView({ behavior: 'smooth' });
  }));
})();

// бенто на телефоне: рядом только плитки с одинаковым числом строк, остальные во всю ширину
/* точки между пунктом и значением: отдельный элемент, а не ::after */
function addLeaders() {
  document.querySelectorAll('.leaders > li, .mt-spec > div').forEach(r => {
    if (r.querySelector(':scope > .ldr')) return;
    const i = document.createElement('i'); i.className = 'ldr'; i.setAttribute('aria-hidden', 'true'); r.appendChild(i);
  });
}
addLeaders();
/* точки тянутся до текста: перенесённое значение ужимаем до самой длинной строки */
// в Telegram и Safari resize летит при каждом сворачивании панели, пересчитываем только при смене ширины
let lastW = innerWidth;
addEventListener('resize', () => { requestAnimationFrame(() => { lastW = innerWidth; }); });
function onWidth(fn) { addEventListener('resize', () => { if (innerWidth !== lastW) fn(); }); }
// высоту экрана фиксируем в px: панель Telegram/Safari при сворачивании не должна менять высоту хиро
const setVh = () => document.documentElement.style.setProperty('--vh', (innerHeight / 100) + 'px');
setVh();
onWidth(setVh);

function fitLeaders() {
  document.querySelectorAll('.leaders > li > b, .mt-spec dd').forEach(b => {
    b.style.width = '';
    const r = document.createRange(); r.selectNodeContents(b);
    let l = Infinity, rt = -Infinity; const tops = new Set();
    for (const x of r.getClientRects()) if (x.width) { l = Math.min(l, x.left); rt = Math.max(rt, x.right); tops.add(Math.round(x.top)); }
    if (tops.size > 1) b.style.width = Math.ceil(rt - l + 1) + 'px';
    // значение прижато вправо, первая строка бывает короче: точки тянем до её начала
    const d = b.parentElement.querySelector(':scope > .ldr');
    if (!d) return;
    d.style.marginRight = '';
    if (tops.size < 2) return;
    const rs = [...r.getClientRects()].filter(x => x.width), top = Math.min(...rs.map(x => x.top));
    const first = Math.min(...rs.filter(x => x.top - top < 2).map(x => x.left));
    const shift = Math.floor(first - b.getBoundingClientRect().left);
    if (shift > 1) d.style.marginRight = -shift + 'px';
  });
}
let fitT;
onWidth(() => { cancelAnimationFrame(fitT); fitT = requestAnimationFrame(fitLeaders); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLeaders);

function fitBento() {
  document.querySelectorAll('.cz-bento').forEach(ul => {
    const tiles = [...ul.querySelectorAll('.cz-tile')];
    tiles.forEach(t => { t.classList.remove('m-full'); t.style.order = ''; });
    ul.querySelectorAll('.cz-photo').forEach(p => { p.style.order = ''; });
    if (!matchMedia('(max-width: 720px)').matches) return;
    const lines = tiles.map(t => { const s = t.lastElementChild; return Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)); });
    // слово длиннее половины ширины (бывает в нидерландском и др.) — такую плитку ставим на всю ширину
    const long = tiles.map(t => [t.lastElementChild, ...t.lastElementChild.children].some(s => s.scrollWidth > s.clientWidth + 1));
    // пару берём ближайшую дальше по списку, порядок меняем через order; фото коллажа остаются первым и последним
    const used = new Set();
    let n = 0;
    tiles.forEach((t, i) => {
      if (used.has(i)) return;
      used.add(i); t.style.order = ++n;
      if (long[i]) { t.classList.add('m-full'); return; }
      const j = tiles.findIndex((u, k) => k > i && !used.has(k) && !long[k] && lines[k] === lines[i]);
      if (j < 0) { t.classList.add('m-full'); return; }
      used.add(j); tiles[j].style.order = ++n;
    });
    const ph = ul.querySelectorAll('.cz-photo');
    if (ph.length) { ph[0].style.order = 0; ph[ph.length - 1].style.order = n + 1; }
  });
}
onWidth(fitBento);
document.fonts && document.fonts.ready.then(fitBento);
fitBento();

/* ---------- направления + ряды моделей (главная, mix.html) ---------- */
const MIX_ROWS = [
  { dir: 1, img: UF_ROOT + 'assets/n/dir-home.jpg', href: 'catalog' + HX, ids: ['sofaAna', 'bed3', 'sofaObs', 'ch7', 'bed1', 'ch8', 'sofaA', 'ch4'] },
  { dir: 2, rev: true, img: UF_ROOT + 'assets/n/dir-outdoor.jpg', href: 'catalog' + HX + '?env=outdoor', ids: ['out4', 'out5', 'out3', 'out1', 'out2', 'pilOut'] },
  { dir: 3, img: UF_ROOT + 'assets/n/dir-commercial.jpg', href: 'catalog' + HX + '?cat=commercial', ids: ['sofaRec', 'ch6', 'ch1', 'ch2', 'ch3', 'ch9', 'ch5'] },
];
const mixCards = (ids, n) => ids.map(productById).filter(Boolean).slice(0, n).map(p => productCard(p, { studio: true })).join('');

/* А: заголовок направления, короткое описание, сетка из 4 моделей */
function renderMixA() {
  const el = document.getElementById('mixRowsA');
  if (!el) return;
  el.innerHTML = MIX_ROWS.map(r => `
    <div class="feat-row">
      <div class="feat-head mixa-head">
        <div>
          <h3>${t('dir.' + r.dir + '.t')}</h3>
          <p>${glueShort(t('dir.' + r.dir + '.p'))}</p>
        </div>
        <a class="feat-more" href="${r.href}">${t('feat.more')}</a>
      </div>
      <div class="products feat-grid">${mixCards(r.ids, 4)}</div>
    </div>`).join('');
}

/* В: карточка категории стоит в ленте среди моделей и листается вместе с ними */
const MIXC_POS = [0, 2, 1];
const MIXC_HREF = { 1: 'catalog' + HX + '?env=indoor' };
const MIXC_GO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg>';
const MIXC_ARR = (cls, d, lbl) => `<button class="mixb-arr ${cls}" type="button" aria-label="${lbl}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="${d}"/></svg></button>`;
/* sep: названия над рядами и линии между рядами; lines: название в карточке, только линии; heads: названия над рядами без линий */
const MIXC_WIDE = matchMedia('(min-width: 721px)');
function renderMixRows(id, mode) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.dataset.mq) { el.dataset.mq = 1; MIXC_WIDE.addEventListener('change', () => { renderMixRows(id, mode); syncAddButtons(); }); }
  el.innerHTML = MIX_ROWS.map((r, k) => {
    const title = t('dir.' + r.dir + '.t');
    const cards = r.ids.map(productById).filter(Boolean).slice(0, 8).map(p => productCard(p, { studio: true }));
    // на телефоне карточка категории всегда первая
    if (mode !== 'bare' || MIXC_WIDE.matches) cards.splice(MIXC_WIDE.matches ? MIXC_POS[k] || 0 : 0, 0, `
        <a class="dir-card mixc-cat" href="${MIXC_HREF[r.dir] || r.href}"${mode === 'lines' ? '' : ` aria-label="${title}"`}>
          <img src="${r.img}" alt="${title}">
          <span class="mixc-go" aria-hidden="true">${MIXC_GO}</span>
          <div class="dir-in">
            ${mode === 'lines' ? `<h3>${title}</h3>` : ''}
            <p>${glueShort(t('dir.' + r.dir + '.p'))}</p>
          </div>
        </a>`);
    return `
    <div class="mixc-row">
      ${mode === 'lines' ? '' : `<h3 class="mixc-sep">${title}</h3>`}
      <div class="mixb-rail mixc-rail">
        <div class="products mixc-track">${cards.join('')}</div>
        ${MIXC_ARR('is-prev', 'M15 5l-7 7 7 7', '←')}
        ${MIXC_ARR('is-next', 'M9 5l7 7-7 7', '→')}
      </div>
    </div>`;
  }).join('');
  el.querySelectorAll('.mixc-rail').forEach(rail => {
    const track = rail.querySelector('.mixc-track');
    track.querySelectorAll('img[loading]').forEach(i => i.removeAttribute('loading'));
    const prev = rail.querySelector('.is-prev'), next = rail.querySelector('.is-next');
    const step = () => { const c = track.querySelector('.product'); return c ? c.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 0) : track.clientWidth; };
    const sync = () => {
      prev.disabled = track.scrollLeft < 4;
      next.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 4;
    };
    prev.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    next.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
    track.addEventListener('scroll', sync, { passive: true });
    sync();
  });
}

/* Б: фото направления + ряд моделей той же высоты, стрелки листают на одну карточку */
const MIXB_WIDE = matchMedia('(min-width: 721px)');
function renderMixB() {
  const el = document.getElementById('mixRowsB');
  if (!el) return;
  if (!el.dataset.mq) { el.dataset.mq = 1; MIXB_WIDE.addEventListener('change', () => { renderMixB(); syncAddButtons(); initDots(); }); }
  // на главной на ПК вариант В (названия над рядами), на телефоне Б
  const wide = el.dataset.wide && MIXB_WIDE.matches;
  el.className = wide ? 'mixc-rows is-' + el.dataset.wide : 'mixb-rows';
  if (wide) return renderMixRows(el.id, el.dataset.wide);
  el.innerHTML = MIX_ROWS.map(r => {
    // в зеркальном ряду лента справа налево: первые карточки у фото, остальные уходят влево
    const rev = r.rev && MIXB_WIDE.matches;
    const ids = rev ? r.ids.slice(0, 3).reverse().concat(r.ids.slice(3)) : r.ids;
    return `
    <div class="mixb-row${rev ? ' is-rev' : ''}">
      <a class="dir-card mixb-photo" href="${r.href}"><span class="tile-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg></span>
        <img src="${r.img}" alt="${t('dir.' + r.dir + '.t')}" loading="lazy">
        <div class="dir-in">
          <h3>${t('dir.' + r.dir + '.t')}</h3>
          <p>${glueShort(t('dir.' + r.dir + '.p'))}</p>
        </div>
      </a>
      <div class="mixb-rail">
        <div class="products mixb-track">${mixCards(ids, 8)}</div>
        <button class="mixb-arr is-prev" type="button" aria-label="←" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 5l-7 7 7 7"/></svg></button>
        <button class="mixb-arr is-next" type="button" aria-label="→"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 5l7 7-7 7"/></svg></button>
      </div>
    </div>`; }).join('');
  el.querySelectorAll('.mixb-rail').forEach(rail => {
    const track = rail.querySelector('.mixb-track');
    track.querySelectorAll('img[loading]').forEach(i => i.removeAttribute('loading'));
    const prev = rail.querySelector('.is-prev'), next = rail.querySelector('.is-next');
    const dir = rail.closest('.is-rev') ? -1 : 1;
    const step = () => { const c = track.querySelector('.product'); return c ? c.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 0) : track.clientWidth; };
    const sync = () => {
      const x = Math.abs(track.scrollLeft);
      (dir > 0 ? prev : next).disabled = x < 4;
      (dir > 0 ? next : prev).disabled = x + track.clientWidth > track.scrollWidth - 4;
    };
    prev.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    next.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
    track.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  });
}


/* ---------- полоса под лентами и на фото-слайдерах: дорожка, по ней едет отрезок ---------- */
function addDots(track, mobOnly) {
  if (!track || track.__dots) return;
  const box = document.createElement('div');
  box.className = 'dots' + (mobOnly ? ' dots-mob' : '');
  track.after(box);
  track.__dots = box;
  // на фото-слайдерах ещё стрелки по бокам, иначе неясно, что кадры листаются
  let arrows = null;
  if (track.classList.contains('sl-track')) {
    const arr = (cls, d, lbl) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sl-arr ' + cls; b.setAttribute('aria-label', lbl); b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="${d}"/></svg>`; return b; };
    arrows = [arr('is-prev', 'M15 5l-7 7 7 7', '←'), arr('is-next', 'M9 5l7 7-7 7', '→')];
    box.after(...arrows);
    arrows.forEach((b, dir) => b.addEventListener('click', e => {
      // слайдер бывает внутри карточки-ссылки: стрелка листает, а не открывает
      e.preventDefault(); e.stopPropagation();
      const x = track.scrollLeft;
      let k = 0;
      stops.forEach((s, i) => { if (Math.abs(s - x) < Math.abs(stops[k] - x)) k = i; });
      track.__goTo(Math.max(0, Math.min(stops.length - 1, k + (dir ? 1 : -1))));
    }));
  }
  let stops = [];
  const measure = () => {
    const tr = track.getBoundingClientRect(), pad = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
    const max = track.scrollWidth - track.clientWidth, out = [];
    if (max < 2) return [0];
    [...track.children].forEach(c => {
      if (!c.getClientRects().length) return;
      const x = Math.max(0, Math.min(max, c.getBoundingClientRect().left - tr.left + track.scrollLeft - pad));
      if (!out.length || x - out[out.length - 1] > 8) out.push(x);
    });
    return out;
  };
  const sync = () => {
    const x = track.scrollLeft;
    let k = 0;
    stops.forEach((s, i) => { if (Math.abs(s - x) < Math.abs(stops[k] - x)) k = i; });
    box.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', i === k ? 'true' : 'false'));
    if (arrows) { arrows[0].disabled = k === 0; arrows[1].disabled = k >= stops.length - 1; }
    if (track.__onSlide) track.__onSlide(k);
  };
  track.__rebuild = () => {
    stops = measure();
    box.hidden = stops.length < 2;
    if (arrows) arrows.forEach(b => { b.hidden = stops.length < 2; });
    box.innerHTML = stops.length < 2 ? '' : stops.map((_, i) => `<button type="button" aria-label="${i + 1} / ${stops.length}"><i></i></button>`).join('');
    sync();
  };
  track.__goTo = i => track.scrollTo({ left: stops[i] || 0, behavior: 'smooth' });
  box.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) track.__goTo([...box.children].indexOf(b));
  });
  let raf = 0;
  track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); }, { passive: true });
  track.__rebuild();
}
/* под рядами моделей в блоке 3 главной вместо точек полоса: дорожка, по ней едет отрезок */
function addBar(track, mobOnly) {
  if (!track || track.__dots) return;
  const box = document.createElement('div');
  box.className = 'sbar' + (mobOnly ? ' sbar-mob' : '');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<span class="sbar-in"><i></i></span>';
  track.after(box);
  track.__dots = box;
  const thumb = box.querySelector('i');
  const max = () => track.scrollWidth - track.clientWidth;
  const rtl = () => getComputedStyle(track).direction === 'rtl';
  const sync = () => {
    const m = max(), part = Math.min(1, track.clientWidth / track.scrollWidth);
    const pos = m > 0 ? Math.min(1, Math.abs(track.scrollLeft) / m) : 0;
    thumb.style.width = (part * 100) + '%';
    thumb.style.left = ((rtl() ? 1 - pos : pos) * (1 - part) * 100) + '%';
  };
  track.__rebuild = () => { box.hidden = max() < 2; sync(); };
  // полосу можно тянуть и тыкать
  const seek = e => {
    const r = box.querySelector('.sbar-in').getBoundingClientRect(), tw = thumb.getBoundingClientRect().width;
    let p = Math.max(0, Math.min(1, (e.clientX - r.left - tw / 2) / Math.max(1, r.width - tw)));
    if (rtl()) p = 1 - p;
    track.scrollTo({ left: (rtl() ? -1 : 1) * p * max() });
  };
  box.addEventListener('pointerdown', e => {
    box.setPointerCapture(e.pointerId);
    track.style.scrollSnapType = 'none';
    seek(e);
  });
  box.addEventListener('pointermove', e => { if (box.hasPointerCapture(e.pointerId)) seek(e); });
  const up = () => { track.style.scrollSnapType = ''; };
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  let raf = 0;
  track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); }, { passive: true });
  track.__rebuild();
}
// var, а не const: initDots зовётся из setLang раньше, чем сюда дойдёт файл
var DOT_TRACKS = [['.sl-track', 0], ['.home .mat-strip', 1], ['.co-grid', 1], ['.home #projGrid', 1], ['.mixb-track', 1], ['.mixc-track', 1]];
function initDots() {
  if (!DOT_TRACKS) return;
  DOT_TRACKS.forEach(([sel, mob]) => document.querySelectorAll(sel).forEach(tr => tr.closest('#featured') ? addBar(tr, 0) : addDots(tr, mob)));
}
function rebuildDots() {
  if (!DOT_TRACKS) return;
  DOT_TRACKS.forEach(([sel]) => document.querySelectorAll(sel).forEach(tr => tr.__rebuild && tr.__rebuild()));
}

/* фото-слайдер из рамки с data-slides="a.jpg|b.jpg": первый кадр уже в разметке, остальные грузим, когда рамка близко */
function initPhotoSliders() {
  document.querySelectorAll('[data-slides]').forEach(box => {
    if (box.querySelector('.sl-track')) return;
    const first = box.querySelector('img');
    if (!first) return;
    const track = document.createElement('div');
    track.className = 'sl-track';
    const slide = img => { const s = document.createElement('div'); s.className = 'sl-slide'; s.appendChild(img); track.appendChild(s); };
    slide(first);
    box.dataset.slides.split('|').filter(Boolean).forEach(src => {
      const im = document.createElement('img');
      im.dataset.src = src; im.alt = first.alt; im.decoding = 'async';
      slide(im);
    });
    box.appendChild(track);
    const load = () => track.querySelectorAll('img[data-src]').forEach(im => { im.src = im.dataset.src; im.removeAttribute('data-src'); });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { load(); io.disconnect(); } }, { rootMargin: '400px' });
      io.observe(box);
    } else load();
  });
}
initPhotoSliders();
window.addEventListener('DOMContentLoaded', initDots);
window.addEventListener('load', rebuildDots);
let dotsTimer = 0;
onWidth(() => { clearTimeout(dotsTimer); dotsTimer = setTimeout(rebuildDots, 150); });

/* ссылка с #якорем: после догрузки фото и шрифтов страница могла уехать, ставим блок на место ещё раз */
if (location.hash.length > 1) {
  let touched = false;
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(ev => window.addEventListener(ev, () => { touched = true; }, { once: true, passive: true }));
  const reAnchor = () => {
    if (touched) return;
    let el = null;
    try { el = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) {}
    if (!el) return;
    const html = document.documentElement, sb = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    el.scrollIntoView({ block: 'start' });
    html.style.scrollBehavior = sb;
  };
  window.addEventListener('load', () => { reAnchor(); setTimeout(reAnchor, 500); });
}
