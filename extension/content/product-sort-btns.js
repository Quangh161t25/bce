// Danh sách sản phẩm: thay ô chọn "Sắp xếp theo gợi ý / mới nhất" bằng 2 nút bấm thẳng.
(() => {
  if (window.__qlspSortBtns) return;
  window.__qlspSortBtns = true;
  const OPTS = [['Gợi ý', 'Sắp xếp theo gợi ý'], ['Mới nhất', 'Sắp xếp theo mới nhất']];
  const css = document.createElement('style');
  css.textContent = `.qlsp-sortbtns{display:inline-flex;gap:0;margin-right:8px;border:1px solid #d9d9d9;border-radius:4px;overflow:hidden;vertical-align:middle}
.qlsp-sortbtns button{border:0;background:#fff;color:#333;padding:5px 12px;font-size:13px;cursor:pointer}
.qlsp-sortbtns button+button{border-left:1px solid #d9d9d9}
.qlsp-sortbtns button.on{background:#ee4d2d;color:#fff;font-weight:600}
.qlsp-sort-hidden{position:absolute!important;opacity:0!important;pointer-events:none!important;width:1px!important;overflow:hidden!important}`;
  document.documentElement.appendChild(css);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function choose(label) {
    const btn = document.querySelector('.list-header .extra-sort-by-btn');
    if (!btn) return;
    btn.click();
    for (let i = 0; i < 15; i++) {
      await sleep(100);
      const li = [...document.querySelectorAll('li.eds-dropdown-item')].find((x) => x.textContent.trim() === label);
      if (li) { li.click(); return; }
    }
  }

  function mount() {
    if (!/\/portal\/product\/list\//.test(location.pathname)) return;
    const btn = document.querySelector('.list-header .extra-sort-by-btn');
    if (!btn) return;
    const dd = btn.closest('.eds-dropdown');
    const cur = btn.textContent.trim();
    let box = dd.parentElement.querySelector(':scope > .qlsp-sortbtns');
    if (!box) {
      box = document.createElement('span');
      box.className = 'qlsp-sortbtns';
      box.innerHTML = OPTS.map(([t, full]) => `<button type="button" data-l="${full}">${t}</button>`).join('');
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b || b.classList.contains('on')) return;
        choose(b.dataset.l);
      });
      dd.before(box);
      dd.classList.add('qlsp-sort-hidden');
    }
    box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.l === cur));
  }
  let t = null;
  new MutationObserver(() => { if (!t) t = setTimeout(() => { t = null; mount(); }, 300); }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  mount();
})();
