// Trang Khách hàng (Seller Hub): đọc sheet KHACH_HANG, tìm kiếm + lọc ngày mua / gian / trạng thái,
// xem theo đơn hoặc gộp theo khách (bấm tên khách → lọc các đơn của khách đó).
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const isCancel = (st) => /hủy|huỷ/i.test(String(st || ''));
  const isReturn = (st) => /trả hàng|hoàn tiền/i.test(String(st || ''));
  const stCls = (st) => (isCancel(st) ? 'c' : isReturn(st) ? 'r' : /đã giao|hoàn thành|đã nhận/i.test(st) ? 'ok' : '');
  const dKey = (s) => { const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  let rows = [], mode = 'order';
  const FKEY = 'qlsp_kh_page_filter';

  function load(force) {
    $('info').textContent = 'Đang đọc sheet KHACH_HANG…';
    chrome.runtime.sendMessage({ type: 'QLSP_KH_LIST', force }, (r) => {
      void chrome.runtime.lastError;
      if (!r || !r.ok) { $('info').textContent = '✖ ' + ((r && r.error) || 'Không đọc được sheet'); return; }
      rows = (r.rows || []).filter((x) => x[0]).map((x) => ({ sn: x[0], user: x[1] || '', gian: x[2] || '', date: x[3] || '', st: x[4] || '', money: Number(x[5]) || 0, item: x[6] || '', at: x[7] || '', sku: x[8] || '' }));
      const fill = (id, vals, first) => { const cur = $(id).value; $(id).innerHTML = `<option value="">${first}</option>` + vals.map((v) => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join(''); };
      fill('gian', [...new Set(rows.map((x) => x.gian).filter(Boolean))].sort(), 'Mọi gian');
      fill('st', [...new Set(rows.map((x) => x.st).filter(Boolean))].sort(), 'Mọi trạng thái');
      restore();
      render();
    });
  }
  function filtered() {
    const groups = norm($('q').value).split(',').map((g) => g.split('/').map((t) => t.trim()).filter(Boolean)).filter((g) => g.length);
    const from = $('from').value, to = $('to').value, g = $('gian').value, st = $('st').value;
    return rows.filter((x) => {
      const k = dKey(x.date);
      if (from && (!k || k < from)) return false;
      if (to && (!k || k > to)) return false;
      if (g && x.gian !== g) return false;
      if (st && x.st !== st) return false;
      if (groups.length) { const hay = norm(`${x.user} ${x.sn} ${x.item} ${x.sku} ${x.gian}`); if (!groups.some((gr) => gr.every((t) => hay.includes(t)))) return false; }
      return true;
    });
  }
  function render() {
    const list = filtered();
    const byUser = new Map();
    for (const x of rows) { if (!byUser.has(x.user)) byUser.set(x.user, []); byUser.get(x.user).push(x); }
    const tag = (u) => {
      const l = byUser.get(u) || [];
      const c = l.filter((x) => isCancel(x.st) || isReturn(x.st)).length;
      return l.length <= 1 ? '<span class="tag new">Khách mới</span>' : `<span class="tag ${c ? 'bad' : 'old'}">${l.length} đơn${c ? ` · ${c} huỷ/trả` : ''}</span>`;
    };
    if (mode === 'order') {
      $('th').innerHTML = '<tr><th>Ngày mua</th><th>Khách</th><th>Mã đơn</th><th>Gian</th><th>Sản phẩm</th><th>SKU</th><th>Tiền</th><th>Trạng thái</th></tr>';
      list.sort((a, b) => dKey(b.date).localeCompare(dKey(a.date)) || String(b.date).localeCompare(String(a.date)));
      $('tb').innerHTML = list.map((x) => `<tr class="${stCls(x.st) === 'c' ? 'c' : stCls(x.st) === 'r' ? 'r' : ''}"><td style="white-space:nowrap">${esc(x.date)}</td>
        <td><a class="u" data-u="${esc(x.user)}">${esc(x.user)}</a> ${tag(x.user)}</td><td class="mono">${esc(x.sn)}</td><td>${esc(x.gian)}</td>
        <td>${esc(x.item)}</td><td class="mono">${esc(x.sku)}</td><td style="text-align:right">${x.money ? x.money.toLocaleString('vi-VN') : ''}</td><td><span class="st ${stCls(x.st)}">${esc(x.st)}</span></td></tr>`).join('');
      $('info').textContent = `${list.length}/${rows.length} đơn · ${new Set(list.map((x) => x.user)).size} khách`;
    } else {
      const m = new Map();
      for (const x of list) { if (!m.has(x.user)) m.set(x.user, []); m.get(x.user).push(x); }
      const cus = [...m.keys()].map((u) => ({ u, all: byUser.get(u) || m.get(u) }));
      cus.sort((a, b) => b.all.length - a.all.length);
      $('th').innerHTML = '<tr><th>Khách</th><th>Loại</th><th>Số đơn</th><th>Huỷ</th><th>Trả</th><th>Gian đã mua</th><th>Tổng tiền</th><th>Mua gần nhất</th><th>SKU đã mua</th></tr>';
      $('tb').innerHTML = cus.map(({ u, all }) => {
        const c = all.filter((x) => isCancel(x.st)).length, r = all.filter((x) => isReturn(x.st)).length;
        const last = all.map((x) => x.date).sort((a, b) => dKey(b).localeCompare(dKey(a)))[0] || '';
        const skus = [...new Set(all.map((x) => x.sku).join(', ').split(', ').filter(Boolean))].join(', ');
        return `<tr class="${c ? 'c' : r ? 'r' : ''}"><td><a class="u" data-u="${esc(u)}">${esc(u)}</a></td><td>${tag(u)}</td><td>${all.length}</td><td>${c || ''}</td><td>${r || ''}</td>
          <td>${esc([...new Set(all.map((x) => x.gian).filter(Boolean))].join(', '))}</td>
          <td style="text-align:right">${all.reduce((a, x) => a + (isCancel(x.st) ? 0 : x.money), 0).toLocaleString('vi-VN')}</td><td style="white-space:nowrap">${esc(last)}</td>
          <td class="mono">${esc(skus)}</td></tr>`;
      }).join('');
      $('info').textContent = `${cus.length} khách · ${list.length} đơn`;
    }
    save();
  }
  const save = () => { try { localStorage.setItem(FKEY, JSON.stringify({ q: $('q').value, from: $('from').value, to: $('to').value, gian: $('gian').value, st: $('st').value, mode })); } catch (e) { /* bỏ qua */ } };
  let restored = false;
  function restore() {
    if (restored) return;
    restored = true;
    try {
      const f = JSON.parse(localStorage.getItem(FKEY) || '{}');
      for (const k of ['q', 'from', 'to', 'gian', 'st']) if (f[k] != null) $(k).value = f[k];
      if (f.mode) setMode(f.mode, true);
    } catch (e) { /* bỏ qua */ }
  }
  function setMode(m, quiet) { mode = m; $('byOrder').classList.toggle('on', m === 'order'); $('byCus').classList.toggle('on', m === 'cus'); if (!quiet) render(); }
  ['q', 'from', 'to', 'gian', 'st'].forEach((id) => $(id).addEventListener('input', render));
  $('byOrder').onclick = () => setMode('order');
  $('byCus').onclick = () => setMode('cus');
  $('reload').onclick = () => load(true);
  $('tb').addEventListener('click', (e) => { const a = e.target.closest('a.u'); if (!a) return; $('q').value = a.dataset.u; setMode('order'); });
  load(false);
})();
