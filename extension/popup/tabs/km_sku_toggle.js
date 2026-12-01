// Nút bật / tắt hàng nhãn SKU + giá + Điền do module KM (Hiện SKU lên Web) chèn vào trang khuyến mãi.
(() => {
  const btn = document.getElementById('btn-km-sku-toggle');
  if (!btn) return;
  const KEY = 'qlsp_km_badge_on';
  const paint = (on) => {
    btn.textContent = on ? '🟢 Nhãn KM: BẬT' : '⚪ Nhãn KM: TẮT';
    btn.style.background = on ? '#dcfce7' : '#f1f5f9';
    btn.style.color = on ? '#15803d' : '#64748b';
    btn.dataset.on = on ? '1' : '0';
  };
  chrome.storage.local.get([KEY], (st) => paint(st[KEY] !== false));
  btn.addEventListener('click', () => {
    const on = btn.dataset.on !== '1';
    chrome.storage.local.set({ [KEY]: on });
    paint(on);
  });
})();

// Cài đặt: lấy SKU ở danh sách sản phẩm từ sheet SP_SHOPEE (bật) hay từ API Shopee (tắt, mặc định)
(() => {
  const c = document.getElementById('cfg-sku-from-sheet');
  if (!c) return;
  chrome.storage.local.get(['qlsp_sku_from_sheet'], (st) => { c.checked = st.qlsp_sku_from_sheet === true; });
  c.addEventListener('change', () => chrome.storage.local.set({ qlsp_sku_from_sheet: c.checked }));
})();

// Cài đặt: tự đồng bộ SP_SHOPEE chạy ngầm (extension/sp-sync/background.js)
(() => {
  const c = document.getElementById('cfg-sp-sync-on');
  const btn = document.getElementById('cfg-sp-sync-now');
  const st = document.getElementById('cfg-sp-sync-status');
  if (!c || !btn || !st) return;
  const show = (s) => {
    if (!s || !s.at) { st.textContent = 'Chưa đồng bộ lần nào'; return; }
    const t = new Date(s.at).toLocaleString('vi-VN');
    st.textContent = s.error ? `✖ ${t}: ${s.error}` : `✔ ${t} · gian ${s.gian} · ${s.count} SP (${s.reason})`;
    st.style.color = s.error ? '#dc2626' : '#15803d';
  };
  chrome.storage.local.get(['qlsp_sp_sync_off', 'qlsp_sp_sync'], (r) => { c.checked = !r.qlsp_sp_sync_off; show(r.qlsp_sp_sync); });
  c.addEventListener('change', () => chrome.storage.local.set({ qlsp_sp_sync_off: !c.checked }));
  chrome.storage.onChanged.addListener((ch, a) => { if (a === 'local' && ch.qlsp_sp_sync) show(ch.qlsp_sp_sync.newValue); });
  btn.addEventListener('click', () => {
    st.textContent = 'Đang đồng bộ…'; st.style.color = '#475569';
    chrome.runtime.sendMessage({ type: 'QLSP_SP_SYNC_NOW', reason: 'bấm tay' }, (res) => {
      void chrome.runtime.lastError;
      if (res && !res.ok) { st.textContent = '✖ ' + res.error; st.style.color = '#dc2626'; }
    });
  });
})();

// Ảnh AI & API: bật / tắt icon 📥 lưu ảnh khi rê chuột (content/universal-image-hover.js)
(() => {
  const b = document.getElementById('api-btn-hover-toggle');
  if (!b) return;
  const paint = (on) => { b.textContent = on ? '📥 Icon: BẬT' : '📥 Icon: TẮT'; b.style.background = on ? '#dcfce7' : '#f1f5f9'; b.style.color = on ? '#15803d' : '#64748b'; b.dataset.on = on ? '1' : '0'; };
  chrome.storage.local.get(['qlsp_img_hover_on'], (st) => paint(st.qlsp_img_hover_on !== false));
  b.addEventListener('click', () => { const on = b.dataset.on !== '1'; chrome.storage.local.set({ qlsp_img_hover_on: on }); paint(on); });
})();
