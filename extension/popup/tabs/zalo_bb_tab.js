// Tab Zalo BB (Nhóm 3): lấy danh sách bạn bè từ chat.zalo.me → lưu sheet ZALO_BAN_BE.
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('tab-zalo-bb')) return;
  let data = [];

  const status = (t, err) => { $('zbb-status').textContent = t; $('zbb-status').style.color = err ? '#dc2626' : '#334155'; };

  function render() {
    const kw = ($('zbb-search').value || '').trim().toLowerCase();
    const list = data.filter((f) => !kw || String(f.name).toLowerCase().includes(kw));
    $('zbb-list').innerHTML = '';
    list.forEach((f, i) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 8px;border-bottom:1px solid #f1f5f9;font-size:12px';
      const img = document.createElement('img');
      img.style.cssText = 'width:26px;height:26px;border-radius:50%;object-fit:cover;background:#e2e8f0;flex:none';
      if (f.avatar) img.src = f.avatar;
      const name = document.createElement('span');
      name.textContent = `${i + 1}. ${f.name}`;
      row.append(img, name);
      $('zbb-list').appendChild(row);
    });
    if (!list.length) $('zbb-list').innerHTML = '<div style="padding:10px;font-size:12px;color:#64748b">Chưa có dữ liệu</div>';
  }

  async function zaloTab() {
    const tabs = await chrome.tabs.query({ url: 'https://chat.zalo.me/*' });
    return tabs[0] || null;
  }

  $('zbb-open').addEventListener('click', async () => {
    const t = await zaloTab();
    if (t) { chrome.tabs.update(t.id, { active: true }); chrome.windows.update(t.windowId, { focused: true }); }
    else chrome.tabs.create({ url: 'https://chat.zalo.me/' });
  });

  $('zbb-fetch').addEventListener('click', async () => {
    const btn = $('zbb-fetch');
    btn.disabled = true;
    try {
      const t = await zaloTab();
      if (!t) return status('Chưa mở chat.zalo.me. Bấm "Mở Zalo", rồi đăng nhập.', true);
      status('Đang lấy danh sách bạn bè qua API Zalo…');
      const [r] = await chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: zaloFetch, args: [{ friends: true }] });
      const res = (r && r.result) || { ok: false, error: (r && r.error && (r.error.message || String(r.error))) || 'Tab Zalo không trả kết quả (hãy tải lại tab chat.zalo.me)' };
      if (!res || !res.ok) return status(res?.error || 'Không lấy được danh sách.', true);
      if (!res.friends.length) return status('API Zalo không trả về bạn bè nào.', true);
      data = res.friends;
      render();
      status(`Lấy được ${data.length} bạn bè. Đang lưu vào sheet…`);
      const s = await chrome.runtime.sendMessage({ type: 'QLSP_ZALO_BB_SAVE', rows: data });
      if (!s || !s.ok) return status('Lỗi lưu sheet: ' + (s?.error || 'không rõ'), true);
      status(`✔ Đã lưu ${data.length} bạn bè vào sheet ZALO_BAN_BE (mới ${s.added}, cập nhật ${s.updated}, giữ nguyên ${s.same}).`);
    } catch (e) {
      status('Lỗi: ' + (e && e.message ? e.message : e), true);
    } finally { btn.disabled = false; }
  });

  $('zbb-load').addEventListener('click', async () => {
    status('Đang đọc sheet ZALO_BAN_BE…');
    const r = await chrome.runtime.sendMessage({ type: 'QLSP_ZALO_BB_LIST' }).catch((e) => ({ ok: false, error: e.message }));
    if (!r || !r.ok) return status('Lỗi đọc sheet: ' + (r?.error || ''), true);
    data = r.rows.map((x) => ({ name: x[1] || '', avatar: x[2] || '', id: x[3] || '' })).filter((f) => f.name);
    render();
    status(`Sheet có ${data.length} bạn bè.`);
  });

  $('zbb-search').addEventListener('input', render);
  $('zbb-clear').addEventListener('click', async () => {
    await chrome.storage.local.remove('zalo_auto_friends');
    data = []; $('zbb-search').value = ''; render();
    status('Đã xóa nội dung đang hiển thị (dữ liệu trong sheet giữ nguyên). Bấm “Lấy bạn bè” để lấy lại.');
  });
  // Hiện bạn bè của lần lấy tự động gần nhất (tab ZL TN)
  const showAuto = (list) => {
    if (!Array.isArray(list) || !list.length) return;
    data = list; render();
    status(`Đang hiển thị ${list.length} bạn bè của lần lấy gần nhất (đã lưu vào sheet ZALO_BAN_BE).`);
  };
  chrome.storage.local.get('zalo_auto_friends').then((s) => showAuto(s.zalo_auto_friends));
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.zalo_auto_friends) showAuto(c.zalo_auto_friends.newValue); });
  render();
})();
