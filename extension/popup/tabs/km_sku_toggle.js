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
