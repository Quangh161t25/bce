// Lấy dữ liệu Zalo bằng API Zalo Web (phiên đăng nhập sẵn có của tab chat.zalo.me) — không cuộn, không mở hội thoại.
// zaloFetch chạy BÊN TRONG trang chat.zalo.me (chrome.scripting.executeScript, world MAIN), phải tự chứa mọi thứ.
// opts: { friends: true } → { ok, friends:[{id,name,zaloName,phone,avatar}] }
//       { messages: { convs, perConv } } → { ok, messages:[{msgId,convId,conv,kind,sender,text,time}], done:[...] }
// Tin nhóm: API cm/getrecentv2. Tin chat riêng: Zalo không có API lịch sử 1-1 trên web → đọc kho Zalo Web lưu trong trình duyệt.
async function zaloFetch(opts) {
  const MAX_ALL = 500; // "0 = tất cả": tối đa 500 tin mới nhất mỗi cuộc (tránh quá nặng/quá giờ)
  try {
    const res = await (async () => {
  const ZCID_KEY = '3FC4F0D2AB50057BCE0D90D9187A22B1', ZPW_VER = '690', ZPW_TYPE = '30';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const unq = (v) => String(v == null ? '' : v).replace(/^"|"$/g, '');

  // ---------- MD5 ----------
  function md5(str) {
    const b = new TextEncoder().encode(str);
    const n = ((b.length + 8) >> 6) + 1, w = new Uint32Array(n * 16);
    for (let i = 0; i < b.length; i++) w[i >> 2] |= b[i] << ((i % 4) * 8);
    w[b.length >> 2] |= 0x80 << ((b.length % 4) * 8);
    w[n * 16 - 2] = b.length * 8;
    const K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
    let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
    for (let o = 0; o < w.length; o += 16) {
      let [A, B, C, D] = [a0, b0, c0, d0];
      for (let i = 0; i < 64; i++) {
        let F, g; const r = i >> 4;
        if (r === 0) { F = (B & C) | (~B & D); g = i; }
        else if (r === 1) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (r === 2) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        const t = D; D = C; C = B;
        const x = (A + F + K[i] + w[o + g]) >>> 0, s = S[r * 4 + (i % 4)];
        B = (B + ((x << s) | (x >>> (32 - s)))) >>> 0; A = t;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    return [a0, b0, c0, d0].map((v) => [0, 8, 16, 24].map((s) => ((v >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('');
  }

  // ---------- AES-CBC, IV = 0, PKCS7 ----------
  const b64ToBytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const bytesToB64 = (u) => { let s = ''; u.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); };
  const IV = new Uint8Array(16);
  const keyOf = (raw) => crypto.subtle.importKey('raw', raw, 'AES-CBC', false, ['encrypt', 'decrypt']);
  async function enc(rawKey, text, hex) {
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: IV }, await keyOf(rawKey), new TextEncoder().encode(text)));
    return hex ? [...ct].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase() : bytesToB64(ct);
  }
  async function dec(rawKey, b64) {
    try { b64 = decodeURIComponent(b64); } catch (_) {}
    const pt = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: IV }, await keyOf(rawKey), b64ToBytes(b64));
    return new TextDecoder().decode(pt);
  }
  const utf8 = (s) => new TextEncoder().encode(s);

  // ---------- Đăng nhập phiên (getLoginInfo) ----------
  const imei = unq(localStorage.getItem('z_uuid') || localStorage.getItem('sh_z_uuid'));
  if (!imei) return { ok: false, error: 'Chưa đăng nhập Zalo Web (không thấy z_uuid). Hãy đăng nhập chat.zalo.me rồi thử lại.' };
  const ts = Date.now();
  const zcid = await enc(utf8(ZCID_KEY), `30,${imei},${ts}`, true);
  const zcidExt = Math.random().toString(16).slice(2, 2 + 6 + Math.floor(Math.random() * 7));
  const split = (s) => { const e = [], o = []; [...s].forEach((c, i) => (i % 2 ? o : e).push(c)); return { e, o }; };
  const m5 = split(md5(zcidExt).toUpperCase()), zc = split(zcid);
  const encKey = m5.e.slice(0, 8).join('') + zc.e.slice(0, 12).join('') + zc.o.reverse().slice(0, 12).join('');
  const lp = { zcid, zcid_ext: zcidExt, enc_ver: 'v2', params: await enc(utf8(encKey), JSON.stringify({ computer_name: 'Web', imei, language: 'vi', ts }), false), type: '30', client_version: '658', nretry: '0' };
  lp.signkey = md5('zsecuregetlogininfo' + Object.keys(lp).sort().map((k) => lp[k]).join(''));
  const lr = await fetch(`https://wpa.chat.zalo.me/api/login/getLoginInfo?${new URLSearchParams(lp)}`, { credentials: 'include' }).then((r) => r.json());
  if (lr.error_code !== 0) return { ok: false, error: `Zalo từ chối phiên đăng nhập (${lr.error_code}: ${lr.error_message || ''}). Hãy tải lại chat.zalo.me.` };
  const login = JSON.parse(await dec(utf8(encKey), lr.data));
  const L = login.data && typeof login.data === 'object' ? login.data : login;
  const sk = b64ToBytes(L.zpw_enk || login.zpw_enk);
  const me = String(L.uid || L.zpw_uid || '');
  const map = L.zpw_service_map_v3 || login.zpw_service_map_v3 || {};
  const host = (keys, def) => { for (const k of keys) if (Array.isArray(map[k]) && map[k][0]) return map[k][0]; return def; };
  const qs = `zpw_ver=${ZPW_VER}&zpw_type=${ZPW_TYPE}&nretry=0`;
  async function readResp(r) {
    const j = await r.json();
    if (j.error_code !== 0) throw new Error(`${j.error_code} ${j.error_message || ''}`);
    return unwrap(await deep(j.data));
  }
  // Gỡ mọi lớp: chuỗi mã hoá → chuỗi JSON → chuỗi JSON lồng nhau → object
  async function deep(d) {
    for (let k = 0; k < 5 && typeof d === 'string'; k++) {
      const t = d.trim();
      if (!t) return null;
      if (/^[{["]/.test(t)) {
        try { d = JSON.parse(t); continue; } catch (_) {}
        const a = t.indexOf('{'), b = t.lastIndexOf('}');
        if (a >= 0 && b > a) { try { d = JSON.parse(t.slice(a, b + 1)); continue; } catch (_) {} }
        try { d = JSON.parse(t.slice(a, b + 1).replace(/\\"/g, '"')); continue; } catch (_) {}
        return t;
      }
      try { d = await dec(sk, t); } catch (_) { return t; }
    }
    return d;
  }
  async function unwrap(d) {
    for (let k = 0; k < 4 && d && typeof d === 'object' && !Array.isArray(d) && d.error_code !== undefined && d.data !== undefined; k++) d = await deep(d.data);
    if (d && typeof d === 'object' && !Array.isArray(d)) {
      for (const key of ['data', 'groupMsgs', 'msgs']) if (typeof d[key] === 'string') d[key] = await deep(d[key]);
    }
    return d;
  }
  const apiGet = async (url, params) => readResp(await fetch(`${url}?${qs}&params=${encodeURIComponent(await enc(sk, JSON.stringify(params), false))}`, { credentials: 'include' }));
  const apiPost = async (url, params) => readResp(await fetch(`${url}?${qs}`, {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `params=${encodeURIComponent(await enc(sk, JSON.stringify(params), false))}`
  }));

  // ---------- Bạn bè ----------
  async function getFriends() {
    const hosts = [host(['friend'], ''), 'https://tt-friend-wpa.chat.zalo.me', 'https://tt-profile-wpa.chat.zalo.me'].filter(Boolean);
    let last;
    for (const h of [...new Set(hosts)]) {
      try {
        const d = await apiGet(`${h}/api/social/friend/getfriends`, { incInvalid: 1, page: 1, count: 20000, avatar_size: 120, actiontime: 0, imei });
        return Array.isArray(d) ? d : (d && d.data) || [];
      } catch (e) { last = e; }
    }
    throw new Error('API bạn bè lỗi: ' + (last && last.message));
  }

  // Tài khoản Zalo đang đăng nhập (tên + uid) — lưu kèm mọi dòng sheet
  let meName = '';
  try {
    const pr = await apiGet(`${host(['profile'], 'https://tt-profile-wpa.chat.zalo.me')}/api/social/profile/me-v2`, {});
    const P = (pr && (pr.profile || pr.data || pr)) || {};
    meName = P.displayName || P.zaloName || P.name || '';
  } catch (_) {}
  if (!meName) { try { meName = (JSON.parse(localStorage.getItem('qlsp_zalo_me') || '{}').name) || ''; } catch (_) {} }
  const account = meName ? `${meName} (${me})` : me;
  try { localStorage.setItem('qlsp_zalo_me', JSON.stringify({ uid: me, name: meName })); } catch (_) {}
  const out = { ok: true, me, account };
  const friendsRaw = await getFriends();
  const fName = new Map(friendsRaw.map((f) => [String(f.userId), f.displayName || f.zaloName || '']));
  if (opts.friends) {
    out.friends = friendsRaw
      .filter((f) => f && f.userId && f.isValid !== 0 && f.isBlocked !== 1 && (f.accountStatus == null || f.accountStatus === 0))
      .map((f) => ({ account, id: String(f.userId), name: f.displayName || f.zaloName || '', zaloName: f.zaloName || '', phone: f.phoneNumber || '', avatar: f.avatar || '' }))
      .filter((f) => f.name);
  }
  if (!opts.messages) return out;

  const nConv = opts.messages.convs, nMsg = opts.messages.perConv;
  const textOf = (c) => {
    if (c == null) return '';
    if (typeof c === 'string') { try { const j = JSON.parse(c); if (j && typeof j === 'object') return textOf(j); } catch (_) {} return c; }
    if (typeof c === 'object') return c.title || c.description || c.msg || c.href || '[Đính kèm]';
    return String(c);
  };
  const fmt = (t) => (t ? new Date(+t).toLocaleString('vi-VN') : '');
  // Nội dung tin: chữ thường → giữ nguyên; ảnh/video/tệp/ghi âm → "[Loại] link"
  const msgText = (raw, type) => {
    type = String(type || '');
    let c = raw;
    if (typeof c === 'string') { try { const j = JSON.parse(c); if (j && typeof j === 'object') c = j; } catch (_) {} }
    let label = /photo|image/i.test(type) ? '[Hình ảnh]' : /video/i.test(type) ? '[Video]' : /voice|audio/i.test(type) ? '[Ghi âm]'
      : /sticker/i.test(type) ? '[Sticker]' : /file|share\.file/i.test(type) ? '[Tệp]' : /link/i.test(type) ? '[Link]' : '';
    if (typeof c === 'string') return label && /^https?:/i.test(c) ? `${label} ${c}` : c;
    if (!c || typeof c !== 'object') return label || (c == null ? '' : String(c));
    let pr = c.params;
    if (typeof pr === 'string') { try { pr = JSON.parse(pr); } catch (_) { pr = null; } }
    pr = pr && typeof pr === 'object' ? pr : {};
    const url = [pr.hd, pr.rawUrl, pr.videoUrl, pr.fileUrl, pr.url, c.href, c.normalUrl, c.hdUrl, c.oriUrl, c.url, pr.thumbUrl, c.thumb, c.thumbUrl]
      .find((u) => typeof u === 'string' && /^https?:\/\//i.test(u)) || '';
    const title = [c.title, c.description, c.msg, pr.fileName, c.fileName, pr.text].find((x) => typeof x === 'string' && x.trim()) || '';
    if (!label) {
      if (pr.fileName || c.fileName || pr.fileExt || pr.fileSize) label = '[Tệp]';
      else if (pr.duration && /mp4|video/i.test(url)) label = '[Video]';
      else if (pr.duration) label = '[Ghi âm]';
      else if (url && /\.(jpe?g|png|gif|webp)(\?|$)/i.test(url)) label = '[Hình ảnh]';
      else if (c.catId != null || c.spriteUrl) label = '[Sticker]';
    }
    if (label) return [label, title && title !== url ? title : '', url].filter(Boolean).join(' ');
    return title || url || '[Đính kèm]';
  };

  // ---------- Danh sách nhóm (API) ----------
  const groups = new Map();
  try {
    const gHost = host(['group'], 'https://tt-group-wpa.chat.zalo.me');
    const lg = await readResp(await fetch(`${host(['group_poll', 'group'], gHost)}/api/group/getlg/v4?zpw_ver=${ZPW_VER}&zpw_type=${ZPW_TYPE}`, { credentials: 'include' }));
    let gv = lg && (lg.gridVerMap || (lg.data && lg.data.gridVerMap));
    if (typeof gv === 'string') { try { gv = JSON.parse(gv); } catch (_) { gv = {}; } }
    const ids = Object.keys(gv || {});
    for (let i = 0; i < ids.length; i += 20) {
      const v = {}; ids.slice(i, i + 20).forEach((id) => { v[id] = 0; });
      const mg = await apiPost(`${gHost}/api/group/getmg-v2`, { gridVerMap: JSON.stringify(v) });
      const info = (mg && (mg.gridInfoMap || (mg.data && mg.data.gridInfoMap))) || {};
      Object.entries(info).forEach(([id, g]) => groups.set(String(id), g.name || g.displayName || `Nhóm ${id}`));
      ids.slice(i, i + 20).forEach((id) => { if (!groups.has(id)) groups.set(id, `Nhóm ${id}`); });
      await sleep(300);
    }
  } catch (e) { out.warn = 'Không lấy được danh sách nhóm: ' + e.message; }

  // ---------- Kho tin nhắn Zalo Web trong trình duyệt (có cả chat riêng lẫn nhóm) ----------
  // Mỗi tin có thể ghi mã hội thoại ở nhiều trường; mã nhóm dạng "g123"; giờ có thể tính bằng giây.
  const norm = (v) => (v == null ? '' : String(v).trim().replace(/^"|"$/g, ''));
  const bare = (v) => norm(v).replace(/^g/i, '');
  const pickF = (r, keys) => { for (const k of keys) { const v = r[k]; if (v != null && v !== '') return v; } return ''; };
  const myId = me || norm(localStorage.getItem('sh_zlast_uid'));
  const diag = { errors: [], apiOk: 0, stores: '', records: 0 };
  const local = new Map(); // threadId → { isGroup, last, list }
  // Zalo Web mã hoá nội dung/tên trong kho trình duyệt. Thử các khoá sẵn có (khoá phiên + khoá dạng base64 trong localStorage);
  // khoá nào giải ra chữ đọc được thì dùng cho mọi tin. Không giải được → ghi "🔒".
  const looksEnc = (t) => typeof t === "string" && t.length >= 24 && !/\s/.test(t) && /^[A-Za-z0-9+/=_-]+$/.test(t);
  const readable = (t) => !!t && !/[\u0000-\u0008\uFFFD]/.test(t);
  const keyCands = [sk];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const v = unq(localStorage.getItem(localStorage.key(i)) || "");
      if (/^[A-Za-z0-9+/]{22,44}={0,2}$/.test(v)) { try { const b = b64ToBytes(v); if ([16, 24, 32].includes(b.length)) keyCands.push(b); } catch (_) {} }
    }
  } catch (_) {}
  let goodKey = null, keyTried = false;
  async function plain(v) {
    if (!looksEnc(v)) return v;
    if (!keyTried) {
      keyTried = true;
      for (const k of keyCands) { try { const t = await dec(k, v); if (readable(t)) { goodKey = k; break; } } catch (_) {} }
    }
    if (goodKey) { try { const t = await dec(goodKey, v); if (readable(t)) return t; } catch (_) {} }
    return null; // không giải được
  }
  diag.locked = 0;
  try {
    const dbs = indexedDB.databases ? await indexedDB.databases() : [];
    const names = dbs.map((d) => d.name).filter((n) => /^zdb_/i.test(n || ''));
    const dbName = names.find((n) => n === `zdb_${myId}`) || names.sort((a, b) => b.localeCompare(a))[0];
    if (dbName) {
      const db = await new Promise((res, rej) => { const r = indexedDB.open(dbName); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const stNames = [...db.objectStoreNames];
      diag.stores = stNames.join(',');
      const getAll = (n) => new Promise((res) => { const r = db.transaction([n], 'readonly').objectStore(n).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); });
      // tên người/nhóm lưu sẵn (bổ sung cho người không phải bạn bè)
      if (stNames.includes('friend')) (await getAll('friend')).forEach((f) => { const id = norm(f.userId); if (id && !fName.get(id)) fName.set(id, f.displayName || f.zaloName || ''); });
      if (stNames.includes('group')) (await getAll('group')).forEach((g) => { const id = bare(g.userId || g.groupId || g.id); if (id && !groups.has(id)) groups.set(id, g.displayName || g.name || `Nhóm ${id}`); });
      for (const st of stNames.filter((n) => /msg|message/i.test(n) && !/label|draft|pin|reaction/i.test(n))) {
        const all = await getAll(st);
        diag.records += all.length;
        for (const m of all) {
          if (!m || typeof m !== 'object') continue;
          const from = norm(pickF(m, ['uidFrom', 'fromUid', 'fromuid', 'senderUid', 'senderId', 'fromId', 'ownerId']));
          const to = norm(pickF(m, ['idTo', 'toUid', 'toId', 'receiverUid']));
          let thread = norm(pickF(m, ['threadId', 'conversationId', 'convId', 'groupId', 'grid']));
          const mine = from === '0' || (myId && from === myId);
          if (!thread) thread = /^g/i.test(to) || groups.has(bare(to)) ? to : (mine ? to : from);
          if (!thread || thread === '0' || thread === myId) thread = mine ? to : from;
          if (!thread) continue;
          const isGroup = /^g/i.test(thread) || groups.has(bare(thread)) || /^g/i.test(to);
          const id = bare(thread);
          let t = +pickF(m, ['sendDttm', 'ts', 'serverTime', 'sendTime', 'createdTime', 'timestamp', 'time']) || 0;
          if (t > 0 && t < 1e10) t *= 1000;
          const type = String(m.msgType || '');
          let raw = pickF(m, ['content', 'msg', 'message', 'text']);
          if (typeof raw === 'string' && looksEnc(raw)) { const pt = await plain(raw); if (pt == null) diag.locked++; raw = pt == null ? '🔒 (Zalo mã hoá nội dung)' : pt; }
          let dn = m.dName || '';
          if (looksEnc(dn)) dn = (await plain(dn)) || '';
          const text = msgText(raw, type) || (/photo|image/.test(type) ? '[Hình ảnh]' : /sticker/.test(type) ? '[Sticker]' : /file/.test(type) ? '[Tệp]' : '');
          if (!local.has(id)) local.set(id, { isGroup, last: 0, list: [], seen: new Set() });
          const c = local.get(id);
          if (isGroup) c.isGroup = true;
          const mid = norm(pickF(m, ['msgId', 'globalMsgId', 'cliMsgId', 'clientMsgId']));
          if (mid && c.seen.has(mid)) continue;
          if (mid) c.seen.add(mid);
          c.list.push({ msgId: mid, t, from: mine ? '0' : from, dName: dn, text });
          if (t > c.last) c.last = t;
        }
      }
      db.close();
    } else diag.stores = 'không thấy zdb_';
  } catch (e) { diag.errors.push('Kho trình duyệt: ' + e.message); }

  // ---------- Đọc qua bộ dữ liệu nội bộ của Zalo Web (Core.Message) → tin ĐÃ GIẢI MÃ, cả chat riêng lẫn nhóm ----------
  let msgTable = null, nativeErr = '';
  try {
    let wreq = null;
    const chunks = window.webpackJsonp;
    if (Array.isArray(chunks)) {
      const mk = 'qlsp_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      chunks.push([[mk], { [mk]: (_m, _e, r) => { wreq = r; } }, [[mk]]]);
      if (wreq) { try { delete wreq.m[mk]; delete wreq.c[mk]; } catch (_) {} }
    }
    if (!wreq) throw new Error('không truy cập được module Zalo Web');
    const tableOf = (mod) => { try { const x = mod && (mod.default || mod); const t = x && x.getInstance && x.getInstance(); return t && t.Core && t.Core.Message && typeof t.Core.Message.getAll === 'function' ? t.Core.Message : null; } catch (_) { return null; } };
    try { msgTable = tableOf(wreq('fsN4')); } catch (_) {}
    if (!msgTable && wreq.c) { // tên module có thể đổi khi Zalo cập nhật → dò trong các module đã nạp
      for (const k of Object.keys(wreq.c)) { msgTable = tableOf(wreq.c[k] && wreq.c[k].exports); if (msgTable) break; }
    }
    if (!msgTable) throw new Error('không tìm thấy Core.Message');
  } catch (e) { nativeErr = e.message; }
  const toPlain = (v) => { if (v == null) return v; try { return JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x))); } catch (_) { return String(v); } };
  const withTimeout = (pr) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('Zalo không phản hồi')), 15000))]);
  async function nativeRead(thread, limit) {
    if (!msgTable) return [];
    const range = { from: [thread, '0', ''], to: [thread, '9999999999999', '￿'], excludeFrom: false, excludeTo: false };
    const index = 'userId_sendDttm_msgId';
    let rows = null;
    try { rows = await withTimeout(msgTable.getAll(range, { index, direction: 'prev', limit, partition: thread })); } catch (_) {}
    if (!Array.isArray(rows) || !rows.length) {
      rows = await withTimeout(msgTable.getAll(range, { index, direction: 'next', limit: Math.max(limit * 2, 200), partition: thread }));
      rows = Array.isArray(rows) ? rows.slice(-limit) : [];
    }
    return rows.filter((r) => !(r.isRecalled === true || Number(r.msgType) === 20)).map((r) => {
      let t = Number(r.sendDttm || r.ts || 0); if (t > 0 && t < 1e10) t *= 1000;
      const from = norm(r.uidFrom != null ? r.uidFrom : r.fromUid);
      const type = String(r.originMsgType || r.msgType || '');
      const text = msgText(toPlain(r.content != null ? r.content : (r.message != null ? r.message : r.msg)), type);
      return { msgId: norm(r.msgId || r.globalMsgId || r.cliMsgId), t, from: from === '0' || from === myId ? '0' : from, dName: r.dName || '', text };
    });
  }
  diag.native = 0;

  // N cuộc hội thoại gần nhất (người + nhóm, xếp theo tin mới nhất) → lấy TẤT CẢ tin của mỗi cuộc
  let pick = [...local.entries()].sort((a, b) => b[1].last - a[1].last).slice(0, nConv).map(([id, c]) => ({ id, isGroup: c.isGroup }));
  if (!pick.length) pick = [...groups.keys()].slice(0, nConv).map((id) => ({ id, isGroup: true })); // trình duyệt chưa có tin → lấy nhóm từ API

  const cmHost = host(['group_cloud_message', 'group_cm', 'cm'], 'https://tt-group-cm.chat.zalo.me');
  const pickArr = (d) => {
    if (!d) return [];
    if (Array.isArray(d)) return d;
    const x = d.groupMsgs || d.msgs || d.messages || (d.data && (d.data.groupMsgs || d.data.msgs || d.data.messages)) || (Array.isArray(d.data) ? d.data : null);
    return Array.isArray(x) ? x : [];
  };
  out.messages = []; out.done = [];
  for (const p of pick) {
    const conv = p.isGroup ? groups.get(p.id) || `Nhóm ${p.id}` : fName.get(p.id) || `Người ${p.id}`;
    const byId = new Map();
    const add = (m) => { const k = m.msgId || `${m.t}|${m.from}|${m.text}`; const o = byId.get(k); if (!o || (/^🔒/.test(o.text) && !/^🔒/.test(m.text || ''))) byId.set(k, o ? { ...o, ...m, dName: m.dName || o.dName } : m); };
    // 1) Zalo Web đọc sẵn (đã giải mã) — ưu tiên
    try {
      const nat = await nativeRead(p.isGroup ? 'g' + p.id : p.id, nMsg > 0 ? nMsg : MAX_ALL);
      if (nat.length) diag.native++;
      nat.forEach(add);
    } catch (e) { diag.errors.push(`${conv}: ${e.message}`); }
    // 2) Kho trình duyệt (bù tin còn thiếu; tin mã hoá đã ghi 🔒, sẽ bị bản đọc được thay thế)
    (local.get(p.id) ? local.get(p.id).list : []).forEach(add);
    if (p.isGroup) { // bổ sung tin nhóm từ máy chủ Zalo (tối đa 50 tin gần nhất)
      for (const gm of ['9223372036854775808', 0]) {
        try {
          const arr = pickArr(await apiGet(`${cmHost}/api/cm/getrecentv2`, { groupId: p.id, globalMsgId: gm, count: 50, msgIds: [], imei, src: 3 }));
          arr.forEach((m) => {
            let t = +m.ts || +m.sendDttm || 0; if (t > 0 && t < 1e10) t *= 1000;
            const from = norm(m.uidFrom);
            add({ msgId: norm(m.msgId), t, from: from === myId ? '0' : from, dName: m.dName || '', text: msgText(m.content, m.msgType) });
          });
          if (arr.length) { diag.apiOk++; break; }
        } catch (e) { diag.errors.push(`${conv}: ${e.message}`); break; }
      }
      await sleep(400);
    }
    let msgs = [...byId.values()].filter((m) => m.text).sort((a, b) => a.t - b.t);
    msgs = msgs.slice(-(nMsg > 0 ? nMsg : MAX_ALL)); // 0 = tất cả (tối đa MAX_ALL)
    msgs.forEach((m) => out.messages.push({
      account, msgId: m.msgId, convId: p.id, conv, kind: p.isGroup ? 'Nhóm' : 'Người',
      sender: m.from === '0' ? 'Tôi' : (m.dName || fName.get(m.from) || m.from), text: m.text, time: fmt(m.t)
    }));
    out.done.push(`${p.isGroup ? '👥' : '👤'} ${conv} (${msgs.length})`);
  }
  const nPeople = [...local.values()].filter((c) => !c.isGroup).length;
  out.diag = `Kho trình duyệt: ${diag.records} tin, ${local.size} hội thoại (người ${nPeople}, nhóm ${local.size - nPeople}) · Đã chọn ${pick.length} cuộc · Nhóm lấy thêm từ API: ${diag.apiOk}`
    + ` · Đọc qua Zalo Web: ${msgTable ? diag.native + ' cuộc' : 'lỗi (' + nativeErr + ')'}`
    + (diag.locked && !msgTable ? ` · ${diag.locked} tin bị Zalo mã hoá (ghi 🔒)` : '')
    + (local.size ? '' : ` · Kho có: ${diag.stores}`)
    + (diag.errors.length ? ` · Lỗi: ${diag.errors.slice(0, 3).join(' | ')}` : '')
    + (out.warn ? ` · ${out.warn}` : '');
  return out;
    })();
    return JSON.parse(JSON.stringify(res, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
  } catch (e) {
    return { ok: false, error: 'Lỗi trong trang Zalo: ' + (e && e.message ? e.message : String(e)) };
  }
}
