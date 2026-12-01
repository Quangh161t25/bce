// Tab "Ghi chú": ngày, nội dung, sản phẩm, tình trạng; lọc theo khoảng ngày, sản phẩm, tình trạng.
// Lưu trong chrome.storage.local (key qlsp_notes).
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('tab-notes')) return;
  const KEY = 'qlsp_notes';
  const FKEY = 'qlsp_notes_filter';
  let notes = [];
  let editId = null;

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
    $('nt-save').textContent = '+ Thêm ghi chú';
    $('nt-cancel').hidden = true;
  }

  function filtered() {
    const from = $('nt-f-from').value, to = $('nt-f-to').value;
    const p = norm($('nt-f-product').value), st = $('nt-f-status').value;
    return notes
      .filter((n) => (!from || n.date >= from) && (!to || n.date <= to) && (!p || norm(n.product).includes(p)) && (!st || n.status === st))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
  }

  function render() {
    const list = filtered();
    $('nt-count').textContent = `${list.length}/${notes.length} ghi chú`;
    $('nt-body').innerHTML = list.length ? list.map((n) => `<tr data-id="${n.id}">
      <td style="white-space:nowrap">${fmtDate(n.date)}</td>
      <td>${esc(n.content)}</td>
      <td>${esc(n.product)}</td>
      <td><select class="nt-st" data-v="${esc(n.status)}">${['Cần làm', 'Đang làm', 'Xong'].map((s) => `<option${s === n.status ? ' selected' : ''}>${s}</option>`).join('')}</select></td>
      <td style="white-space:nowrap"><span class="nt-act" data-a="edit" title="Sửa">✏️</span><span class="nt-act" data-a="del" title="Xoá">🗑️</span></td>
    </tr>`).join('') : '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:12px">Chưa có ghi chú</td></tr>';
    const prods = [...new Set(notes.map((n) => n.product).filter(Boolean))];
    $('nt-product-list').innerHTML = prods.map((p) => `<option value="${esc(p)}">`).join('');
  }

  $('nt-save').addEventListener('click', () => {
    const content = $('nt-content').value.trim();
    if (!content) { $('nt-content').focus(); return; }
    const data = { date: $('nt-date').value || today(), content, product: $('nt-product').value.trim(), status: $('nt-status').value };
    if (editId) {
      const n = notes.find((x) => x.id === editId);
      if (n) Object.assign(n, data);
    } else {
      notes.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(), ...data });
    }
    save(); resetForm(); render();
  });
  $('nt-cancel').addEventListener('click', () => { resetForm(); });

  $('nt-body').addEventListener('change', (e) => {
    const sel = e.target.closest('.nt-st'); if (!sel) return;
    const n = notes.find((x) => x.id === sel.closest('tr').dataset.id);
    if (n) { n.status = sel.value; sel.dataset.v = sel.value; save(); if ($('nt-f-status').value) render(); }
  });
  $('nt-body').addEventListener('click', (e) => {
    const a = e.target.closest('.nt-act'); if (!a) return;
    const id = a.closest('tr').dataset.id;
    const n = notes.find((x) => x.id === id); if (!n) return;
    if (a.dataset.a === 'del') {
      if (!confirm('Xoá ghi chú này?')) return;
      notes = notes.filter((x) => x.id !== id); save(); render();
    } else {
      editId = id;
      $('nt-date').value = n.date; $('nt-status').value = n.status; $('nt-product').value = n.product; $('nt-content').value = n.content;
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

  const saveFilter = () => chrome.storage.local.set({ [FKEY]: { from: $('nt-f-from').value, to: $('nt-f-to').value, product: $('nt-f-product').value, status: $('nt-f-status').value } });
  ['nt-f-from', 'nt-f-to', 'nt-f-product', 'nt-f-status'].forEach((id) => $(id).addEventListener('input', () => { render(); saveFilter(); }));
  $('nt-f-clear').addEventListener('click', () => { ['nt-f-from', 'nt-f-to', 'nt-f-product', 'nt-f-status'].forEach((id) => { $(id).value = ''; }); render(); saveFilter(); });

  chrome.storage.local.get([KEY, FKEY], (st) => {
    notes = Array.isArray(st[KEY]) ? st[KEY] : [];
    const f = st[FKEY] || {};
    $('nt-f-from').value = f.from || ''; $('nt-f-to').value = f.to || ''; $('nt-f-product').value = f.product || ''; $('nt-f-status').value = f.status || '';
    resetForm(); render();
  });
  chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c[KEY]) { notes = c[KEY].newValue || []; render(); } });
})();
