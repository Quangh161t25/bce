// Chi tiết chương trình khuyến mãi (marketing/discount/…): hiện SKU dưới từng phân loại,
// lấy thẳng từ Shopee (search_product_list theo tên SP → model_list), không cần sheet / mở extension.
(() => {
  if (window.__qlspDiscSku) return;
  window.__qlspDiscSku = true;
  const ON = () => /\/portal\/marketing\/discount\/\d+/.test(location.pathname);
  const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/[.…]+$/g, '').replace(/\s+/g, ' ').trim();
  const cds = () => (document.cookie.match(/SPC_CDS=([^;]+)/) || [])[1] || '';
  const cache = new Map(); // tên SP → Promise<{id, models:[{name, sku}]} | null>
  let active = 0;
  const queue = [];
  const pump = () => {
    while (active < 3 && queue.length) {
      const [key, res] = queue.shift();
      active++;
      const search = (kw) => fetch(`/api/v3/mpsku/list/search_product_list?SPC_CDS=${cds()}&SPC_CDS_VER=2&page_number=1&page_size=24&search_type=name&keyword=${encodeURIComponent(kw)}`, { credentials: 'include' })
        .then((r) => r.json()).then((j) => (j && j.data && j.data.products) || []);
      // Tên dài đôi khi tìm không ra → thử lại bằng 6 rồi 4 từ đầu
      const words = key.split(' ');
      search(key.slice(0, 80))
        .then((l) => (l.length ? l : search(words.slice(0, 6).join(' '))))
        .then((l) => (l.length ? l : search(words.slice(0, 4).join(' '))))
        .then((list) => {
          const p = list.find((x) => norm(x.name) === key) || list.find((x) => norm(x.name).startsWith(key)) || list[0];
          res(p ? { id: String(p.id), models: (p.model_list || []).map((m) => ({ name: norm(m.name), sku: String(m.sku || '').trim() })) } : null);
        })
        .catch(() => res(null))
        .finally(() => { active--; pump(); });
    }
  };
  const lookup = (key) => {
    if (!cache.has(key)) cache.set(key, new Promise((res) => { queue.push([key, res]); pump(); }));
    return cache.get(key);
  };

  // Giá thấp nhất từ DS_SP (bản lưu trên máy; thử đọc lại sheet ở nền, lỗi thì dùng bản cũ)
  let dsMap = null; // ID (VIẾT HOA) → giá
  const toNum = (x) => { const t = String(x || '').trim(); const n = /^\d+([.,]\d{1,2})?$/.test(t) ? Math.round(parseFloat(t.replace(',', '.'))) : Number(t.replace(/[^\d]/g, '')); return n > 0 ? n : 0; };
  function buildDs(rows) {
    if (!Array.isArray(rows) || rows.length < 2) return;
    const h = rows[0].map((x) => String(x || '').normalize('NFC').trim().toLowerCase());
    let id = h.findIndex((x) => x === 'id_sp_ct' || x === 'id_sp' || x === 'sku' || x === 'ma_sku'); if (id < 0) id = 1;
    let g = h.findIndex((x) => x === 'gia_thap_nhat' || x.includes('thap nhat') || x.includes('thấp nhất') || x.includes('gia_min')); if (g < 0) g = 6;
    const m = new Map();
    rows.slice(1).forEach((r) => { const k = String(r[id] || '').trim().toUpperCase(); const p = toNum(r[g]); if (k && p) m.set(k, p); });
    dsMap = m;
    schedule();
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
    const S = sku.toUpperCase();
    if (dsMap.has(S)) return dsMap.get(S);
    let best = '', bp = 0; // mã DS_SP dài nhất mà SKU bắt đầu bằng "<mã>-"
    for (const [k, p] of dsMap) if (k.length > best.length && (S.startsWith(k + '-') || S.startsWith(k + ' '))) { best = k; bp = p; }
    if (bp) return bp;
    const s14 = S.slice(0, 14);
    return dsMap.get(s14) || 0;
  }

  const css = document.createElement('style');
  css.textContent = '.qlsp-dsku{display:flex;align-items:center;flex-wrap:nowrap;gap:4px;white-space:nowrap;margin-top:3px;font-size:11px;font-weight:700;color:#1e40af;word-break:break-all;line-height:1.3}.qlsp-dsku .s{cursor:copy}.qlsp-dsku .p{display:inline-block;padding:0 5px;border-radius:3px;background:#16a34a;color:#fff}.qlsp-dsku .f{padding:0 6px;border:0;border-radius:3px;background:#2563eb;color:#fff;font-size:11px;font-weight:700;cursor:pointer}.qlsp-dsku i{color:#94a3b8;font-weight:400;font-style:normal}';
  document.documentElement.appendChild(css);

  async function handleCard(card) {
    const head = [...card.querySelectorAll('.ellipsis-content.single')].find((e) => !e.closest('.discount-edit-item-model-component,.discount-view-item-model-component,.discount-item-model-component'));
    const key = norm(head && (head.getAttribute('title') || head.innerText));
    if (!key) return;
    const rows = card.querySelectorAll('.discount-edit-item-model-component,.discount-view-item-model-component,.discount-item-model-component');
    if (!rows.length) return;
    const p = await lookup(key);
    rows.forEach((row) => {
      const cell = row.querySelector('.item-variation') || row.firstElementChild;
      if (!cell) return;
      const vEl = cell.querySelector('.ellipsis-content.single');
      const v = norm(vEl ? vEl.innerText : '');
      let sku = '';
      if (p) {
        const m = p.models.find((x) => x.name === v) || p.models.find((x) => x.name && v && (v.startsWith(x.name) || x.name.startsWith(v))) || (p.models.length === 1 ? p.models[0] : null);
        sku = m ? m.sku : '';
      }
      const min = minPrice(sku);
      let b = cell.querySelector(':scope > .qlsp-dsku');
      if (b && b.dataset.sku === sku && b.dataset.v === v && b.dataset.min === String(min || '')) return;
      if (!b) {
        b = document.createElement('div');
        b.className = 'qlsp-dsku';
        cell.appendChild(b);
      }
      b.dataset.sku = sku;
      b.dataset.v = v;
      b.dataset.min = String(min || '');
      b.innerHTML = (sku ? `<span class="s" title="Bấm để copy SKU">${sku.slice(0, 14).replace(/</g, '&lt;')}</span>` : '<i>SKU: —</i>')
        + (min ? `<span class="p" title="Giá thấp nhất (DS_SP)">${min.toLocaleString('vi-VN')}</span><button type="button" class="f" title="Điền giá thấp nhất vào ô Giá sau giảm">⚡ Điền</button>` : (sku ? '<i> · chưa có giá thấp nhất trong DS_SP</i>' : ''));
      const s1 = b.querySelector('.s');
      if (s1) s1.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); navigator.clipboard.writeText(sku.slice(0, 14)); });
      const f = b.querySelector('.f');
      if (f) f.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const inp = row.querySelector('.item-discounted-price input, .item-price input, input[restrictiontype="value"], input.eds-input__input');
        if (!inp || inp.disabled) return;
        inp.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, String(min));
        ['input', 'change', 'blur'].forEach((t) => inp.dispatchEvent(new Event(t, { bubbles: true })));
        f.textContent = '✓ Đã điền';
        setTimeout(() => { f.textContent = '⚡ Điền'; paint(); }, 1500);
        paint();
      });
      // Màu nút: xanh lá = đúng giá thấp nhất, đỏ = thấp hơn giá thấp nhất, cam = cao hơn, xanh dương = chưa nhập
      const inp0 = row.querySelector('.item-discounted-price input, .item-price input, input[restrictiontype="value"], input.eds-input__input');
      const paint = () => {
        if (!f) return;
        const val = toNum(inp0 && inp0.value);
        f.style.background = !val ? '#2563eb' : val === min ? '#16a34a' : val < min ? '#dc2626' : '#ea580c';
        f.title = !val ? 'Điền giá thấp nhất' : val === min ? 'Đang đúng giá thấp nhất' : val < min ? 'Giá đang THẤP HƠN giá thấp nhất!' : 'Giá đang cao hơn giá thấp nhất';
      };
      paint();
      if (inp0 && !inp0.__qlspPaint) {
        inp0.__qlspPaint = true;
        ['input', 'change', 'blur', 'keyup'].forEach((t) => inp0.addEventListener(t, () => { const bb = row.querySelector('.qlsp-dsku .f'); if (bb && bb.__paint) bb.__paint(); }));
      }
      if (f) f.__paint = paint;
    });
  }

  // Nút bật/tắt trong popup (tab KM) điều khiển hàng nhãn SKU của module KM (.ext-km-injected-sku)
  // Nhãn SKU cũ theo sheet (module KM / nút "Hiện SKU lên Web") trùng với hàng SKU này → luôn bỏ trên trang khuyến mãi
  const dropOld = () => { if (ON()) document.querySelectorAll('.ext-km-injected-sku').forEach((el) => el.remove()); };
  new MutationObserver(dropOld).observe(document.documentElement, { childList: true, subtree: true });

  // Nút "⚡ Điền tất cả": bấm mọi nút ⚡ Điền đang có trên trang (chỉ điền ô, không bấm Xác nhận)
  function fillAllBtn() {
    let btn = document.getElementById('qlsp-dsku-fillall');
    const fills = document.querySelectorAll('.qlsp-dsku .f');
    if (!ON() || !fills.length) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'qlsp-dsku-fillall';
      btn.type = 'button';
      btn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:99990;padding:8px 16px;border:0;border-radius:20px;background:#2563eb;color:#fff;font-weight:700;font-size:13px;cursor:pointer;box-shadow:0 4px 14px rgba(37,99,235,.4)';
      btn.title = 'Điền giá thấp nhất (DS_SP) cho mọi phân loại đang hiện trên trang. Chỉ điền ô — bạn tự kiểm tra rồi bấm Xác nhận.';
      btn.onclick = async () => {
        const list = [...document.querySelectorAll('.qlsp-dsku .f')];
        btn.disabled = true;
        for (let i = 0; i < list.length; i++) {
          list[i].click();
          btn.textContent = `⏳ Đang điền ${i + 1}/${list.length}…`;
          await new Promise((r) => setTimeout(r, 60));
        }
        btn.textContent = `✓ Đã điền ${list.length} phân loại — kiểm tra rồi bấm Xác nhận`;
        setTimeout(() => { btn.disabled = false; paintFillAll(); }, 3000);
      };
      document.body.appendChild(btn);
    }
    if (!btn.disabled) paintFillAll();
  }
  function paintFillAll() {
    const btn = document.getElementById('qlsp-dsku-fillall');
    const txt = `⚡ Điền tất cả giá thấp nhất (${document.querySelectorAll('.qlsp-dsku .f').length})`;
    if (btn && btn.textContent !== txt) btn.textContent = txt;
  }

  function scan() {
    fillAllBtn();
    if (!ON()) return;
    document.querySelectorAll('.discount-item-component,.discount-edit-item-component,.discount-view-item-component').forEach((c) => { handleCard(c).catch(() => {}); });
  }
  let t = null;
  const schedule = () => { if (!t) t = setTimeout(() => { t = null; scan(); }, 500); };
  new MutationObserver((muts) => { if (muts.some((m) => !(m.target.closest && m.target.closest('.qlsp-dsku')))) schedule(); }).observe(document.body, { childList: true, subtree: true });
  schedule();
})();
