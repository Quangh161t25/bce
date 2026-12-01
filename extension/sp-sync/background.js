// Tự đồng bộ sheet SP_SHOPEE chạy ngầm (không cần mở trang Sản phẩm của Shop):
//  - mỗi 60 phút, nếu đang mở 1 tab Kênh Người Bán;
//  - ngay sau khi Sao chép / Hẹn giờ sao chép đăng xong sản phẩm mới (message QLSP_SP_SYNC_NOW);
//  - khi vừa lưu sản phẩm mới trên Shopee (tab chuyển từ /portal/product/new sang trang sản phẩm / danh sách).
// Đọc sản phẩm của gian đang đăng nhập
// bằng trang Flash Sale › Sản phẩm (app.html?autosync=1) mở ở tab nền: ghi SP_SHOPEE, WEB_SP, SP_SHOPEE_DAY_DU rồi tự đóng.
(() => {
  const ALARM = 'qlsp-sp-sync';
  const KEY = 'qlsp_sp_sync'; // { at, gian, count, error }
  let running = false;

  async function pickTab() {
    const tabs = await chrome.tabs.query({ url: 'https://banhang.shopee.vn/*' });
    tabs.sort((a, b) => (b.active - a.active) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
    return tabs.find((t) => t.status === 'complete') || tabs[0];
  }

  async function syncNow(reason) {
    if (running) return { ok: false, error: 'Đang đồng bộ' };
    running = true;
    try {
      const st = await chrome.storage.local.get(['tcdd-shop-code', 'maGian', 'dhHoanTextValue', 'qlsp_sp_sync_off']);
      if (st.qlsp_sp_sync_off) return { ok: false, error: 'Đã tắt tự đồng bộ' };
      const gian = String(st['tcdd-shop-code'] || st.maGian || st.dhHoanTextValue || '').trim();
      if (!gian) return { ok: false, error: 'Chưa đặt Mã gian' };
      const tab = await pickTab();
      if (!tab) return { ok: false, error: 'Chưa mở tab Kênh Người Bán' };
      // Mở trang Sản phẩm của Shop (tab nền) ở chế độ autosync: ghi SP_SHOPEE + WEB_SP + SP_SHOPEE_DAY_DU (đủ mô tả, ảnh, video)
      const app = await chrome.tabs.create({ url: chrome.runtime.getURL('extension/flash-sale/app.html?autosync=1'), active: false });
      const r = { result: await new Promise((resolve) => {
        const to = setTimeout(() => { chrome.runtime.onMessage.removeListener(onMsg); resolve({ error: 'Quá 25 phút chưa đồng bộ xong' }); }, 25 * 60e3);
        function onMsg(msg, sender) {
          if (!msg || msg.type !== 'QLSP_SP_SYNC_DONE' || !sender.tab || sender.tab.id !== app.id) return;
          clearTimeout(to); chrome.runtime.onMessage.removeListener(onMsg);
          resolve(msg.ok ? { ok: true, count: msg.count } : { error: msg.error });
        }
        chrome.runtime.onMessage.addListener(onMsg);
      }) };
      chrome.tabs.remove(app.id).catch(() => {});
      const out = (r && r.result) || { error: 'Không chạy được trong tab Shopee' };
      await chrome.storage.local.set({ [KEY]: { at: Date.now(), gian, reason, count: out.count || 0, error: out.error || '' } });
      if (out.error && self.qlspReportError) self.qlspReportError('Đồng bộ SP_SHOPEE', out.error);
      return out.error ? { ok: false, error: out.error } : { ok: true, count: out.count };
    } catch (e) {
      await chrome.storage.local.set({ [KEY]: { at: Date.now(), reason, error: String(e.message || e) } });
      return { ok: false, error: String(e.message || e) };
    } finally { running = false; }
  }
  self.qlspSpSyncNow = syncNow;

  chrome.alarms.get(ALARM, (a) => { if (!a) chrome.alarms.create(ALARM, { periodInMinutes: 60, delayInMinutes: 2 }); });
  chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) syncNow('60 phút'); });

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (!msg || msg.type !== 'QLSP_SP_SYNC_NOW') return false;
    // đợi Shopee kịp ghi sản phẩm mới vào danh sách
    setTimeout(() => syncNow(msg.reason || 'yêu cầu').then(reply), msg.delay ?? 0);
    return true;
  });

  // Vừa lưu sản phẩm mới trên Shopee: tab rời trang /portal/product/new → đồng bộ sau 20 giây
  const wasNew = new Map();
  chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
    const url = info.url || '';
    if (!url) return;
    if (/banhang\.shopee\.vn\/portal\/product\/new/.test(url)) { wasNew.set(tabId, true); return; }
    if (wasNew.get(tabId) && /banhang\.shopee\.vn\/portal\/product\/(\d+|list)/.test(url)) {
      wasNew.delete(tabId);
      setTimeout(() => syncNow('thêm sản phẩm mới'), 20000);
    }
  });
  chrome.tabs.onRemoved.addListener((id) => wasNew.delete(id));
})();
