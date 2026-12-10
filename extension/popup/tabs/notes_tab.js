// Tab "Ghi chú": ngày, nội dung, sản phẩm, tình trạng; lọc theo khoảng ngày, sản phẩm, tình trạng.
// Lưu trong chrome.storage.local (key qlsp_notes).
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('tab-notes')) return;
  const KEY = 'qlsp_notes';
  const FKEY = 'qlsp_notes_filter';
  let notes = [];
  let editId = null;
  let takenOrderUrl = ''; // link trang đơn hàng lấy được bằng nút "Lấy ĐH"
  const A = (url, text) => `<a href="${esc(url)}" target="_blank" style="color:#2563eb">${esc(text)}</a>`;
  // Link sản phẩm: ID (số ≥ 8 chữ số) trong ô Sản phẩm → trang sửa sản phẩm trên Kênh Người Bán
  const prodLink = (n) => {
    const id = (String(n.product || '').match(/\d{8,}/) || [])[0];
    return id ? A(`https://banhang.shopee.vn/portal/product/${id}`, n.product) : esc(n.product);
  };
  // Link đơn hàng: link đã lưu khi bấm "Lấy ĐH"; không có thì mở danh sách đơn tìm theo mã
  const orderLink = (n) => {
    if (!n.order) return '';
    if (n.order === '-') return '';
    const url = n.orderUrl || `https://banhang.shopee.vn/portal/sale/order?search=${encodeURIComponent(n.order)}`;
    return A(url, n.order);
  };
  const retLink = (n) => n.ret ? `<div style="margin-top:2px">↩ ${A(n.retUrl || 'https://banhang.shopee.vn/portal/sale/returnrefundcancel', n.ret)}</div>` : '';

  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const fmtDate = (s) => (s ? s.split('-').reverse().join('/') : '');
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  const save = () => chrome.storage.local.set({ [KEY]: notes });

  function resetForm() {
    editId = null;
    $('nt-date').value = today();
    $('nt-status').value = 'Cần làm';
    $('nt-content').value = '';
    $('nt-order').value = '';
    $('nt-return').value = '';
    takenOrderUrl = '';
    $('nt-save').textContent = '+ Thêm ghi chú';
    $('nt-cancel').hidden = true;
  }

  // Form thêm/sửa ghi chú: thu gọn mặc định, bấm nút để mở ra điền
  function openForm(show) {
    const box = $('nt-add-box'), tgl = $('nt-toggle-form');
    if (!box || !tgl) return;
    box.hidden = !show;
    tgl.textContent = show ? '✕ Đóng' : '➕ Thêm ghi chú mới';
  }
  $('nt-toggle-form')?.addEventListener('click', () => {
    const willShow = $('nt-add-box').hidden;
    if (willShow) resetForm();
    openForm(willShow);
    if (willShow) $('nt-content').focus();
  });

  function filtered() {
    const from = $('nt-f-from').value, to = $('nt-f-to').value;
    const p = norm($('nt-f-product').value), st = $('nt-f-status').value, od = norm($('nt-f-order').value);
    return notes
      .filter((n) => (!from || n.date >= from) && (!to || n.date <= to) && (!p || norm(n.product).includes(p)) && (!od || norm(n.order).includes(od) || norm(n.ret).includes(od)) && (!st || n.status === st))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
  }

  function render() {
    const list = filtered();
    $('nt-count').textContent = `${list.length}/${notes.length} ghi chú`;
    $('nt-body').innerHTML = list.length ? list.map((n) => `<tr data-id="${n.id}">
      <td style="white-space:nowrap">${fmtDate(n.date)}</td>
      <td>${esc(n.content)}</td>
      <td>${prodLink(n)}</td>
      <td style="font-family:Consolas,monospace">${orderLink(n)}${retLink(n)}${n.order && n.ret ? '<button type="button" class="nt-act" data-a="open-both" title="Mở hai trang">↗ Mở cả 2</button>' : ''}</td>
      <td><select class="nt-st" data-v="${esc(n.status)}">${['Cần làm', 'Đang làm', 'Xong'].map((s) => `<option${s === n.status ? ' selected' : ''}>${s}</option>`).join('')}</select></td>
      <td style="white-space:nowrap"><span class="nt-act" data-a="edit" title="Sửa">✏️</span><span class="nt-act" data-a="del" title="Xoá">🗑️</span></td>
    </tr>`).join('') : '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:12px">Chưa có ghi chú</td></tr>';
    const prods = [...new Set(notes.map((n) => n.product).filter(Boolean))];
    $('nt-product-list').innerHTML = prods.sort((a, b) => b.localeCompare(a, 'vi')).map((p) => `<option value="${esc(p)}">`).join('');
  }

  $('nt-save').addEventListener('click', () => {
    const content = $('nt-content').value.trim();
    if (!content) { $('nt-content').focus(); return; }
    const data = { date: $('nt-date').value || today(), content, product: $('nt-product').value.trim(), order: $('nt-order').value.trim().toUpperCase(), orderUrl: $('nt-order').value.trim() && takenOrderUrl && takenOrderUrl.sn === $('nt-order').value.trim().toUpperCase() ? takenOrderUrl.url : (editId ? (notes.find((x) => x.id === editId) || {}).orderUrl || '' : ''), ret: $('nt-return').value.trim().toUpperCase(), retUrl: takenOrderUrl && takenOrderUrl.ret === $('nt-return').value.trim().toUpperCase() ? takenOrderUrl.retUrl : (editId ? (notes.find((x) => x.id === editId) || {}).retUrl || '' : ''), status: $('nt-status').value };
    if (editId) {
      const n = notes.find((x) => x.id === editId);
      if (n) Object.assign(n, data);
    } else {
      notes.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(), ...data });
    }
    save(); resetForm(); render(); openForm(false);
  });
  $('nt-cancel').addEventListener('click', () => { resetForm(); openForm(false); });

  $('nt-body').addEventListener('change', (e) => {
    const sel = e.target.closest('.nt-st'); if (!sel) return;
    const n = notes.find((x) => x.id === sel.closest('tr').dataset.id);
    if (n) { n.status = sel.value; sel.dataset.v = sel.value; save(); if ($('nt-f-status').value) render(); }
  });
  $('nt-body').addEventListener('click', (e) => {
    const a = e.target.closest('.nt-act'); if (!a) return;
    const id = a.closest('tr').dataset.id;
    const n = notes.find((x) => x.id === id); if (!n) return;
    if (a.dataset.a === 'open-both') {
      const urls = [n.orderUrl || `https://banhang.shopee.vn/portal/sale/order?search=${encodeURIComponent(n.order)}`, n.retUrl || 'https://banhang.shopee.vn/portal/sale/returnrefundcancel'];
      Promise.all(urls.filter(url => /^https:\/\/banhang\.shopee\.vn\//.test(url)).map(url => chrome.tabs.create({ url, active: false }))).catch(e => alert('Không mở được trang: ' + e.message));
    } else if (a.dataset.a === 'del') {
      if (!confirm('Xoá ghi chú này?')) return;
      notes = notes.filter((x) => x.id !== id); save(); render();
    } else {
      editId = id;
      openForm(true);
      $('nt-date').value = n.date; $('nt-status').value = n.status; $('nt-product').value = n.product; $('nt-order').value = n.order || ''; $('nt-return').value = n.ret || ''; $('nt-content').value = n.content;
      $('nt-save').textContent = '💾 Lưu sửa'; $('nt-cancel').hidden = false; $('nt-content').focus();
    }
  });

  // Lấy ID sản phẩm (và SKU / tên nếu đọc được) từ tab Shopee đang mở
  $('nt-take').addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const url = (tab && tab.url) || '';
      const m = url.match(/\/portal\/product\/(\d+)/) || url.match(/shopee\.vn\/.*?(?:-i\.\d+\.|product\/\d+\/)(\d+)/);
      if (!m) { alert('Tab đang mở không phải trang sản phẩm Shopee.'); return; }
      $('nt-product').value = m[1];
    } catch (e) { alert('Không đọc được tab đang mở: ' + e.message); }
  });

  // Lấy mã đơn từ trang chi tiết đơn hàng Shopee đang mở (đọc chữ "Mã đơn hàng" trên trang)
  $('nt-take-order').addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab || !/banhang\.shopee\.vn\/portal\/sale\//.test(tab.url || '')) { alert('Tab đang mở không phải trang đơn hàng Shopee.'); return; }
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
        const t = document.body.innerText;
        const m = t.match(/Mã đơn hàng\s*:?\s*([0-9]{6}[A-Z0-9]{8})/) || t.match(/\b([0-9]{6}[A-Z0-9]{8})\b/);
        // Mã trả hàng: 6 số + 9 ký tự (dài hơn mã đơn 1 ký tự)
        const rt = t.match(/Mã yêu cầu trả hàng\s*:?\s*([0-9]{6}[A-Z0-9]{8,9})\b/);
        const orderLink = [...document.querySelectorAll('a[href]')].find(a => /\/portal\/sale\/order\/\d+/.test(a.pathname));
        const product = (t.split(/Thông tin sản phẩm\s*:/)[1] || '').split(/Phân loại\s*:|Số lượng\s*:|Giá\s*:/)[0].trim();
        return { sn: m ? m[1] : '', ret: rt ? rt[1] : '', product, orderUrl: orderLink?.href || '' };
      } });
      const got = (r && r.result) || {};
      if (!got.sn && !got.ret) { alert('Không thấy mã đơn / mã trả hàng trên trang.'); return; }
      const clean = tab.url.split('?')[0];
      takenOrderUrl = { sn: got.sn, url: /\/portal\/sale\/order\/\d+/.test(clean) ? clean : got.orderUrl || '', ret: got.ret, retUrl: /returnrefundcancel|\/return/.test(clean) ? clean : '' };
      if (got.sn) $('nt-order').value = got.sn;
      if (got.ret) $('nt-return').value = got.ret;
      if (got.product) $('nt-product').value = got.product;
    } catch (e) { alert('Không đọc được tab đang mở: ' + e.message); }
  });

  const saveFilter = () => chrome.storage.local.set({ [FKEY]: { from: $('nt-f-from').value, to: $('nt-f-to').value, product: $('nt-f-product').value, order: $('nt-f-order').value, status: $('nt-f-status').value } });
  ['nt-f-from', 'nt-f-to', 'nt-f-product', 'nt-f-order', 'nt-f-status'].forEach((id) => $(id).addEventListener('input', () => { render(); saveFilter(); }));
  $('nt-f-clear').addEventListener('click', () => { ['nt-f-from', 'nt-f-to', 'nt-f-product', 'nt-f-order', 'nt-f-status'].forEach((id) => { $(id).value = ''; }); render(); saveFilter(); });

  chrome.storage.local.get([KEY, FKEY], (st) => {
    notes = Array.isArray(st[KEY]) ? st[KEY] : [];
    const f = st[FKEY] || {};
    $('nt-f-from').value = f.from || ''; $('nt-f-to').value = f.to || ''; $('nt-f-product').value = f.product || ''; $('nt-f-order').value = f.order || ''; $('nt-f-status').value = f.status || '';
    resetForm(); render();
  });
  chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c[KEY]) { notes = c[KEY].newValue || []; render(); } });
})();
