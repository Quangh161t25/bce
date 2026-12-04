// Ghi chú (tab 📝 Ghi chú trong popup, key qlsp_notes) gắn với sản phẩm Shopee:
//  - Trang sửa sản phẩm /portal/product/<id>: nút nổi "📝 N ghi chú", bấm mở danh sách + thêm nhanh.
//  - Danh sách sản phẩm: huy hiệu "📝N" trên thẻ sản phẩm có ghi chú, bấm xem.
// Ghi chú khớp sản phẩm khi ô Sản phẩm chứa ID sản phẩm (nút "Lấy SP" điền sẵn ID).
(() => {
  if (window.top !== window || window.__qlspNotesBadge) return;
  window.__qlspNotesBadge = true;
  const KEY = 'qlsp_notes';
  let notes = [];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtDate = (s) => (s ? s.split('-').reverse().join('/') : '');
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const notesOf = (id) => notes.filter((n) => id && (String(n.order || '').toUpperCase() === String(id).toUpperCase() || String(n.ret || '').toUpperCase() === String(id).toUpperCase() || new RegExp(`(^|\\D)${id}(\\D|$)`).test(String(n.product || '')))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const COLOR = { 'Cần làm': '#dc2626', 'Đang làm': '#d97706', 'Xong': '#16a34a' };
  const openCount = (list) => list.filter((n) => n.status !== 'Xong').length;
  function returnContext() {
    if (!/^\/portal\/sale\/(?:return|returnrefundcancel)\/\d+/.test(location.pathname)) return null;
    const text = document.body.innerText;
    const ret = (text.match(/Mã yêu cầu trả hàng\s*:?\s*([0-9]{6}[A-Z0-9]{8,9})\b/) || [])[1] || '';
    const order = (text.match(/Mã đơn hàng\s*:?\s*([0-9]{6}[A-Z0-9]{8})\b/) || [])[1] || '';
    const link = [...document.querySelectorAll('a[href]')].find(a => /\/portal\/sale\/order\/\d+/.test(a.pathname));
    const product = (text.split(/Thông tin sản phẩm\s*:/)[1] || '').split(/Phân loại\s*:|Số lượng\s*:|Giá\s*:/)[0].trim();
    return { ret, order, product, retUrl: location.origin + location.pathname,
      orderUrl: link?.href || (order ? `https://banhang.shopee.vn/portal/sale/order?search=${encodeURIComponent(order)}` : '') };
  }

  const css = document.createElement('style');
  css.textContent = `.qlsp-nb{display:inline-flex;align-items:center;gap:2px;padding:0 6px;height:18px;border-radius:9px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid #f59e0b;background:#fffbeb;color:#b45309}
.qlsp-nb.done{border-color:#86efac;background:#f0fdf4;color:#15803d}
#qlsp-nb-fab{position:fixed;right:78px;top:120px;z-index:99990;height:28px;padding:0 12px;border-radius:14px;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,.15)}
#qlsp-nb-pop{position:fixed;z-index:99991;width:340px;max-height:60vh;overflow:auto;background:#fff;border:1px solid #e2e8f0;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);font:12px/1.45 Arial,sans-serif;color:#1e293b}
#qlsp-nb-pop .h{display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-bottom:1px solid #f1f5f9;font-weight:700}
#qlsp-nb-pop .it{padding:6px 10px;border-bottom:1px solid #f8fafc;white-space:pre-wrap;word-break:break-word}
#qlsp-nb-pop .st{display:inline-block;padding:0 5px;border-radius:3px;color:#fff;font-size:10.5px;margin-right:4px}
#qlsp-nb-pop .meta{display:flex;align-items:center;gap:6px;white-space:normal;margin-bottom:4px}
#qlsp-nb-pop .meta select{max-width:100px;border:0;border-radius:3px;padding:3px;color:#fff;font:inherit;cursor:pointer}
#qlsp-nb-pop .meta option{background:#fff;color:#1e293b}
#qlsp-nb-pop .actions{display:flex;gap:4px;margin-left:auto}
#qlsp-nb-pop .actions button,#qlsp-nb-pop .editor button{border:1px solid #cbd5e1;background:#f8fafc;border-radius:4px;padding:3px 6px;cursor:pointer;font:inherit}
#qlsp-nb-pop .actions .del{color:#dc2626}
#qlsp-nb-pop .editor textarea{box-sizing:border-box;width:100%;min-height:70px;resize:vertical;border:1px solid #cbd5e1;border-radius:4px;padding:6px;font:inherit}
#qlsp-nb-pop .editor .save{background:#ee4d2d;color:#fff;border-color:#ee4d2d;margin-right:4px}
#qlsp-nb-pop .add{display:flex;gap:4px;padding:8px 10px}
#qlsp-nb-pop .add input{flex:1;min-width:0;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:12px}
#qlsp-nb-pop .add button,#qlsp-nb-pop .x{border:0;border-radius:4px;padding:4px 8px;font-size:12px;cursor:pointer}
#qlsp-nb-pop .add button{background:#ee4d2d;color:#fff}`;
  document.documentElement.appendChild(css);

  function closePop() { document.getElementById('qlsp-nb-pop')?.remove(); }
  function openPop(id, anchor, name, rowContext = null) {
    closePop();
    const context = rowContext || returnContext();
    const list = notesOf(id);
    const pop = document.createElement('div');
    pop.id = 'qlsp-nb-pop';
    pop.innerHTML = `<div class="h"><span>📝 Ghi chú ${context ? 'trả hàng' : /^[0-9]{6}[A-Z0-9]{8}$/.test(String(id)) ? 'đơn' : 'SP'} ${esc(id)}</span><button class="x" title="Đóng">✕</button></div>
      ${context ? `<div class="it">Mã đơn: ${esc(context.order || 'Chưa đọc được')}<br>Mã yêu cầu: ${esc(context.ret)}<br>Sản phẩm: ${esc(context.product || 'Chưa đọc được')}<br><button class="open-both" type="button" ${context.orderUrl ? '' : 'disabled'}>↗ Mở đơn & yêu cầu trả hàng</button></div>` : ''}
      ${list.length ? list.map((n) => `<div class="it" data-id="${esc(n.id)}"><div class="meta"><select aria-label="Trạng thái ghi chú" style="background:${COLOR[n.status] || '#64748b'}">${['Cần làm', 'Đang làm', 'Xong'].map((s) => `<option${s === n.status ? ' selected' : ''}>${s}</option>`).join('')}</select><b>${esc(fmtDate(n.date))}</b><div class="actions"><button class="edit" type="button">Sửa</button><button class="del" type="button">Xóa</button></div></div><div class="content">${esc(n.content)}</div><div class="editor" hidden><textarea aria-label="Nội dung ghi chú">${esc(n.content)}</textarea><button class="save" type="button">Lưu</button><button class="cancel" type="button">Hủy</button></div></div>`).join('') : '<div class="it" style="color:#94a3b8">Chưa có ghi chú</div>'}
      <div class="add"><input placeholder="Thêm ghi chú nhanh… (Enter)"><button>+ Thêm</button></div>`;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.top = Math.min(r.bottom + 6, innerHeight - 120) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 350)) + 'px';
    pop.querySelector('.x').onclick = closePop;
    const openBoth = pop.querySelector('.open-both');
    if (openBoth) openBoth.onclick = async () => {
      for (const url of [context.orderUrl, context.retUrl]) {
        try {
          const res = await chrome.runtime.sendMessage({ type: 'QLSP_OPEN_TAB', url });
          if (!res?.ok) throw new Error(res?.error || 'Không mở được trang');
        } catch (e) { alert(e.message); break; }
      }
    };
    // Read the latest storage before changing a note to preserve edits from the notes tab.
    let saving = false;
    const updateNote = async (noteId, patch) => {
      if (saving) return false;
      saving = true;
      try {
        const stored = await chrome.storage.local.get(KEY);
        const latest = Array.isArray(stored[KEY]) ? stored[KEY] : [];
        if (!latest.some((n) => n.id === noteId)) throw new Error('Ghi chú đã bị xóa. Mở lại danh sách để cập nhật.');
        const next = patch === null ? latest.filter((n) => n.id !== noteId) : latest.map((n) => n.id === noteId ? { ...n, ...patch } : n);
        await chrome.storage.local.set({ [KEY]: next });
        notes = next;
        schedule();
        return true;
      } catch (err) {
        alert('Không lưu được ghi chú: ' + err.message);
        return false;
      } finally { saving = false; }
    };
    pop.querySelectorAll('.it[data-id]').forEach((row) => {
      const noteId = row.dataset.id;
      const select = row.querySelector('select');
      let savedStatus = select.value;
      select.onchange = async () => {
        select.disabled = true;
        if (await updateNote(noteId, { status: select.value })) savedStatus = select.value;
        else select.value = savedStatus;
        select.style.background = COLOR[savedStatus] || '#64748b';
        select.disabled = false;
      };
      const content = row.querySelector('.content');
      const editor = row.querySelector('.editor');
      const textarea = row.querySelector('textarea');
      const endEdit = () => { editor.hidden = true; content.hidden = false; };
      row.querySelector('.edit').onclick = () => {
        textarea.value = content.textContent;
        content.hidden = true; editor.hidden = false; textarea.focus();
      };
      row.querySelector('.cancel').onclick = endEdit;
      row.querySelector('.save').onclick = async () => {
        const value = textarea.value.trim();
        if (!value) { textarea.focus(); return; }
        if (await updateNote(noteId, { content: value })) { content.textContent = value; endEdit(); }
      };
      row.querySelector('.del').onclick = async () => {
        if (!confirm('Xóa ghi chú này?')) return;
        if (await updateNote(noteId, null)) {
          row.remove();
          if (!pop.querySelector('.it[data-id]')) {
            const empty = document.createElement('div');
            empty.className = 'it'; empty.textContent = 'Chưa có ghi chú';
            pop.insertBefore(empty, pop.querySelector('.add'));
          }
        }
      };
    });
    const inp = pop.querySelector('.add input');
    const add = () => {
      const content = inp.value.trim();
      if (!content) return;
      const isOrder = /^[0-9]{6}[A-Z0-9]{8}$/.test(String(id));
      const isRet = /^[0-9]{6}[A-Z0-9]{9}$/.test(String(id));
      const product = isOrder || isRet ? '' : (name ? `${id} - ${name}` : id);
      notes.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(), date: today(), content, product, order: isOrder ? id : '', orderUrl: isOrder ? location.origin + location.pathname : '', ret: isRet ? id : '', retUrl: isRet ? location.origin + location.pathname : '', status: 'Cần làm', ...(context || {}) });
      chrome.storage.local.set({ [KEY]: notes });
      openPop(id, anchor, name, rowContext);
    };
    pop.querySelector('.add button').onclick = add;
    inp.onkeydown = (e) => { if (e.key === 'Enter') add(); };
    inp.focus();
  }
  document.addEventListener('mousedown', (e) => {
    const pop = document.getElementById('qlsp-nb-pop');
    if (pop && !pop.contains(e.target) && !e.target.closest('.qlsp-nb')) closePop();
  }, true);

  // Kéo nút nổi đi chỗ khác (nhớ vị trí theo máy)
  const POS_KEY = 'qlsp_nb_fab_pos';
  function makeDraggable(el) {
    try { const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); if (p) { el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; el.style.right = 'auto'; } } catch (e) { /* bỏ qua */ }
    el.style.cursor = 'grab';
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top, sx = e.clientX, sy = e.clientY;
      let moved = false;
      const mv = (ev) => {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 4) return;
        moved = true;
        const x = Math.max(0, Math.min(innerWidth - el.offsetWidth, ev.clientX - dx));
        const y = Math.max(0, Math.min(innerHeight - el.offsetHeight, ev.clientY - dy));
        el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.right = 'auto';
        el.style.cursor = 'grabbing';
      };
      const up = () => {
        removeEventListener('mousemove', mv); removeEventListener('mouseup', up);
        el.style.cursor = 'grab';
        if (moved) { el.__dragged = true; try { localStorage.setItem(POS_KEY, JSON.stringify({ x: parseInt(el.style.left, 10), y: parseInt(el.style.top, 10) })); } catch (e) { /* bỏ qua */ } }
      };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
      e.preventDefault();
    });
  }

  const paint = (el, list) => {
    const open = openCount(list);
    el.classList.toggle('done', open === 0);
    el.textContent = `📝${list.length}`;
    el.title = `${list.length} ghi chú (${open} chưa xong) — bấm để xem`;
  };

  function render() {
    if (/^\/portal\/sale\/returnrefundcancel\/?$/.test(location.pathname)) {
      document.querySelectorAll('.shopee-ext-return-btn-container').forEach((wrap) => {
        const order = wrap.dataset.shopeeQlspForOrder;
        if (!order) return;
        let card = wrap.parentElement;
        while (card && card !== document.body && !card.querySelector('.return-item-main-content, .item-return-logistic, .item-product')) {
          const parent = card.parentElement;
          if (!parent || parent.querySelectorAll('.shopee-ext-return-btn-container').length > 1) break;
          card = parent;
        }
        if (!card || card === document.body) return;
        const retNode = card.querySelector('.return-id .id-content, .return-id');
        const ret = ((retNode?.textContent || '').match(/\b\d{6}[A-Z0-9]{8,9}\b/) || [])[0] || '';
        const links = [...card.querySelectorAll('a[href]')];
        const orderUrl = links.find(a => /\/portal\/sale\/order\/\d+/.test(a.pathname))?.href
          || `https://banhang.shopee.vn/portal/sale/order?search=${encodeURIComponent(order)}`;
        const retUrl = links.find(a => /\/portal\/sale\/(?:return|returnrefundcancel)\/\d+/.test(a.pathname))?.href
          || `https://banhang.shopee.vn/portal/sale/returnrefundcancel?keyword=${encodeURIComponent(ret || order)}`;
        const product = [...card.querySelectorAll('.item-product .item-name, .product-name, .item-product-name, .item-name')]
          .map(el => (el.getAttribute('title') || el.textContent || '').trim()).filter(Boolean);
        const context = { order, ret, orderUrl, retUrl, product: [...new Set(product)].join('\n') };
        let badge = wrap.querySelector('.qlsp-nb');
        if (!badge) {
          badge = document.createElement('button');
          badge.type = 'button'; badge.className = 'qlsp-nb';
          badge.style.marginLeft = '6px';
          wrap.appendChild(badge);
        }
        badge.onclick = (e) => {
          e.preventDefault(); e.stopPropagation();
          openPop(ret || order, badge, '', context);
        };
        const list = ret ? notesOf(ret) : notesOf(order);
        // Avoid repeatedly mutating the DOM while Shopee observes its cards.
        const signature = `${ret || order}:${list.length}:${openCount(list)}`;
        if (badge.dataset.signature !== signature) {
          badge.dataset.signature = signature;
          paint(badge, list);
          if (!list.length) badge.textContent = '📝 Ghi chú';
        }
      });
    }
    // Trang sửa sản phẩm
    let m = location.pathname.match(/^\/portal\/product\/(\d+)/);
    // Trang chi tiết đơn hàng: ghi chú theo mã đơn (đọc "Mã đơn hàng" trên trang)
    if (!m && /^\/portal\/sale\/order\/\d+/.test(location.pathname)) {
      const sn = (document.body.innerText.match(/Mã đơn hàng\s*:?\s*([0-9]{6}[A-Z0-9]{8})/) || [])[1];
      if (sn) m = [sn, sn];
    }
    // Trang chi tiết trả hàng: ghi chú theo mã trả hàng (6 số + 9 ký tự)
    if (!m && /^\/portal\/sale\/(?:return|returnrefundcancel)\/\d+/.test(location.pathname)) {
      const rt = returnContext()?.ret;
      if (rt) m = [rt, rt];
    }
    let fab = document.getElementById('qlsp-nb-fab');
    if (m) {
      const id = m[1];
      if (!fab) {
        fab = document.createElement('span');
        fab.id = 'qlsp-nb-fab';
        fab.className = 'qlsp-nb';
        fab.title = 'Bấm để xem ghi chú · kéo để di chuyển';
        makeDraggable(fab);
        document.body.appendChild(fab);
      }
      fab.onclick = () => { if (fab.__dragged) { fab.__dragged = false; return; } openPop(id, fab, (document.querySelector('.product-edit-form input, input[placeholder*="Tên sản phẩm"]') || {}).value || ''); };
      const list = notesOf(id);
      paint(fab, list);
      if (!list.length) fab.textContent = '📝 Ghi chú';
    } else if (fab) fab.remove();

    // Danh sách sản phẩm: thẻ có nút thao tác nhanh của tool
    if (/^\/portal\/product\/list/.test(location.pathname)) {
      document.querySelectorAll('.shopee-qlsp-product-list-actions').forEach((wrap) => {
        let card = wrap.parentElement;
        let a = null;
        for (let i = 0; i < 6 && card && !a; i++) { a = card.querySelector('a[href*="/portal/product/"]'); if (!a) card = card.parentElement; }
        const id = a && (a.getAttribute('href').match(/\/portal\/product\/(\d+)/) || [])[1];
        let b = wrap.querySelector(':scope > .qlsp-nb');
        const list = id ? notesOf(id) : [];
        if (!list.length) { if (b) b.remove(); return; }
        if (!b) {
          b = document.createElement('span');
          b.className = 'qlsp-nb';
          b.style.gridColumn = '1 / -1';
          b.style.justifySelf = 'start';
          b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openPop(b.dataset.id, b); });
          wrap.prepend(b);
        }
        b.dataset.id = id;
        paint(b, list);
      });
    }
  }

  let t = null;
  const schedule = () => { if (!t) t = setTimeout(() => { t = null; render(); }, 500); };
  chrome.storage.local.get([KEY], (st) => { notes = Array.isArray(st[KEY]) ? st[KEY] : []; schedule(); });
  chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c[KEY]) { notes = c[KEY].newValue || []; schedule(); } });
  new MutationObserver((ms) => { if (ms.every((m) => m.target.closest && m.target.closest('#qlsp-nb-pop,.qlsp-nb'))) return; schedule(); }).observe(document.documentElement, { childList: true, subtree: true });
})();
