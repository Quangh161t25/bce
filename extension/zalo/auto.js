// Zalo tự động lấy lại: cứ X phút (cài trong tab ZL TN) gọi API Zalo trên tab chat.zalo.me đang mở,
// lấy bạn bè + tin nhắn mới nhất rồi lưu sheet (chỉ thêm dòng chưa có, dòng cũ giữ nguyên).
// Cài đặt: chrome.storage.local.zalo_auto = { on, minutes, friends, messages, convs, perConv }
// Kết quả: chrome.storage.local.zalo_auto_stat = { at, ok, text }
(() => {
  const ALARM = 'qlsp-zalo-auto';
  let running = false;

  async function schedule() {
    const { zalo_auto: c } = await chrome.storage.local.get('zalo_auto');
    await chrome.alarms.clear(ALARM);
    if (c && c.on) {
      const m = Math.max(1, Math.min(1440, +c.minutes || 10));
      chrome.alarms.create(ALARM, { delayInMinutes: m, periodInMinutes: m });
    }
  }

  async function run(manual) {
    if (running) return;
    running = true;
    const stat = { at: new Date().toLocaleString('vi-VN'), ok: false, text: '' };
    chrome.storage.local.set({ zalo_auto_stat: { at: stat.at, ok: true, text: 'Đang chạy…' } });
    try {
      const { zalo_auto: c = {} } = await chrome.storage.local.get('zalo_auto');
      if (!c.on && !manual) return;
      const [tab] = await chrome.tabs.query({ url: 'https://chat.zalo.me/*' });
      if (!tab) { stat.text = 'Không thấy tab chat.zalo.me đang mở → bỏ qua lần này (mở Zalo là tự lấy).'; return; }
      stat.ran = true;
      const parts = [];
      if (c.friends !== false) {
        const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: zaloFetch, args: [{ friends: true }] });
        const res = (r && r.result) || { ok: false, error: (r && r.error && (r.error.message || String(r.error))) || 'Tab Zalo không trả kết quả (hãy tải lại tab chat.zalo.me)' };
        if (!res || !res.ok) parts.push('Bạn bè lỗi: ' + (res && res.error || 'không rõ'));
        else {
          const s = await self.qlspZaloBb({ type: 'QLSP_ZALO_BB_SAVE', rows: res.friends });
          await chrome.storage.local.set({ zalo_auto_friends: res.friends }); // popup hiển thị
          parts.push(s.ok ? `Bạn bè: ${res.friends.length} (mới ${s.added}, cập nhật ${s.updated})` : 'Lưu bạn bè lỗi: ' + s.error);
        }
      }
      if (c.messages !== false) {
        const args = [{ messages: { convs: Math.max(1, +c.convs || 10), perConv: Math.max(0, +c.perConv || 0) } }];
        const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: zaloFetch, args });
        const res = (r && r.result) || { ok: false, error: (r && r.error && (r.error.message || String(r.error))) || 'Tab Zalo không trả kết quả (hãy tải lại tab chat.zalo.me)' };
        if (!res || !res.ok) parts.push('Tin nhắn lỗi: ' + (res && res.error || 'không rõ'));
        else {
          const s = await self.qlspZaloTn({ type: 'QLSP_ZALO_TN_SAVE', rows: res.messages || [] });
          await chrome.storage.local.set({ zalo_auto_last: (res.messages || []).slice(-1000) }); // popup hiển thị
          parts.push(s.ok ? `Tin nhắn: ${(res.messages || []).length} (mới ${s.added})` : 'Lưu tin nhắn lỗi: ' + s.error);
        }
      }
      stat.ok = !parts.some((p) => /lỗi/i.test(p));
      stat.text = parts.join(' · ');
    } catch (e) {
      stat.text = 'Lỗi: ' + (e && e.message ? e.message : e);
    } finally {
      running = false;
      if (stat.text) await chrome.storage.local.set({ zalo_auto_stat: stat });
      if (stat.ran) await chrome.storage.session.set({ zaloAutoDone: true }).catch(() => {});
    }
  }

  // Mở Chrome / mở tab chat.zalo.me: nếu chưa lấy lần nào trong phiên này → lấy luôn rồi bắt đầu tính giờ lại từ đầu
  async function firstRun() {
    const { zalo_auto: c } = await chrome.storage.local.get('zalo_auto');
    if (!c || !c.on) return;
    const { zaloAutoDone } = await chrome.storage.session.get('zaloAutoDone').catch(() => ({}));
    if (zaloAutoDone || running) return;
    const [tab] = await chrome.tabs.query({ url: 'https://chat.zalo.me/*', status: 'complete' });
    if (!tab) return;
    await run(false);
    await schedule(); // đặt lại đồng hồ: X phút tính từ lần lấy này
  }
  let waitT = null;
  chrome.tabs.onUpdated.addListener((_id, info, tab) => {
    if (info.status !== 'complete' || !/^https:\/\/chat\.zalo\.me\//.test(tab.url || '')) return;
    clearTimeout(waitT);
    waitT = setTimeout(firstRun, 8000); // đợi Zalo Web đăng nhập xong
  });
  chrome.runtime.onStartup.addListener(() => { setTimeout(firstRun, 10000); });

  chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) run(false); });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.zalo_auto) schedule(); });
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg && msg.type === 'QLSP_ZALO_SHEET_URL') {
      (async () => {
        const id = await getSpreadsheetId();
        let gid = '';
        try { // mở đúng trang tính (ZALO_TIN_NHAN / ZALO_BAN_BE)
          const token = await getGoogleAccessToken();
          const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
          const sh = (r.sheets || []).find((x) => x.properties.title === (msg.sheet || 'ZALO_TIN_NHAN'));
          if (sh) gid = `#gid=${sh.properties.sheetId}`;
        } catch (_) {}
        return { ok: true, url: `https://docs.google.com/spreadsheets/d/${id}/edit${gid}` };
      })().then(reply, (e) => reply({ ok: false, error: String(e && e.message || e) }));
      return true;
    }
    if (!msg || msg.type !== 'QLSP_ZALO_AUTO_RUN') return false;
    run(true).then(() => (msg.restartTimer ? schedule() : null)).then(() => reply({ ok: true }));
    return true;
  });
  // Service worker thức dậy: chỉ tạo đồng hồ nếu chưa có (không đặt lại từ đầu, kẻo không bao giờ đủ X phút)
  chrome.alarms.get(ALARM).then((a) => { if (!a) schedule(); });
})();
