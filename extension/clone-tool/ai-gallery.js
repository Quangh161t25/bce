// Khung "Ảnh đã tạo từ ChatGPT / Gemini" cuối trang Sao chép sản phẩm:
// mỗi ảnh bìa AI gửi về (aiCoverImage) được lưu vào scl_ai_gallery (20 ảnh gần nhất).
// Bấm ảnh → dùng lại làm ảnh bìa cho sản phẩm đang mở.
(() => {
  const box = document.getElementById('aiGallery');
  if (!box) return;
  const KEY = 'scl_ai_gallery';
  const MAX = 20;
  const LOCAL = ['paste', 'drop', 'file', 'gallery'];
  const sig = (u) => String(u || '').length + ':' + String(u || '').slice(-80);
  let list = [];
  const sel = new Set(); // chỉ số ảnh đang tick
  const MAX_MAIN = 8;

  const paintBtns = () => {
    document.getElementById('aiGalToMain').textContent = `🖼️ Thêm vào ảnh bìa (${sel.size})`;
    document.getElementById('aiGalToDesc').textContent = `📝 Thêm vào mô tả (${sel.size})`;
  };
  const render = () => {
    paintBtns();
    document.getElementById('aiGalCount').textContent = list.length ? `(${list.length})` : '';
    box.innerHTML = list.length ? list.map((g, i) => `
      <div style="position:relative;border:${sel.has(i) ? '2px solid #0ea5e9' : '1px solid #e2e8f0'};border-radius:6px;overflow:hidden;background:#fff">
        <input type="checkbox" data-sel="${i}" ${sel.has(i) ? 'checked' : ''} title="Chọn ảnh" style="position:absolute;top:4px;left:4px;width:16px;height:16px;margin:0;z-index:2;cursor:pointer">
        <img src="${g.dataUrl}" data-use="${i}" title="Bấm để dùng làm ảnh bìa" style="width:100%;aspect-ratio:1;object-fit:cover;display:block;cursor:pointer">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:1px 4px;font-size:10px;color:#64748b">
          <span>${new Date(g.timestamp).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span>
          <span><a href="#" data-dl="${i}" title="Tải về" style="text-decoration:none">⬇</a> <a href="#" data-del="${i}" title="Xoá" style="text-decoration:none;color:#dc2626">✕</a></span>
        </div>
      </div>`).join('') : '<div class="muted" style="grid-column:1/-1;font-size:12px">Chưa có ảnh. Bấm "Mở AI" / "⚡ Tự động" để tạo.</div>';
  };
  const save = () => chrome.storage.local.set({ [KEY]: list });

  function addFrom(img) {
    if (!img || !img.dataUrl || LOCAL.includes(img.source)) return;
    const s = sig(img.dataUrl);
    if (list.some((g) => sig(g.dataUrl) === s)) return;
    list.unshift({ dataUrl: img.dataUrl, timestamp: img.timestamp || Date.now(), productId: img.productId || '' });
    list = list.slice(0, MAX);
    save(); render();
  }

  chrome.storage.local.get([KEY, 'aiCoverImage'], (st) => {
    list = Array.isArray(st[KEY]) ? st[KEY] : [];
    render();
    addFrom(st.aiCoverImage);
  });
  chrome.storage.onChanged.addListener((c, a) => {
    if (a !== 'local') return;
    if (c.aiCoverImage) addFrom(c.aiCoverImage.newValue);
    if (c[KEY]) { list = c[KEY].newValue || []; render(); }
  });

  box.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.sel != null) {
      const i = +t.dataset.sel;
      if (t.checked) sel.add(i); else sel.delete(i);
      render();
      return;
    }
    if (t.dataset.use != null) {
      const g = list[+t.dataset.use]; if (!g) return;
      const cur = window.__sclCurrent;
      // chọn tay → huỷ luồng ⚡ Tự động đang chờ (không để tự đăng ngay khi đổi ảnh)
      chrome.storage.local.remove('aiAutoFlow');
      chrome.storage.local.set({ aiCoverImage: { dataUrl: g.dataUrl, timestamp: Date.now(), source: 'gallery', productId: cur ? cur.itemId : g.productId } });
    } else if (t.dataset.dl != null) {
      e.preventDefault();
      const g = list[+t.dataset.dl]; if (!g) return;
      const a = document.createElement('a');
      a.href = g.dataUrl; a.download = `anh-bia-ai-${g.productId || ''}-${g.timestamp}.png`; a.click();
    } else if (t.dataset.del != null) {
      e.preventDefault();
      list.splice(+t.dataset.del, 1); sel.clear(); save(); render();
    }
  });
  document.getElementById('aiGalClear').onclick = () => { if (confirm('Xoá hết ảnh đã lưu trong khung này?')) { list = []; sel.clear(); save(); render(); } };

  // Ghi danh sách ảnh sẽ thêm khi bấm "Sao chép sang Shopee" (dùng 1 lần cho sản phẩm đăng kế tiếp)
  const picked = () => [...sel].sort((a, b) => a - b).map((i) => list[i] && list[i].dataUrl).filter(Boolean);
  // Đưa ảnh đã chọn vào trang sửa / thêm sản phẩm Shopee đang mở (giống nút ở tab Ảnh AI & API).
  // Không có trang sửa đang mở → ghi chờ, áp dụng khi bấm "Sao chép sang Shopee".
  async function findEditTab() {
    const tabs = await chrome.tabs.query({ url: 'https://banhang.shopee.vn/portal/product/*' });
    return tabs.filter((t) => /\/portal\/product\/(\d+|new)(?:[/?#]|$)/.test(t.url || ''))
      .sort((a, b) => (b.active - a.active) || ((b.lastAccessed || 0) - (a.lastAccessed || 0)))[0] || null;
  }
  async function toJpeg(dataUrl) {
    try {
      const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
      const sc = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
      const c = new OffscreenCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
      const b = await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
      return await new Promise((r) => { const fr = new FileReader(); fr.onloadend = () => r(fr.result); fr.readAsDataURL(b); });
    } catch (e) { return dataUrl; }
  }
  async function push(kind, btn) {
    const p = picked();
    if (!p.length) return alert('Tick chọn ảnh trước (ô vuông góc trái mỗi ảnh), hoặc kéo / dán ảnh vào khung này.');
    if (kind === 'main' && p.length > MAX_MAIN) return alert(`Ảnh bìa chỉ chọn tối đa ${MAX_MAIN} ảnh (đang chọn ${p.length}).`);
    const label = btn.textContent;
    btn.disabled = true;
    try {
      const tab = await findEditTab();
      if (!tab) {
        alert('Chưa mở trang sửa / thêm sản phẩm Shopee. Mở trang sửa sản phẩm rồi bấm lại.');
        return;
      } else {
        btn.textContent = 'Đang chuẩn bị ảnh…';
        const files = [];
        for (let i = 0; i < p.length; i++) files.push({ name: `ai-${i + 1}.jpg`, type: 'image/jpeg', lastModified: Date.now(), dataUrl: await toJpeg(p[i]) });
        btn.textContent = 'Đang đưa vào trang…';
        const res = await chrome.tabs.sendMessage(tab.id, kind === 'main'
          ? { type: 'UPLOAD_PRODUCT_IMAGES', files, replaceLast: true }
          : { type: 'UPLOAD_DESCRIPTION_IMAGES', files });
        if (res && (res.ok === false || res.error)) throw new Error(res.error || res.message || 'Trang Shopee không nhận ảnh');
        await chrome.tabs.update(tab.id, { active: true });
      }
      sel.clear(); render();
    } catch (e) {
      alert('Không đưa được ảnh: ' + (e.message || e) + ' (F5 trang sửa sản phẩm rồi thử lại)');
    } finally { btn.disabled = false; btn.textContent = label; paintBtns(); }
  }
  const btnMain = document.getElementById('aiGalToMain');
  const btnDesc = document.getElementById('aiGalToDesc');
  btnMain.onclick = () => push('main', btnMain);
  btnDesc.onclick = () => push('desc', btnDesc);

  // Kéo thả / dán (Ctrl+V khi chuột trong khung) ảnh vào khung
  const card = document.getElementById('aiGalleryCard') || box;
  const addFiles = (files) => [...files].filter((f) => f.type.startsWith('image/')).forEach((f) => {
    const fr = new FileReader();
    fr.onload = () => {
      list.unshift({ dataUrl: fr.result, timestamp: Date.now(), productId: (window.__sclCurrent && window.__sclCurrent.itemId) || '' });
      list = list.slice(0, MAX); sel.clear(); save(); render();
    };
    fr.readAsDataURL(f);
  });
  card.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); card.style.outline = '2px dashed #0ea5e9'; });
  card.addEventListener('dragleave', () => { card.style.outline = ''; });
  card.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); card.style.outline = ''; addFiles(e.dataTransfer.files); });
  let over = false;
  card.addEventListener('mouseenter', () => { over = true; });
  card.addEventListener('mouseleave', () => { over = false; });
  document.addEventListener('paste', (e) => {
    if (!over) return;
    const fs = [...(e.clipboardData && e.clipboardData.files) || []];
    if (fs.length) { e.preventDefault(); e.stopImmediatePropagation(); addFiles(fs); }
  }, true);
  // Không còn "ghi chờ": ảnh chỉ đưa vào khi bạn bấm nút, không tự thêm khi sao chép / tự động
  chrome.storage.local.remove(['scl_extra_main', 'scl_extra_desc']);
})();
