// Rẻ Vô Địch (marketing/realtime-bidding): hiện SKU dưới dòng "Mã sản phẩm …".
// Dòng cha = id sản phẩm → SKU cha (hoặc các SKU phân loại); dòng con = id phân loại → SKU phân loại.
// Đọc qua get_product_info (chỉ GET), lưu tạm trong phiên.
(() => {
  if (window.__qlspBidSku) return;
  window.__qlspBidSku = true;
  const ON = () => /\/portal\/marketing\/realtime-bidding/.test(location.pathname);
  const itemName = new Map();
  const items = new Map(); // item_id → {parent, models:[{id,sku,name}]} | Promise
  const models = new Map(); // model_id → sku
  const modelItem = new Map(); // model_id → {id, name}
  const cds = () => (document.cookie.match(/SPC_CDS=([^;]+)/) || [])[1] || '';
  let active = 0;
  const queue = [];
  const pump = () => {
    while (active < 3 && queue.length) {
      const [id, res] = queue.shift();
      active++;
      fetch(`/api/v3/product/get_product_info?product_id=${id}&is_draft=false&SPC_CDS=${cds()}&SPC_CDS_VER=2`, { credentials: 'include' })
        .then((r) => r.json())
        .then((j) => {
          const p = j && j.data && j.data.product_info;
          if (!p) return res(null);
          const ms = (p.model_list || []).map((m) => ({ id: String(m.id), sku: String(m.sku || '').trim(), name: (m.tier_index || []).join('-') }));
          ms.forEach((m) => { models.set(m.id, m.sku); modelItem.set(m.id, { id: String(id), name: String(p.name || '') }); });
          itemName.set(String(id), String(p.name || ''));
          res({ parent: String(p.parent_sku || '').trim(), models: ms });
        })
        .catch(() => res(null))
        .finally(() => { active--; pump(); });
    }
  };
  const getItem = (id) => {
    if (!items.has(id)) items.set(id, new Promise((res) => { queue.push([id, res]); pump(); }));
    return items.get(id);
  };

  // Giá thấp nhất từ DS_SP (bản lưu trên máy + đọc lại sheet ở nền)
  let dsMap = null;
  const toNum = (x) => { const t = String(x || '').trim(); const n = /^\d+([.,]\d{1,2})?$/.test(t) ? Math.round(parseFloat(t.replace(',', '.'))) : Number(t.replace(/[^\d]/g, '')); return n > 0 ? n : 0; };
  function buildDs(rows) {
    if (!Array.isArray(rows) || rows.length < 2) return;
    const h = rows[0].map((x) => String(x || '').normalize('NFC').trim().toLowerCase());
    let id = h.findIndex((x) => x === 'id_sp_ct' || x === 'id_sp' || x === 'sku' || x === 'ma_sku'); if (id < 0) id = 1;
    let g = h.findIndex((x) => x === 'gia_thap_nhat' || x.includes('thap nhat') || x.includes('thấp nhất') || x.includes('gia_min')); if (g < 0) g = 6;
    const m = new Map();
    rows.slice(1).forEach((r) => { const k = String(r[id] || '').trim().toUpperCase(); const p = toNum(r[g]); if (k && p) m.set(k, p); });
    dsMap = m;
    document.querySelectorAll('.qlsp-bsku').forEach((b) => { delete b.dataset.copy; delete b.dataset.sig; });
    if (typeof schedule === 'function') schedule();
  }
  chrome.storage.local.get(['ds_sp_cache_data'], (st) => buildDs(st && st.ds_sp_cache_data));
  try {
    chrome.runtime.sendMessage({ type: 'FETCH_DS_SP' }, (res) => {
      void chrome.runtime.lastError;
      if (res && res.ok && res.values && res.values.length > 1) { chrome.storage.local.set({ ds_sp_cache_data: res.values }); buildDs(res.values); }
    });
  } catch (e) { /* bỏ qua */ }
  function minPrice(sku) {
    if (!dsMap || !sku) return 0;
    const S = String(sku).toUpperCase();
    if (dsMap.has(S)) return dsMap.get(S);
    let best = '', bp = 0;
    for (const [k, p] of dsMap) if (k.length > best.length && S.startsWith(k + '-')) { best = k; bp = p; }
    return bp || dsMap.get(S.slice(0, 14)) || 0;
  }

  const css = document.createElement('style');
  css.textContent = '.qlsp-bsku{margin-top:2px;font-size:12px;color:#1e40af;font-weight:600;cursor:copy}.qlsp-bsku b{display:inline-block;margin-left:4px;padding:0 5px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;font-weight:600;color:#334155;background:#fff;cursor:pointer}.qlsp-bsku b:hover{border-color:#ee4d2d;color:#ee4d2d}.qlsp-bsku em{font-style:normal;display:inline-block;padding:0 5px;border-radius:3px;background:#16a34a;color:#fff;font-size:11px}.qlsp-bsku i{color:#94a3b8;font-weight:400;font-style:normal}';
  document.documentElement.appendChild(css);

  function idEls() {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const m = /Mã sản phẩm\s*(\d{6,})/.exec(n.nodeValue);
      if (m && n.parentElement && !n.parentElement.closest('.qlsp-bsku')) out.push([n.parentElement, m[1]]);
    }
    // Dòng phân loại: "Mã sản phẩm" và số nằm ở 2 ô riêng (TextPair) → số là id phân loại
    document.querySelectorAll('[class*="biddingTextPair"]').forEach((tp) => {
      const v = tp.querySelector('.text-pair-value');
      const m = v && /Mã sản phẩm/.test(tp.textContent) && /^\s*(\d{6,})\s*$/.exec(v.textContent);
      if (m) out.push([tp, m[1]]);
    });
    return out;
  }
  function box(el, id) {
    let b = el.nextElementSibling;
    if (!b || !b.classList.contains('qlsp-bsku') || b.dataset.id !== id) {
      if (b && b.classList.contains('qlsp-bsku')) b.remove();
      b = document.createElement('div');
      b.className = 'qlsp-bsku';
      b.dataset.id = id;
      b.title = 'Bấm để copy SKU';
      b.addEventListener('click', (e) => { if (e.target.closest('b')) return; e.stopPropagation(); navigator.clipboard.writeText(b.dataset.copy || ''); });
      el.after(b);
    }
    return b;
  }
  // sku: 1 mã, hoặc nhiều mã nối " | "; hiện 14 ký tự đầu + giá thấp nhất DS_SP
  const show = (b, sku, item) => {
    const codes = String(sku || '').split(' | ').map((x) => x.trim()).filter(Boolean);
    const sig = codes.join('|') + '#' + codes.map(minPrice).join(',');
    if (b.dataset.sig === sig && b.innerHTML) return;
    b.dataset.sig = sig;
    b.dataset.copy = codes.map((c) => c.slice(0, 14)).join(' ');
    const esc = (x) => x.replace(/</g, '&lt;');
    const part = (c) => { const m = c.match(/^(.*?)( \(\+\d+\))$/); const code = m ? m[1] : c; const p = minPrice(code); return esc(code.slice(0, 14)) + (m ? m[2] : '') + (p ? ` <em title="Giá thấp nhất (DS_SP)">${p.toLocaleString('vi-VN')}</em>` : ''); };
    b.innerHTML = (codes.length ? '<span>SKU: ' + codes.map(part).join(' | ') + '</span>' : '<i>SKU: —</i>') + (item ? ' <b data-a="sp" title="Mở trang sửa sản phẩm">Mở SP</b><b data-a="km" title="Copy tên + mở chương trình khuyến mãi">Mở KM</b>' : '');
    if (!item) return;
    b.querySelectorAll('b').forEach((x) => x.addEventListener('click', (e) => {
      e.stopPropagation();
      if (x.dataset.a === 'sp') window.open(`https://banhang.shopee.vn/portal/product/${item.id}`, '_blank');
      else if (window.__qlspOpenKm) window.__qlspOpenKm(item.name);
      else alert('Chưa nạp được chức năng Mở KM, hãy F5 trang.');
    }));
  };

  async function scan() {
    if (!ON()) return;
    for (const [el, id] of idEls()) {
      const b = box(el, id);
      if (b.dataset.copy != null) continue;
      if (models.has(id)) { show(b, models.get(id), modelItem.get(id)); continue; }
      const isParent = !el.matches('[class*="biddingTextPair"]') && !!el.closest('[class*="parentSummary"],[class*="parentRow"]');
      if (!isParent) { b.innerHTML = '<i>SKU: …</i>'; continue; } // chờ dòng cha tải xong
      b.innerHTML = '<i>SKU: đang tải…</i>';
      const it = await getItem(id);
      if (!it) { b.innerHTML = '<i>SKU: lỗi tải</i>'; continue; }
      const skus = [...new Set(it.models.map((m) => m.sku).filter(Boolean))];
      show(b, it.parent || (skus.length <= 2 ? skus.join(' | ') : skus[0] + ` (+${skus.length - 1})`), { id, name: itemName.get(id) || '' });
      schedule();
    }
  }
  let t = null;
  // So giá đề cử với giá thấp nhất (DS_SP) cho từng phân loại: thấp hơn → tô đỏ cả dòng + cảnh báo
  const parseVnd = (t) => Number(String(t || '').replace(/[^\d]/g, '')) || 0;
  function checkFloor() {
    document.querySelectorAll('.qlsp-bsku').forEach((b) => {
      const row = b.closest('[class*="childRow--"]');
      if (!row) return;
      const code = String(b.dataset.copy || '').split(' ')[0];
      const floor = code ? minPrice(code) : 0;
      let warn = row.querySelector(':scope .qlsp-floor-warn');
      // Giá khách trả: ưu tiên "Giá cuối cùng", không có thì giá đề cử tối thiểu đang nhập
      const fin = (row.innerText.match(/Giá cuối cùng:\s*₫?\s*([\d.]+)/) || [])[1];
      const inp = [...row.querySelectorAll('input:not([type=checkbox])')].map((i) => parseVnd(i.value)).filter(Boolean);
      const bid = fin ? parseVnd(fin) : (inp.length ? Math.min(...inp) : 0);
      const bad = floor && bid && bid < floor;
      row.style.background = bad ? '#fee2e2' : '';
      row.style.boxShadow = bad ? 'inset 3px 0 0 #dc2626' : '';
      if (bad) {
        if (!warn) { warn = document.createElement('div'); warn.className = 'qlsp-floor-warn'; warn.style.cssText = 'margin-top:2px;font-size:11px;font-weight:700;color:#dc2626'; b.after(warn); }
        warn.textContent = `⚠ ${fin ? 'Giá cuối' : 'Giá đề cử'} ${bid.toLocaleString('vi-VN')} < giá thấp nhất ${floor.toLocaleString('vi-VN')} (lỗ ${(floor - bid).toLocaleString('vi-VN')})`;
      } else if (warn) warn.remove();
    });
  }
  const schedule = () => { if (!t) t = setTimeout(() => { t = null; scan().finally(checkFloor); }, 400); };
  new MutationObserver((ms) => { if (ms.every((m) => m.target.closest && m.target.closest('.qlsp-floor-warn,.qlsp-bsku'))) return; schedule(); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('[class*="childRow--"]')) schedule(); }, true);
  schedule();
})();
