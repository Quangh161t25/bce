// Module Zalo BB: sheet ZALO_BAN_BE (file sheet của extension), mỗi dòng = 1 bạn bè Zalo.
// Cột: A Khóa · B Tên · C Ảnh đại diện · D Zalo ID · E Lấy lần đầu · F Cập nhật lúc · G SĐT · H Tên Zalo · I Tài khoản Zalo
// QLSP_ZALO_BB_SAVE { rows: [{ name, avatar, id }] } · QLSP_ZALO_BB_LIST
(() => {
  const SHEET = 'ZALO_BAN_BE';
  const HEAD = ['Khóa', 'Tên', 'Ảnh đại diện', 'Zalo ID', 'Lấy lần đầu', 'Cập nhật lúc', 'SĐT', 'Tên Zalo', 'Tài khoản Zalo'];
  const q = `'${SHEET}'`;

  async function ctx() {
    const [token, sheetId] = await Promise.all([getGoogleAccessToken(), getSpreadsheetId()]);
    await ensureSheetExists(SHEET, token, sheetId);
    return { token, sheetId };
  }
  async function readAll(c) {
    const v = await fetchSheetValues(`${q}!A:I`, c.token, 30000, c.sheetId);
    if (!v.length || v[0][0] !== HEAD[0] || v[0][8] !== HEAD[8]) {
      await fetchJsonWithTimeout(`https://sheets.googleapis.com/v4/spreadsheets/${c.sheetId}/values/${encodeURIComponent(`${q}!A1:I1`)}?valueInputOption=RAW`, {
        method: 'PUT', headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [HEAD] })
      }, 30000);
    }
    return v.slice(v.length && v[0][0] === HEAD[0] ? 1 : 0);
  }
  const keyOf = (f) => (String(f.id || '').trim() ? `${String(f.account || '').replace(/^.*\(|\)$/g, '')}|${String(f.id).trim()}` : '') || `${String(f.name || '').trim()}|${String(f.avatar || '').split('?')[0]}`;

  // Dùng chung cho popup (sendMessage) và chế độ tự động lấy lại trong background (gọi trực tiếp)
  const handle = async (msg) => {
      const c = await ctx();
      const old = await readAll(c);
      if (msg.type === 'QLSP_ZALO_BB_LIST') return { ok: true, rows: old };
      const first = new Map(old.map((r) => [String(r[0] || ''), r[4] || '']));
      const now = new Date().toLocaleString('vi-VN');
      const rows = (msg.rows || []).filter((f) => f && f.name).map((f) => {
        const k = keyOf(f);
        return [k, f.name, f.avatar || '', f.id || '', first.get(k) || now, now, f.phone ? `'${f.phone}` : '', f.zaloName || '', f.account || ''];
      });
      const res = await upsertSheetRows(SHEET, rows, (r) => String(r[0] || ''), c.token, c.sheetId, [4, 5]);
      return { ok: true, total: rows.length, ...res };
  };
  self.qlspZaloBb = handle;
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (!msg || (msg.type !== 'QLSP_ZALO_BB_SAVE' && msg.type !== 'QLSP_ZALO_BB_LIST')) return false;
    handle(msg).then(reply, (e) => reply({ ok: false, error: String(e && e.message ? e.message : e) }));
    return true;
  });
})();
