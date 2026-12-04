// Module ZL TN: sheet ZALO_TIN_NHAN, mỗi dòng = 1 tin nhắn.
// Cột: A Khóa · B Cuộc trò chuyện · C Loại (Người/Nhóm) · D Người gửi · E Nội dung · F Giờ · G Lấy lúc · H Tài khoản Zalo
// QLSP_ZALO_TN_SAVE { rows: [{ conv, kind, sender, text, time }] } · QLSP_ZALO_TN_LIST
(() => {
  const SHEET = 'ZALO_TIN_NHAN';
  const HEAD = ['Khóa', 'Cuộc trò chuyện', 'Loại', 'Người gửi', 'Nội dung', 'Giờ', 'Lấy lúc', 'Tài khoản Zalo'];
  const q = `'${SHEET}'`;

  async function ctx() {
    const [token, sheetId] = await Promise.all([getGoogleAccessToken(), getSpreadsheetId()]);
    await ensureSheetExists(SHEET, token, sheetId);
    const v = await fetchSheetValues(`${q}!A:H`, token, 30000, sheetId);
    if (!v.length || v[0][0] !== HEAD[0] || v[0][7] !== HEAD[7]) {
      await fetchJsonWithTimeout(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(`${q}!A1:H1`)}?valueInputOption=RAW`, {
        method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [HEAD] })
      }, 30000);
    }
    return { token, sheetId, rows: v.slice(v.length && v[0][0] === HEAD[0] ? 1 : 0) };
  }

  // Dùng chung cho popup (sendMessage) và chế độ tự động lấy lại trong background (gọi trực tiếp)
  const handle = async (msg) => {
      const c = await ctx();
      if (msg.type === 'QLSP_ZALO_TN_LIST') return { ok: true, rows: c.rows };
      const now = new Date().toLocaleString('vi-VN');
      // Khóa = cuộc trò chuyện + người gửi + giờ + nội dung → lấy lại không bị trùng dòng
      const rows = (msg.rows || []).filter((m) => m && m.text).map((m) => [
        m.msgId ? `${m.convId}|${m.msgId}` : [m.conv, m.sender, m.time, m.text].join('|').slice(0, 300), m.conv, m.kind, m.sender || '', m.text, m.time || '', now, m.account || ''
      ]);
      const res = await upsertSheetRows(SHEET, rows, (r) => String(r[0] || ''), c.token, c.sheetId, [6]);
      return { ok: true, total: rows.length, ...res };
  };
  self.qlspZaloTn = handle;
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (!msg || (msg.type !== 'QLSP_ZALO_TN_SAVE' && msg.type !== 'QLSP_ZALO_TN_LIST')) return false;
    handle(msg).then(reply, (e) => reply({ ok: false, error: String(e && e.message ? e.message : e) }));
    return true;
  });
})();
