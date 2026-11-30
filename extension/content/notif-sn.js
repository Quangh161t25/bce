// Khung "Thông báo" của Kênh Người Bán: đọc từng thông báo, có mã đơn / mã vận đơn thì hiện rõ bên dưới.
// Với mã đơn: tra ID đơn qua API rồi hiện "Đã in lên WML", tiền (tổng SP, doanh thu, vốn, lợi nhuận) và SKU
// (dùng chung phần tính tài chính của khung tài chính trang Đơn hàng: QLSP_ORDER_LIST_FINANCE).
(() => {
  if (window.top !== window || window.__qlspNotifSn) return;
  window.__qlspNotifSn = true;

  // Mã đơn Shopee đúng 14 ký tự: 6 số + 8 chữ/số (vd 261126ADBED0N0); không dính chữ phía sau
  const SN_RE = /(?<![A-Z0-9])\d{6}[A-Z0-9]{8}(?![A-Z0-9])/g;
  // Mã yêu cầu trả hàng / hoàn tiền: 15 ký tự (6 số + 9 chữ/số), vd 2611180M69F87KJ
  const RET_RE = /(?<![A-Z0-9])\d{6}[A-Z0-9]{9}(?![A-Z0-9])/g;
  const TN_RE = /(?<![A-Z0-9])(SPXVN\d{8,}[A-Z]?|VN\d{9,}[A-Z]{0,2})(?![A-Z0-9])/g; // mã vận đơn SPX / VNPost
  const WML_KEY = 'tcdd-wml-watch';

  const style = document.createElement('style');
  style.textContent = `
    .qlsp-nsn{margin:4px 0 2px;font:12px/1.5 Arial,sans-serif}
    .qlsp-nsn .row{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}
    .qlsp-nsn .code{display:inline-flex;align-items:center;gap:4px;background:#fff7ed;border:1px solid #fdba74;border-radius:4px;padding:0 6px;color:#c2410c;font-weight:700}
    .qlsp-nsn .code.ret{background:#fdf4ff;border-color:#e879f9;color:#a21caf}
    .qlsp-nsn .code.tn{background:#eff6ff;border-color:#93c5fd;color:#1d4ed8}
    .qlsp-nsn button,.qlsp-nsn a{border:1px solid #cbd5e1;background:#fff;border-radius:3px;padding:0 5px;font:600 10px/16px Arial,sans-serif;color:#334155;cursor:pointer;text-decoration:none}
    .qlsp-nsn .fin{display:flex;flex-wrap:wrap;gap:2px 10px;margin:3px 0 2px;padding:3px 6px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;color:#475569;font-size:11px}
    .qlsp-nsn .fin b{color:#0f172a}
    .qlsp-nsn .fin .pos{color:#15803d}.qlsp-nsn .fin .neg{color:#dc2626}
    .qlsp-nsn .fin .sku{color:#dc2626;font-weight:700}
    .qlsp-nsn .wml{background:#0284c7;color:#fff;border-radius:3px;padding:0 5px;font-weight:700;font-size:10px}`;
  (document.head || document.documentElement).appendChild(style);

  const stop = (e) => e.stopPropagation(); // không mở chi tiết thông báo khi bấm vào phần của tool
  const money = (n) => (n == null ? '—' : new Intl.NumberFormat('vi-VN').format(Math.round(n)) + ' ₫');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- Đã in lên WML (cùng dữ liệu với Auto In) ----
  let wml = new Set();
  const loadWml = (list) => { wml = new Set((Array.isArray(list) ? list : []).map((x) => String(x.order_sn))); };
  chrome.storage.local.get(WML_KEY, (r) => loadWml(r[WML_KEY]));
  chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c[WML_KEY]) { loadWml(c[WML_KEY].newValue); document.querySelectorAll('.qlsp-nsn [data-wml]').forEach(paintWml); } });
  function paintWml(el) { el.hidden = !wml.has(el.dataset.wml); }

  // ---- Mã đơn → ID đơn → tài chính (nhớ trong phiên) ----
  const finCache = new Map(); // sn -> Promise<data|{error}>
  const knownId = new Map(); // sn -> order_id đã biết (từ yêu cầu trả hàng)
  const cds = () => (document.cookie.match(/(?:^|;\s*)SPC_CDS=([^;]+)/) || [])[1] || '';
  async function orderIdOf(sn) {
    const q = new URLSearchParams({ keyword: sn, category: '1', order_list_tab: '100', SPC_CDS: cds(), SPC_CDS_VER: '2' });
    const r = await fetch('/api/v3/order/get_order_list_search_bar_hint?' + q, { credentials: 'include' });
    const d = await r.json();
    const hit = (d.data?.order_sn_result?.list || []).find((x) => String(x.order_sn) === sn);
    return hit ? String(hit.order_id) : '';
  }
  const retCache = new Map(); // mã trả hàng -> Promise<{order_sn, order_id, refund}|{error}>
  function returnInfo(ret) {
    if (!retCache.has(ret)) {
      retCache.set(ret, (async () => {
        const body = { language: 'vi', is_reverse_sorting_order: false, page_number: 1, page_size: 5, keyword: ret,
          pending_action: null, request_solution: null, forward_logistics_statuses: [], reverse_logistics_statuses: [], return_reasons: [],
          create_time_range: { lower_value: null, upper_value: null }, compensation_amount_option: null, advanced_fulfilment_option: null,
          seller_request_statuses: [], validation_type_option: null, request_adjusted: null, refund_amount_range: { lower_value: null, upper_value: null },
          invoice_statuses: null, fulfilled_by_shopee_option: null, flow_tab: 1, case_tab: 0, sorting_field: 1,
          key_action_due_time_range: { lower_value: null, upper_value: null }, platform_type: 'sc' };
        const r = await fetch(`/api/v4/seller_center/return/return_list/get_exceptional_case_list?SPC_CDS=${cds()}&SPC_CDS_VER=2`, {
          method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const d = await r.json();
        const c = (d.data?.exceptional_case_list || []).find((x) => String(x.return_sn) === ret) || (d.data?.exceptional_case_list || [])[0];
        if (!c || !c.order_sn) return { error: 'Không tìm thấy yêu cầu trả hàng (có thể thuộc gian khác)' };
        return { order_sn: String(c.order_sn), order_id: String(c.order_id || ''), refund: c.display_refund_amount };
      })().catch((e) => ({ error: e.message })));
    }
    return retCache.get(ret);
  }

  function financeOf(sn) {
    if (!finCache.has(sn)) {
      finCache.set(sn, (async () => {
        const id = knownId.get(sn) || await orderIdOf(sn);
        if (!id) return { error: 'Không tìm thấy đơn (có thể thuộc gian khác)' };
        return await new Promise((res) => chrome.runtime.sendMessage({ type: 'QLSP_ORDER_LIST_FINANCE', orderId: id, orderSn: sn }, (r) => {
          const err = chrome.runtime.lastError?.message;
          res(err ? { error: err } : (r && r.ok !== false ? r : { error: r?.error || 'Không đọc được tài chính' }));
        }));
      })().catch((e) => ({ error: e.message })));
    }
    return finCache.get(sn);
  }
  function renderFin(box, d) {
    if (d.error) { box.innerHTML = `<span class="muted">${esc(d.error)}</span>`; return; }
    const skus = [...new Set((d.items || []).map((it) => String(it.sku || '').trim()).filter(Boolean))];
    const lnCls = d.profit == null ? '' : d.profit < 0 ? 'neg' : 'pos';
    box.innerHTML = `<span>Tổng tiền SP <b>${money(d.merchandise)}</b></span><span>Doanh thu <b>${money(d.revenue)}</b></span>` +
      `<span>Vốn${d.quantity ? ` (${d.quantity} SP)` : ''} <b>${money(d.capital)}</b></span><span>Lợi nhuận <b class="${lnCls}">${money(d.profit)}</b></span>` +
      (skus.length ? `<span class="sku">SKU: ${skus.map(esc).join(', ')}</span>` : '');
  }

  function codeChip(code, kind) {
    const s = document.createElement('span');
    s.className = 'code' + (kind === 'tn' ? ' tn' : kind === 'ret' ? ' ret' : '');
    s.append(document.createTextNode((kind === 'tn' ? 'MVĐ: ' : kind === 'ret' ? 'Mã trả hàng: ' : 'Mã đơn: ') + code));
    const c = document.createElement('button');
    c.type = 'button'; c.textContent = 'C'; c.title = 'Copy';
    c.addEventListener('click', (e) => {
      e.preventDefault(); stop(e);
      navigator.clipboard.writeText(code).then(() => { c.textContent = '✓'; setTimeout(() => (c.textContent = 'C'), 1200); });
    });
    s.appendChild(c);
    if (kind === 'sn') {
      const a = document.createElement('a');
      a.textContent = 'Mở đơn'; a.title = 'Tìm đơn này trên trang Đơn hàng'; a.target = '_blank';
      a.href = `https://banhang.shopee.vn/portal/sale/order?type=all&search_type=order_sn&keyword=${encodeURIComponent(code)}`;
      a.addEventListener('click', stop);
      s.appendChild(a);
    }
    if (kind === 'ret') {
      const a = document.createElement('a');
      a.textContent = 'Mở'; a.title = 'Mở trang Trả hàng/Hoàn tiền/Hủy (dán mã để tìm)'; a.target = '_blank';
      a.href = 'https://banhang.shopee.vn/portal/sale/returnrefundcancel';
      a.addEventListener('click', (e) => { stop(e); navigator.clipboard.writeText(code).catch(() => {}); });
      s.appendChild(a);
    }
    return s;
  }

  function scan() {
    document.querySelectorAll('.notification-item-wrapper').forEach((item) => {
      // Chữ của thông báo, BỎ phần do tool chèn (.qlsp-nsn) để không tự đọc lại mã của chính mình
      const mine = item.querySelector(':scope > .qlsp-nsn');
      let text = item.innerText || '';
      if (mine && mine.innerText) text = text.split(mine.innerText).join(' ');
      text = text.replace(/\s+/g, ' ');
      const sns = [...new Set((text.match(SN_RE) || []))];
      const tns = [...new Set((text.match(TN_RE) || []))];
      const rets = [...new Set((text.match(RET_RE) || []))].filter((r) => !tns.includes(r));
      const key = sns.join(',') + '|' + tns.join(',') + '|' + rets.join(',');
      const old = item.querySelector(':scope > .qlsp-nsn');
      if (old && old.dataset.key === key) return;
      if (old) old.remove();
      if (!sns.length && !tns.length && !rets.length) return;
      const box = document.createElement('div');
      box.className = 'qlsp-nsn';
      box.dataset.key = key;
      box.addEventListener('click', stop);
      box.addEventListener('mousedown', stop);
      for (const sn of sns) {
        const row = document.createElement('div');
        row.className = 'row';
        row.appendChild(codeChip(sn, 'sn'));
        const badge = document.createElement('span');
        badge.className = 'wml'; badge.textContent = 'Đã in lên WML'; badge.dataset.wml = sn;
        paintWml(badge);
        row.appendChild(badge);
        box.appendChild(row);
        const fin = document.createElement('div');
        fin.className = 'fin';
        fin.textContent = 'Đang tải tiền & SKU…';
        box.appendChild(fin);
        financeOf(sn).then((d) => { if (fin.isConnected) renderFin(fin, d); });
      }
      for (const ret of rets) {
        const row = document.createElement('div');
        row.className = 'row';
        row.appendChild(codeChip(ret, 'ret'));
        box.appendChild(row);
        const fin = document.createElement('div');
        fin.className = 'fin';
        fin.textContent = 'Đang tìm đơn gốc…';
        box.appendChild(fin);
        returnInfo(ret).then((ri) => {
          if (!fin.isConnected) return;
          if (ri.error) { fin.textContent = ri.error; return; }
          // Mã đơn gốc + nhãn WML trên cùng hàng với mã trả hàng
          row.appendChild(codeChip(ri.order_sn, 'sn'));
          const badge = document.createElement('span');
          badge.className = 'wml'; badge.textContent = 'Đã in lên WML'; badge.dataset.wml = ri.order_sn;
          paintWml(badge); row.appendChild(badge);
          if (ri.refund != null && ri.refund !== '') {
            const rf = document.createElement('span');
            rf.className = 'code ret'; rf.textContent = 'Tiền hoàn: ' + (isNaN(+ri.refund) ? ri.refund : money(+ri.refund / (+ri.refund > 1e7 ? 1e5 : 1)));
            row.appendChild(rf);
          }
          if (ri.order_id) knownId.set(ri.order_sn, ri.order_id);
          fin.textContent = 'Đang tải tiền & SKU…';
          financeOf(ri.order_sn).then((d) => { if (fin.isConnected) renderFin(fin, d); });
        });
      }
      if (tns.length) {
        const row = document.createElement('div');
        row.className = 'row';
        tns.forEach((t) => row.appendChild(codeChip(t, 'tn')));
        box.appendChild(row);
      }
      item.appendChild(box);
    });
  }
  setInterval(scan, 1000);
})();
