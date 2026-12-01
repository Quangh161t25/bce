// Module Khách hàng: sheet KHACH_HANG (file sheet của extension), mỗi dòng = 1 đơn.
// Cột: A Mã đơn · B Khách (username) · C Mã gian · D Ngày mua (ngày đặt đơn) · E Trạng thái · F Tổng tiền · G Sản phẩm · H Cập nhật lúc · I SKU
// QLSP_KH_UPSERT { rows }: thêm đơn mới / cập nhật trạng thái (Ngày mua lấy từ Shopee).
// QLSP_KH_LIST: trả toàn bộ dòng (đọc lại tối đa mỗi 2 phút).
(() => {
  const SHEET = 'KHACH_HANG';
  const HEAD = ['Mã đơn', 'Khách', 'Mã gian', 'Ngày mua', 'Trạng thái', 'Tổng tiền', 'Sản phẩm', 'Cập nhật lúc', 'SKU'];
  const q = `'${SHEET}'`;
  let cache = null, cacheAt = 0;

  async function ctx() {
    const [token, sheetId] = await Promise.all([getGoogleAccessToken(), getSpreadsheetId()]);
    await ensureSheetExists(SHEET, token, sheetId);
    return { token, sheetId };
  }
  async function readAll(c, force) {
    if (!force && cache && Date.now() - cacheAt < 120e3) return cache;
    const v = await fetchSheetValues(`${q}!A:I`, c.token, 30000, c.sheetId);
    if (!v.length || v[0][0] !== HEAD[0] || v[0][8] !== HEAD[8]) {
      await fetchJsonWithTimeout(`https://sheets.googleapis.com/v4/spreadsheets/${c.sheetId}/values/${encodeURIComponent(`${q}!A1:I1`)}?valueInputOption=RAW`, {
        method: 'PUT', headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [HEAD] })
      }, 30000);
    }
    cache = v.slice(v.length && v[0][0] === HEAD[0] ? 1 : 0);
    cacheAt = Date.now();
    return cache;
  }

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (!msg || (msg.type !== 'QLSP_KH_UPSERT' && msg.type !== 'QLSP_KH_LIST')) return false;
    (async () => {
      const c = await ctx();
      if (msg.type === 'QLSP_KH_LIST') return { ok: true, rows: await readAll(c, !!msg.force) };
      const old = await readAll(c, true);
      const firstSeen = new Map(old.map((r) => [String(r[0] || ''), r[3] || '']));
      const rows = (msg.rows || []).filter((r) => r && r[0]).map((r) => {
        const x = r.slice(0, 9);
        if (!x[3] && firstSeen.get(String(x[0]))) x[3] = firstSeen.get(String(x[0])); // chưa đọc được ngày mua → giữ ngày cũ
        return x;
      });
      const res = await upsertSheetRows(SHEET, rows, (r) => String(r[0] || ''), c.token, c.sheetId, [7]);
      cache = null;
      return { ok: true, ...res };
    })().then(reply, (e) => reply({ ok: false, error: String(e && e.message ? e.message : e) }));
    return true;
  });
})();
