// Danh sách đơn (banhang.shopee.vn/portal/sale/order): xuất PDF phiếu giao (Phiếu gửi hàng + Phiếu đóng gói)
//  - Nút "PDF" cạnh nút Excel của từng đơn → PDF 1 đơn.
//  - Nút nổi "PDF" (dưới nút XLS) → PDF các đơn đã tích (ô chọn đơn / Chọn tất cả).
// Gọi thẳng API Kênh Người Bán từ trang (cùng nguồn): get_one_order → create_sd_jobs → download_sd_job.
(() => {
  if (window.top !== window || window.__qlspOrderPdf) return;
  window.__qlspOrderPdf = true;
  const onList = () => /^\/portal\/sale\/order\/?$/.test(location.pathname);
  const cds = () => (document.cookie.match(/SPC_CDS=([^;]+)/) || [])[1] || '';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const p2 = (n) => String(n).padStart(2, '0');
  const api = async (method, path, params = {}, body) => {
    const qs = new URLSearchParams({ ...params, SPC_CDS: cds(), SPC_CDS_VER: '2' });
    const r = await fetch(`${path}?${qs}`, { method, credentials: 'include', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json();
    if (j && j.code && j.code !== 0) throw new Error(j.message || j.msg || ('Mã lỗi ' + j.code));
    return j && j.data;
  };
  // Tìm sâu giá trị theo tên khoá
  const deep = (obj, keys, out = []) => {
    if (!obj || typeof obj !== 'object') return out;
    for (const [k, v] of Object.entries(obj)) {
      if (keys.includes(k) && v != null && v !== '' && v !== 0) out.push(v);
      if (v && typeof v === 'object') deep(v, keys, out);
    }
    return out;
  };
  let shopId = null;
  async function getShopId() {
    if (!shopId) { const d = await api('GET', '/api/selleraccount/shop_info/'); shopId = d && (d.shop_id || d.shopid); }
    return shopId;
  }
  const CH_KEYS = ['channel_id', 'fulfilment_channel_id', 'fulfillment_channel_id', 'logistics_channel_id', 'checkout_channel_id', 'shipping_channel_id'];
  const PN_KEYS = ['package_number', 'package_sn'];
  // Giống nút "Tải PDF" của Seller Hub (order-tool): mã kiện + kênh vận chuyển đọc từ thẻ đơn
  // card.package_level_order_card.package_list[] (get_order_list_card_list); dự phòng get_one_order.
  function pkgsFromCard(card, orderId) {
    const packages = (card && card.package_level_order_card && card.package_level_order_card.package_list) || [];
    const cardCh = deep(card, CH_KEYS).find((v) => Number(v) > 0);
    let list = packages.map((p) => ({ packageNumber: p.package_number || deep(p, PN_KEYS)[0], channelId: deep(p, CH_KEYS).find((v) => Number(v) > 0) || cardCh, orderId }))
      .filter((p) => p.packageNumber && p.channelId);
    if (!list.length) { const pn = deep(card, PN_KEYS)[0]; if (pn && cardCh) list = [{ packageNumber: pn, channelId: cardCh, orderId }]; }
    return list;
  }
  async function packagesOf(orderId) {
    const sid = await getShopId();
    // 1) Thẻ đơn (đủ mã kiện + kênh) – thử các tab Tất cả / Chờ lấy hàng / Đang giao
    for (const tab of [100, 300, 400]) {
      try {
        const d = await api('POST', '/api/v3/order/get_order_list_card_list', {}, {
          order_list_tab: tab, need_count_down_desc: false,
          order_param_list: [{ order_id: Number(orderId), shop_id: Number(sid), region_id: 'VN' }]
        });
        const c = ((d && d.card_list) || [])[0];
        const list = pkgsFromCard(c && (c.order_card || c), orderId);
        if (list.length) return list;
      } catch (e) { /* thử cách khác */ }
    }
    // 2) Chi tiết đơn
    const d = await api('GET', '/api/v3/order/get_one_order', { order_id: orderId });
    return pkgsFromCard(d, orderId);
  }
  async function makePdf(orderIds, label, onStep) {
    const sid = await getShopId();
    if (!sid) throw new Error('Không đọc được shop_id');
    const groups = new Map();
    for (let i = 0; i < orderIds.length; i++) {
      onStep && onStep(`Đọc đơn ${i + 1}/${orderIds.length}…`);
      for (const p of await packagesOf(orderIds[i])) {
        if (!groups.has(p.channelId)) groups.set(p.channelId, []);
        groups.get(p.channelId).push(p);
      }
    }
    if (!groups.size) throw new Error('Đơn chưa có mã kiện / kênh vận chuyển (đơn chưa xác nhận lấy hàng?)');
    const d = new Date();
    const stamp = `${p2(d.getDate())}${p2(d.getMonth() + 1)}-${p2(d.getHours())}${p2(d.getMinutes())}`;
    let gi = 0;
    for (const [channelId, pkgs] of groups) {
      gi++;
      onStep && onStep(`Tạo phiếu giao ${gi}/${groups.size}…`);
      const job = await api('POST', '/api/v3/logistics/create_sd_jobs', { async_sd_version: '0.2' }, {
        group_list: pkgs.map((p) => ({ primary_package_number: p.packageNumber, group_shipment_id: 0, package_list: [{ package_number: p.packageNumber, order_id: Number(p.orderId) }] })),
        channel_id: Number(channelId),
        generate_file_details: [{ file_name: 'Phiếu gửi hàng và Phiếu đóng gói', file_type: 'NORMAL_PDF', file_contents: [1] }],
        record_generate_schema: true, region_id: 'VN', shop_id: Number(sid)
      });
      const jobId = job && job.list && job.list[0] && job.list[0].job_id;
      if (!jobId) throw new Error('Shopee không trả mã job in phiếu giao');
      // Giống Seller Hub: download_sd_job trả file với content-type pdf / octet-stream / force-download
      let blob = null;
      for (let t = 0; t < 10 && !blob; t++) {
        await sleep(t ? 2500 : 1500);
        onStep && onStep(`Tải PDF ${gi}/${groups.size}…`);
        const r = await fetch(`/api/v3/logistics/download_sd_job?${new URLSearchParams({ job_id: jobId, is_first_time: '0', SPC_CDS: cds(), SPC_CDS_VER: '2' })}`, {
          credentials: 'include', headers: { accept: 'application/json, application/force-download, text/plain, */*' }
        });
        const ct = r.headers.get('content-type') || '';
        if (r.ok && /pdf|octet|force-download/i.test(ct)) { blob = await r.blob(); break; }
        // Dự phòng (giống Auto In): link file khi job đã xong
        try {
          const st = await api('GET', '/api/v3/logistics/get_sd_job', { job_id: jobId, is_first_time: '0' });
          if (st && st.job_status === 5) {
            const dl = await api('GET', '/api/v3/logistics/download_sd_job_filelink', { job_id: jobId, is_first_time: '0' });
            if (dl && dl.media_link) { const fr = await fetch(dl.media_link); if (fr.ok) { blob = await fr.blob(); break; } }
          }
        } catch (e) { /* thử lại */ }
      }
      if (blob && !/pdf/i.test(blob.type)) blob = new Blob([blob], { type: 'application/pdf' });
      if (!blob) throw new Error('Shopee chưa tạo xong file PDF, thử lại sau ít giây');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `phieu-giao-${label}-${stamp}${groups.size > 1 ? '-' + gi : ''}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    }
    return groups.size;
  }

  // ---- Lấy order_id / mã đơn của thẻ đơn ----
  const cardOf = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      if (p.querySelector('.qlsp-order-finance') && p.querySelectorAll('.qlsp-order-finance').length === 1) return p;
    }
    return null;
  };
  const idOfCard = (card) => {
    const f = card && card.querySelector('.qlsp-order-finance');
    if (f && f.dataset.orderId) return { id: f.dataset.orderId, sn: f.dataset.orderSn || '' };
    const a = card && card.querySelector('a[href*="/portal/sale/order/"]');
    const m = a && a.getAttribute('href').match(/\/portal\/sale\/order\/(\d+)/);
    return m ? { id: m[1], sn: '' } : null;
  };

  async function run(btn, ids, label) {
    if (btn.dataset.busy) return;
    btn.dataset.busy = '1';
    const old = btn.textContent;
    try {
      const n = await makePdf(ids, label, (t) => { btn.textContent = t; });
      btn.textContent = `✔ ${n} file PDF`;
    } catch (e) {
      btn.textContent = '✖ Lỗi';
      alert('Xuất PDF lỗi: ' + (e.message || e));
    } finally { setTimeout(() => { btn.textContent = old; delete btn.dataset.busy; }, 2500); }
  }

  // ---- Nút PDF từng đơn (cạnh nút Excel) ----
  function mountCardButtons() {
    document.querySelectorAll('input.shopee-qlsp-bulk-checkbox').forEach((cb) => {
      const row = cb.parentNode;
      if (!row || row.querySelector('.qlsp-pdf1')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'qlsp-pdf1';
      b.textContent = 'PDF';
      b.title = 'Xuất PDF phiếu giao của đơn này';
      b.style.cssText = 'margin-left:4px;padding:0 6px;height:20px;border:1px solid #fca5a5;border-radius:3px;background:#fff;color:#dc2626;font-size:11px;font-weight:700;cursor:pointer';
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const o = idOfCard(cardOf(b));
        if (!o) return alert('Không đọc được mã đơn');
        run(b, [o.id], o.sn || o.id);
      });
      row.appendChild(b);
    });
  }
  // ---- Nút nổi PDF nhiều đơn ----
  function mountFab() {
    let fab = document.getElementById('qlsp-pdf-many');
    if (!onList()) { if (fab) fab.remove(); return; }
    if (fab) return;
    fab = document.createElement('button');
    fab.id = 'qlsp-pdf-many';
    fab.type = 'button';
    fab.textContent = 'PDF';
    fab.title = 'Xuất PDF phiếu giao các đơn đã tích';
    fab.style.cssText = 'position:fixed;right:22px;bottom:18px;z-index:9999;width:40px;height:40px;border-radius:50%;border:none;background:#dc2626;color:#fff;font:700 11px Arial,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25)';
    fab.addEventListener('click', () => {
      const ids = [...document.querySelectorAll('input.shopee-qlsp-bulk-checkbox:checked')].map((cb) => idOfCard(cardOf(cb))).filter(Boolean);
      if (!ids.length) return alert('Tích chọn đơn trước (ô cạnh Mã đơn hàng, hoặc "Chọn tất cả").');
      if (!confirm(`Xuất PDF phiếu giao cho ${ids.length} đơn đã chọn?`)) return;
      fab.style.width = 'auto'; fab.style.borderRadius = '20px'; fab.style.padding = '0 12px';
      run(fab, ids.map((o) => o.id), `${ids.length}don`).finally(() => setTimeout(() => { fab.style.width = '40px'; fab.style.borderRadius = '50%'; fab.style.padding = '0'; }, 2600));
    });
    document.body.appendChild(fab);
  }
  let t = null;
  new MutationObserver(() => { if (!t) t = setTimeout(() => { t = null; if (onList()) mountCardButtons(); mountFab(); }, 700); }).observe(document.documentElement, { childList: true, subtree: true });
})();
