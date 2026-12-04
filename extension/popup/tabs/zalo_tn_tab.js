// Tab ZL TN (Nhóm 3): mở N cuộc trò chuyện trên cùng ở chat.zalo.me, lấy M tin mới nhất mỗi cuộc → sheet ZALO_TIN_NHAN.
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('tab-zalo-tn')) return;

  const status = (t, err) => { $('ztn-status').textContent = t; $('ztn-status').style.color = err ? '#dc2626' : '#334155'; };

  function render(rows) {
    const box = $('ztn-list');
    box.innerHTML = '';
    if (!rows.length) { box.innerHTML = '<div style="padding:10px;color:#64748b">Chưa có dữ liệu</div>'; return; }
    const groups = new Map();
    rows.forEach((m) => { if (!groups.has(m.conv)) groups.set(m.conv, { kind: m.kind, list: [] }); groups.get(m.conv).list.push(m); });
    groups.forEach((g, conv) => {
      const h = document.createElement('div');
      h.style.cssText = 'padding:5px 8px;background:#eff6ff;font-weight:700;border-bottom:1px solid #dbeafe';
      h.textContent = `${g.kind === 'Nhóm' ? '👥' : '👤'} ${conv} (${g.list.length})`;
      box.appendChild(h);
      g.list.forEach((m) => {
        const d = document.createElement('div');
        d.style.cssText = 'padding:3px 8px;border-bottom:1px solid #f1f5f9';
        d.textContent = `${m.time ? '[' + m.time + '] ' : ''}${m.sender ? m.sender + ': ' : ''}${m.text}`;
        if (m.account) d.title = 'Tài khoản Zalo: ' + m.account;
        box.appendChild(d);
      });
    });
  }

  async function zaloTab() {
    const tabs = await chrome.tabs.query({ url: 'https://chat.zalo.me/*' });
    return tabs[0] || null;
  }

  $('ztn-fetch').addEventListener('click', async () => {
    const btn = $('ztn-fetch');
    btn.disabled = true;
    try {
      const t = await zaloTab();
      if (!t) return status('Chưa mở chat.zalo.me. Mở Zalo Web, đăng nhập rồi thử lại.', true);
      const nConv = Math.max(1, Math.min(100, +$('ztn-convs').value || 10));
      const nMsg = Math.max(0, Math.min(5000, +$('ztn-msgs').value || 0));
      status('Đang lấy tin nhắn qua API Zalo…');
      const [r] = await chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: zaloFetch, args: [{ messages: { convs: nConv, perConv: nMsg } }] });
      const res = (r && r.result) || { ok: false, error: (r && r.error && (r.error.message || String(r.error))) || 'Tab Zalo không trả kết quả (hãy tải lại tab chat.zalo.me)' };
      if (res && res.ok) res.rows = res.messages || [];
      if (!res || !res.ok) return status(res?.error || 'Không lấy được tin nhắn.', true);
      if (!res.rows.length) return status('Không lấy được tin nhắn nào. ' + (res.diag || res.warn || '') + '', true);
      render(res.rows);
      status(`Tài khoản ${res.account || ''}: lấy được ${res.rows.length} tin từ ${res.done.length} cuộc. Đang lưu sheet…`);
      const s = await chrome.runtime.sendMessage({ type: 'QLSP_ZALO_TN_SAVE', rows: res.rows });
      if (!s || !s.ok) return status('Lỗi lưu sheet: ' + (s?.error || 'không rõ'), true);
      status(`✔ [${res.account || ''}] Đã lưu vào ZALO_TIN_NHAN: mới ${s.added}, cập nhật ${s.updated}, trùng ${s.same}. Cuộc: ${res.done.join(', ')}${res.diag ? ' · ' + res.diag : ''}`);
    } catch (e) {
      status('Lỗi: ' + (e && e.message ? e.message : e), true);
    } finally { btn.disabled = false; }
  });

  $('ztn-load').addEventListener('click', async () => {
    status('Đang đọc sheet ZALO_TIN_NHAN…');
    const r = await chrome.runtime.sendMessage({ type: 'QLSP_ZALO_TN_LIST' }).catch((e) => ({ ok: false, error: e.message }));
    if (!r || !r.ok) return status('Lỗi đọc sheet: ' + (r?.error || ''), true);
    const rows = r.rows.map((x) => ({ conv: x[1] || '', kind: x[2] || '', sender: x[3] || '', text: x[4] || '', time: x[5] || '', account: x[7] || '' })).filter((m) => m.text);
    render(rows);
    status(`Sheet có ${rows.length} tin nhắn.`);
  });

  // ---------- Tự động lấy lại mỗi X phút (chạy trong background, popup đóng vẫn chạy) ----------
  async function saveAuto() {
    const cfg = {
      on: $('ztn-auto').checked,
      minutes: Math.max(1, Math.min(1440, +$('ztn-auto-min').value || 10)),
      messages: $('ztn-auto-tn').checked, friends: $('ztn-auto-bb').checked,
      convs: Math.max(1, +$('ztn-convs').value || 10), perConv: Math.max(0, +$('ztn-msgs').value || 0)
    };
    $('ztn-auto-min').value = cfg.minutes;
    await chrome.storage.local.set({ zalo_auto: cfg });
  }
  function showAuto(s) {
    const c = s.zalo_auto || {}, st = s.zalo_auto_stat;
    $('ztn-auto').checked = !!c.on;
    if (c.minutes) $('ztn-auto-min').value = c.minutes;
    $('ztn-auto-tn').checked = c.messages !== false;
    $('ztn-auto-bb').checked = c.friends !== false;
    $('ztn-auto-stat').textContent = (c.on ? `Đang bật: cứ ${c.minutes || 10} phút lấy lại 1 lần (cần giữ tab chat.zalo.me mở).` : 'Đang tắt.')
      + (st ? ` Lần chạy gần nhất ${st.at}: ${st.text}` : '');
    $('ztn-auto-stat').style.color = st && !st.ok ? '#dc2626' : '#475569';
  }
  chrome.storage.local.get(['zalo_auto', 'zalo_auto_stat']).then((s) => {
    showAuto(s);
    if (s.zalo_auto && s.zalo_auto.convs) $('ztn-convs').value = s.zalo_auto.convs;
    if (s.zalo_auto && s.zalo_auto.perConv != null) $('ztn-msgs').value = s.zalo_auto.perConv;
  });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local') return;
    if (c.zalo_auto || c.zalo_auto_stat) chrome.storage.local.get(['zalo_auto', 'zalo_auto_stat']).then(showAuto);
    if (c.zalo_auto_last) renderLast(c.zalo_auto_last.newValue);
  });
  // Hiện tin của lần lấy tự động gần nhất
  function renderLast(list) {
    if (!Array.isArray(list) || !list.length) return;
    render(list);
    status(`Đang hiển thị ${list.length} tin của lần lấy gần nhất (đã lưu vào sheet ZALO_TIN_NHAN).`);
  }
  chrome.storage.local.get('zalo_auto_last').then((s) => renderLast(s.zalo_auto_last));

  // Đồng hồ đếm ngược tới lần lấy tiếp theo
  async function tickCountdown() {
    const el = $('ztn-countdown');
    if (!$('ztn-auto').checked) { el.textContent = ''; return; }
    const a = await chrome.alarms.get('qlsp-zalo-auto');
    if (!a) { el.textContent = ''; return; }
    const left = Math.max(0, Math.round((a.scheduledTime - Date.now()) / 1000));
    const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
    el.textContent = left ? `⏳ Lần lấy tiếp theo sau ${mm}:${ss}` : '⏳ Đang tới giờ lấy…';
  }
  tickCountdown();
  setInterval(tickCountdown, 1000);

  $('ztn-open-sheet').addEventListener('click', async () => {
    const r = await chrome.runtime.sendMessage({ type: 'QLSP_ZALO_SHEET_URL' }).catch((e) => ({ ok: false, error: e.message }));
    if (r && r.ok) chrome.tabs.create({ url: r.url });
    else status('Không mở được sheet: ' + (r && r.error || ''), true);
  });
  ['ztn-auto-min', 'ztn-auto-tn', 'ztn-auto-bb', 'ztn-convs', 'ztn-msgs'].forEach((id) => $(id).addEventListener('change', saveAuto));
  // Tích "Tự động" → lưu cài đặt + chạy ngay 1 lần, sau đó cứ X phút chạy lại
  $('ztn-auto').addEventListener('change', async (e) => {
    await saveAuto();
    if (e.target.checked) {
      $('ztn-auto-stat').textContent = 'Đã bật. Đang lấy lần đầu…';
      await chrome.runtime.sendMessage({ type: 'QLSP_ZALO_AUTO_RUN', restartTimer: true }).catch(() => {});
    }
  });
  $('ztn-auto-now').addEventListener('click', async () => {
    await saveAuto();
    $('ztn-auto-stat').textContent = 'Đang chạy…';
    await chrome.runtime.sendMessage({ type: 'QLSP_ZALO_AUTO_RUN' }).catch(() => {});
  });

  $('ztn-clear').addEventListener('click', async () => {
    await chrome.storage.local.remove(['zalo_auto_last', 'zalo_auto_stat']);
    render([]);
    status('Đã xóa nội dung đang hiển thị (dữ liệu trong sheet giữ nguyên). Bấm “Lấy tin nhắn” hoặc “Chạy ngay” để lấy lại.');
  });

  render([]);
})();
