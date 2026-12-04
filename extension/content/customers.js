// Module Khách hàng trên danh sách đơn (banhang.shopee.vn/portal/sale/order):
//  1) Mỗi đơn thấy trên trang → ghi / cập nhật vào sheet KHACH_HANG (mã đơn, khách, mã gian, ngày, trạng thái, tiền, SP).
//  2) Cạnh tên người mua: nhãn "🆕 Khách mới" hoặc "🔁 N đơn · M huỷ · gian…"; bấm → bảng chi tiết các đơn của khách.
(() => {
  if (window.top !== window || window.__qlspCustomers) return;
  window.__qlspCustomers = true;
  const onList = () => /^\/portal\/sale\/order\/?$/.test(location.pathname);
  const SENT = 'qlsp_kh_sent'; // mã đơn → trạng thái đã gửi (tránh ghi lại khi không đổi)
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const p2 = (n) => String(n).padStart(2, '0');
  const nowText = () => { const d = new Date(); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const isCancel = (st) => /hủy|huỷ/i.test(String(st || ''));
  const isReturn = (st) => /trả hàng|hoàn tiền/i.test(String(st || ''));

  let gian = '';
  let rows = null; // dữ liệu sheet KHACH_HANG
  let sent = {};
  const local = new Map(); // đơn vừa thấy trên trang (chưa kịp có trong sheet)
  chrome.storage.local.get(['tcdd-shop-code', 'maGian', 'dhHoanTextValue', SENT], (st) => {
    gian = String(st['tcdd-shop-code'] || st.maGian || st.dhHoanTextValue || '').trim().toUpperCase();
    sent = st[SENT] || {};
  });
  chrome.storage.onChanged.addListener((c, a) => {
    if (a === 'local' && (c.maGian || c['tcdd-shop-code'])) chrome.storage.local.get(['tcdd-shop-code', 'maGian', 'dhHoanTextValue'], (st) => { gian = String(st['tcdd-shop-code'] || st.maGian || st.dhHoanTextValue || '').trim().toUpperCase(); });
  });

  function loadRows(force) {
    chrome.runtime.sendMessage({ type: 'QLSP_KH_LIST', force }, (r) => {
      void chrome.runtime.lastError;
      if (r && r.ok) { rows = r.rows || []; paintAll(); }
    });
  }

  // ---- Đọc đơn trên trang ----
  function readCard(panel) {
    const card = panel.parentElement;
    if (!card) return null;
    const sn = panel.dataset.orderSn;
    const user = (card.querySelector('.buyer-username') || {}).textContent;
    if (!sn || !user) return null;
    const st = (panel.querySelector('.qlsp-finance-status') || {}).textContent || '';
    const money = ((card.innerText.match(/₫\s?[\d.]+/) || [''])[0]).replace(/[^\d]/g, '');
    const items = [...card.querySelectorAll('.item-name')].map((e) => e.textContent.replace(/^C(?=\S)/, '').trim()).filter(Boolean);
    // SKU khách mua: các dòng "SKU: …" trong khung tài chính của đơn
    const skus = [...new Set([...(panel.innerText || '').matchAll(/SKU:\s*([^\s|]+)/g)].map((x) => x[1]))];
    return { sku: skus.join(', '), sn, orderId: panel.dataset.orderId || '', user: user.trim(), st: st.trim(), money, item: items.join(' | ').slice(0, 200), card };
  }

  // Ngày mua (ngày đặt đơn) từ Shopee: get_one_order → create_time (nhớ trong phiên)
  const buyDate = new Map();
  const cds = () => (document.cookie.match(/SPC_CDS=([^;]+)/) || [])[1] || '';
  const fmt = (ts) => { const d = new Date(ts * 1000); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  function getBuyDate(orderId) {
    if (!orderId) return Promise.resolve('');
    if (!buyDate.has(orderId)) {
      buyDate.set(orderId, fetch(`/api/v3/order/get_one_order?SPC_CDS=${cds()}&SPC_CDS_VER=2&order_id=${encodeURIComponent(orderId)}`, { credentials: 'include' })
        .then((r) => r.json()).then((j) => { const t = j && j.data && (j.data.create_time || (j.data.order_info && j.data.order_info.create_time)); return t ? fmt(t) : ''; })
        .catch(() => ''));
    }
    return buyDate.get(orderId);
  }

  let pending = [], sendTimer = null;
  async function queue(o) {
    if (!gian || !o.st) return;
    if (!local.has(o.sn)) local.set(o.sn, [o.sn, o.user, gian, '', o.st, o.money, o.item, nowText(), o.sku]);
    else local.get(o.sn)[4] = o.st;
    if (sent[o.sn] === o.st + '|' + gian) return;
    sent[o.sn] = o.st + '|' + gian;
    const row = local.get(o.sn);
    if (!row[3]) row[3] = await getBuyDate(o.orderId);
    pending.push(row);
    clearTimeout(sendTimer);
    sendTimer = setTimeout(flush, 3000);
  }
  function flush() {
    const batch = pending.splice(0);
    if (!batch.length) return;
    chrome.runtime.sendMessage({ type: 'QLSP_KH_UPSERT', rows: batch }, (r) => {
      void chrome.runtime.lastError;
      if (r && r.ok) {
        const keys = Object.keys(sent);
        if (keys.length > 5000) keys.slice(0, keys.length - 5000).forEach((k) => delete sent[k]);
        chrome.storage.local.set({ [SENT]: sent });
        loadRows(true);
      } else batch.forEach((b) => delete sent[b[0]]); // lỗi → lần sau gửi lại
    });
  }

  // ---- Nhãn cạnh tên khách ----
  function ordersOf(user) {
    const m = new Map();
    for (const r of rows || []) if (String(r[1] || '') === user) m.set(String(r[0]), r);
    for (const [sn, r] of local) if (r[1] === user) m.set(sn, m.get(sn) ? [...m.get(sn).slice(0, 4), r[4], ...m.get(sn).slice(5)] : r);
    return [...m.values()];
  }
  function paint(o) {
    const info = o.card.querySelector('.buyer-info');
    if (!info) return;
    let b = info.querySelector(':scope > .qlsp-kh');
    if (!b) {
      b = document.createElement('span');
      b.className = 'qlsp-kh';
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openPop(b.dataset.user, b); });
      info.appendChild(b);
    }
    b.dataset.user = o.user;
    if (!rows) { b.textContent = '…'; b.className = 'qlsp-kh'; return; }
    const list = ordersOf(o.user);
    const cancel = list.filter((r) => isCancel(r[4])).length;
    const ret = list.filter((r) => isReturn(r[4])).length;
    const gians = [...new Set(list.map((r) => r[2]).filter(Boolean))];
    let text, cls;
    // Khách mua 1 lần (chỉ có 1 đơn) → Khách mới
    if (list.length <= 1) { text = '🆕 Khách mới'; cls = 'new'; }
    else {
      text = `🔁 ${list.length} đơn${cancel ? ` · ${cancel} huỷ` : ''}${ret ? ` · ${ret} trả` : ''}${gians.length ? ` · ${gians.join(', ')}` : ''}`;
      cls = cancel || ret ? 'bad' : 'old';
    }
    if (b.textContent !== text) b.textContent = text;
    b.className = 'qlsp-kh ' + cls;
    b.title = 'Bấm để xem các đơn của khách này';
  }
  function paintAll() {
    if (!onList()) return;
    document.querySelectorAll('.qlsp-order-finance').forEach((p) => {
      const o = readCard(p);
      if (!o) return;
      queue(o);
      paint(o);
    });
  }

  // ---- Bảng chi tiết ----
  function closePop() { document.getElementById('qlsp-kh-pop')?.remove(); }
  function openPop(user, anchor) {
    closePop();
    const list = ordersOf(user).sort((a, b) => String(b[3]).split(' ')[0].split('/').reverse().join('').localeCompare(String(a[3]).split(' ')[0].split('/').reverse().join('')));
    const pop = document.createElement('div');
    pop.id = 'qlsp-kh-pop';
    const cancel = list.filter((r) => isCancel(r[4])).length;
    pop.innerHTML = `<div class="h"><b>👤 ${esc(user)}</b> <span>${list.length} đơn · ${cancel} huỷ</span><button class="x" title="Đóng">✕</button></div>
      <div class="t"><table><thead><tr><th>Ngày mua</th><th>Mã đơn</th><th>Gian</th><th>Sản phẩm</th><th>SKU</th><th>Tiền</th><th>Trạng thái</th></tr></thead><tbody>
      ${list.map((r) => `<tr class="${isCancel(r[4]) ? 'c' : isReturn(r[4]) ? 'r' : ''}"><td>${esc(r[3])}</td><td style="font-family:Consolas,monospace">${esc(r[0])}</td><td>${esc(r[2])}</td><td>${esc(r[6])}</td><td style="font-family:Consolas,monospace">${esc(r[8])}</td><td style="text-align:right">${r[5] ? Number(r[5]).toLocaleString('vi-VN') : ''}</td><td>${esc(r[4])}</td></tr>`).join('')}
      </tbody></table></div>`;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.top = Math.min(r.bottom + 6, innerHeight - 200) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 880)) + 'px';
    pop.querySelector('.x').onclick = closePop;
  }
  document.addEventListener('mousedown', (e) => { const p = document.getElementById('qlsp-kh-pop'); if (p && !p.contains(e.target) && !e.target.closest('.qlsp-kh')) closePop(); }, true);

  const css = document.createElement('style');
  css.textContent = `.qlsp-kh{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:10px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;border:1px solid #cbd5e1;background:#f8fafc;color:#475569}
.qlsp-kh.new{border-color:#86efac;background:#f0fdf4;color:#15803d}.qlsp-kh.old{border-color:#93c5fd;background:#eff6ff;color:#1d4ed8}.qlsp-kh.bad{border-color:#fca5a5;background:#fef2f2;color:#b91c1c}
#qlsp-kh-pop{position:fixed;z-index:99995;width:860px;max-width:calc(100vw - 16px);max-height:60vh;display:flex;flex-direction:column;background:#fff;border:1px solid #e2e8f0;border-radius:8px;box-shadow:0 10px 28px rgba(0,0,0,.2);font:12px/1.4 Arial,sans-serif;color:#1e293b}
#qlsp-kh-pop .h{display:flex;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid #f1f5f9}#qlsp-kh-pop .h span{color:#64748b}#qlsp-kh-pop .x{margin-left:auto;border:0;background:none;cursor:pointer;font-size:14px}
#qlsp-kh-pop .t{overflow:auto}#qlsp-kh-pop table{width:100%;border-collapse:collapse}#qlsp-kh-pop th{position:sticky;top:0;background:#f8fafc;text-align:left;padding:5px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}
#qlsp-kh-pop td{padding:5px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top}#qlsp-kh-pop tr.c td{background:#fef2f2;color:#b91c1c}#qlsp-kh-pop tr.r td{background:#fff7ed;color:#c2410c}`;
  document.documentElement.appendChild(css);

  let t = null;
  const schedule = () => { if (!t) t = setTimeout(() => { t = null; paintAll(); }, 800); };
  new MutationObserver((ms) => { if (ms.every((m) => m.target.closest && m.target.closest('.qlsp-kh,#qlsp-kh-pop'))) return; schedule(); }).observe(document.documentElement, { childList: true, subtree: true });
  loadRows(false);
  setInterval(() => { if (onList()) loadRows(false); }, 120e3);
})();

// Ô "Chọn tất cả" ở hàng tiêu đề danh sách đơn: tích / bỏ tích mọi ô chọn đơn (shopee-qlsp-bulk-checkbox)
(() => {
  if (window.top !== window || window.__qlspCheckAll) return;
  window.__qlspCheckAll = true;
  const boxes = () => [...document.querySelectorAll('input.shopee-qlsp-bulk-checkbox')];
  function sync() {
    const all = document.getElementById('qlsp-check-all');
    if (!all) return;
    const b = boxes();
    const n = b.filter((x) => x.checked).length;
    all.checked = b.length > 0 && n === b.length;
    all.indeterminate = n > 0 && n < b.length;
    const lb = document.getElementById('qlsp-check-all-n');
    const txt = n ? `(${n})` : '';
    if (lb && lb.textContent !== txt) lb.textContent = txt;
  }
  function mount() {
    if (!/^\/portal\/sale\/order\/?$/.test(location.pathname) || document.getElementById('qlsp-check-all')) return;
    const th = [...document.querySelectorAll('div,span,th')].find((e) => e.childElementCount === 0 && e.textContent.trim() === 'Thao tác' && e.getBoundingClientRect().width > 0);
    if (!th || !boxes().length) return;
    const wrap = document.createElement('label');
    wrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-right:12px;cursor:pointer;font-weight:600;color:#ee4d2d;white-space:nowrap';
    wrap.innerHTML = '<input type="checkbox" id="qlsp-check-all" style="transform:scale(1.4);cursor:pointer;margin:0"> Chọn tất cả <span id="qlsp-check-all-n"></span>';
    th.parentNode.insertBefore(wrap, th);
    wrap.querySelector('input').addEventListener('change', (e) => {
      const on = e.target.checked;
      boxes().forEach((x) => { if (x.checked !== on) { x.checked = on; x.dispatchEvent(new Event('change', { bubbles: true })); } });
      sync();
    });
    sync();
  }
  document.addEventListener('change', (e) => { if (e.target.classList && e.target.classList.contains('shopee-qlsp-bulk-checkbox')) sync(); }, true);
  let t = null;
  new MutationObserver(() => { if (!t) t = setTimeout(() => { t = null; mount(); sync(); }, 600); }).observe(document.documentElement, { childList: true, subtree: true });
})();
