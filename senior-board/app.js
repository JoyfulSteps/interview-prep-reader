// Senior Board — trang đọc. Dữ liệu nằm trong d/: nav.json (danh sách), c###.json (nội dung), h#.json (mục), t#.json (toàn văn).
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = s => String(s).normalize('NFC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const SRC = document.currentScript, BASE = SRC.src.replace(/[^/]*$/, '').replace(/\?.*$/, ''), VER = SRC.dataset.v ? '?v=' + SRC.dataset.v : '';
const root = document.documentElement, body = document.body, main = $('#main');
const TICK = '<svg viewBox="0 0 24 24" aria-label="Đã đọc"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>', STAR = '<svg viewBox="0 0 24 24" aria-label="Đã lưu"><path d="M7 4h10v16l-5-4-5 4z"/></svg>';
const ZOOM = '<button class="big" data-zoom aria-label="Xem lớn"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button>';

/* ---------- trạng thái của người đọc ---------- */
const KEY = 'senior-board-v1';
const S = { done: {}, star: {}, q: {}, pos: {}, ans: {}, last: ['', 0], set: {} };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
let db = null, uid = null, syncT = 0; const dirty = new Set();
function save(what) {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
  if (what) { dirty.add(what); clearTimeout(syncT); syncT = setTimeout(push, what === 'pos' ? 15000 : 2500); }
}
// done/star: id → thời điểm, số âm là đã bỏ. Mỗi bài làm là một bản ghi riêng.
const isOn = (k, id) => (S[k][id] || 0) > 0;
const flip = (k, id, on = !isOn(k, id)) => { S[k][id] = on ? Date.now() : -Date.now(); save('state'); };
let pushing = null;
async function push() {
  if (!db || pushing || !dirty.size) return; const jobs = new Set([...dirty].map(j => j === 'q' || j.startsWith('a:') ? j : 'state')); dirty.clear();
  pushing = (async () => {
    for (const j of jobs) try {
      if (j === 'q') await db.doc(`data/users/${uid}/cau-hoi`).set({ q: S.q });
      else if (j !== 'state') { const id = j.slice(2); await db.doc(`data/users/${uid}/a-${id}`).set({ id, text: S.ans[id][0], t: S.ans[id][1] }); }
      else { const pos = Object.fromEntries(Object.entries(S.pos).sort((a, b) => b[1][2] - a[1][2]).slice(0, 80)); await db.doc(`data/users/${uid}/state`).set({ done: S.done, star: S.star, pos, last: S.last }); }
    } catch { dirty.add(j); }
  })(); await pushing; pushing = null;
}
async function sync() {
  try {
    const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]); if (!d || !u) return;
    uid = await u.id(); if (!uid) return;
    const snap = await d.collection(`data/users/${uid}`).get(); let changed = false;
    for (const doc of snap.docs) { const v = doc.data();
      if (v.id) { if (!S.ans[v.id] || S.ans[v.id][1] < v.t) { S.ans[v.id] = [v.text, v.t]; changed = true; } continue; }
      for (const k of ['done', 'star', 'q']) for (const [id, t] of Object.entries(v[k] || {})) if (Math.abs(t) > Math.abs(S[k][id] || 0)) { S[k][id] = t; changed = true; }
      for (const [id, p] of Object.entries(v.pos || {})) if (!S.pos[id] || S.pos[id][2] < p[2]) S.pos[id] = [...p];
      if (v.last && v.last[1] > S.last[1]) { S.last = [...v.last]; changed = true; }
    }
    db = d; save(); if (changed && !cur.lesson) route(true); if (dirty.size) push();
  } catch {}
}
addEventListener('visibilitychange', () => { if (document.hidden) { keepPos(); push(); } });

/* ---------- hiển thị ---------- */
function applySet() {
  const s = S.set; if (s.mode) root.dataset.mode = s.mode; else delete root.dataset.mode;
  root.dataset.font = s.font || ''; root.dataset.wrap = s.wrap || '';
  s.size ? root.style.setProperty('--fs', s.size + 'px') : root.style.removeProperty('--fs');
  s.lh ? root.style.setProperty('--lh', s.lh) : root.style.removeProperty('--lh');
  root.style.setProperty('--ff', s.font === 'serif' ? 'Literata,Georgia,serif' : '"Be Vietnam Pro",system-ui,sans-serif');
  $$('#set-b fieldset').forEach(f => $$('button', f).forEach(b => { const on = (s[f.dataset.k] || '') === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }));
  const tc = $('meta[name=theme-color]'); if (tc) tc.content = getComputedStyle(body).backgroundColor;
}
applySet(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applySet);
$('#set-b').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = anchorAt(); S.set[b.parentNode.dataset.k] = b.dataset.v; applySet(); save(); if (a) backTo(a); });
const isDark = () => S.set.mode ? S.set.mode === 'dark' : root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;

/* ---------- hộp thoại ---------- */
const show = id => { const d = $(id); if (!d.open) d.showModal(); return d; };
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.close(); }));
let toastT; function toast(html, fn) { const t = $('#toast'); t.innerHTML = html; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 5000); const b = $('button', t); if (b) b.onclick = () => { t.hidden = true; fn(); }; }

/* ---------- dữ liệu ---------- */
let N, L = [], G = [], byId = new Map(); const shards = new Map();
async function getJSON(u) { for (let i = 0; ; i++) try { const r = await fetch(BASE + u + VER); if (!r.ok) throw new Error(r.status); return await r.json(); } catch (e) { if (i > 1) throw e; await new Promise(r => setTimeout(r, 600 * (i + 1))); } }
function shard(n) {
  if (!shards.has(n)) { const p = getJSON(`d/c${String(n).padStart(3, '0')}.json`); shards.set(n, p); p.catch(() => shards.delete(n)); if (shards.size > 8) shards.delete(shards.keys().next().value); }
  return shards.get(n);
}
const lessonData = async l => (await shard(l.s)).find(x => x.id === l.id);
const gname = g => g.n ? `Tuần ${g.n}` : g.name;
const ltitle = l => (l.code ? l.code + ' ' : '') + l.t;

/* ---------- điều hướng ---------- */
const cur = { hash: null, lesson: null, ex: 0, group: null, art: null, heads: [] };
const memY = {}; let via = 'back', want = null, trail = null;
addEventListener('click', e => {
  const a = e.target.closest('a[href]'); if (!a) return; const h = a.getAttribute('href');
  if (h[0] !== '#') return;
  if (a.target) return; via = 'link'; memY[cur.hash ?? ''] = scrollY;
  const inside = a.closest('article,.pre'); const to = parseHash(h.slice(1));
  if (inside && cur.lesson && to.lesson !== cur.lesson) trail = { hash: cur.hash, y: scrollY, label: cur.lesson.code || gname(cur.group), from: to.lesson };
  else if (!a.closest('#trail') && a.id !== 'trail' && to.lesson !== cur.lesson) trail = null;
  $$('dialog[open]').forEach(d => d.close());
  if (h.slice(1) === location.hash.slice(1)) { e.preventDefault(); route(); }
}, true);
function parseHash(h) {
  h = decodeURIComponent(h || ''); if (!h) return { home: 1 };
  if (h === 'da-luu') return { saved: 1 };
  const qm = h.match(/^(cau-hoi|tinh-huong)(?:-(.+))?$/); if (qm) return { view: qm[1], topic: qm[2] && QN.topics.find(t => t.id === qm[2]) };
  if (byId.has(h)) return { lesson: byId.get(h) };
  const m = h.match(/^(.*)-(s\d+|x\w+|q\d+)$/); if (m && byId.has(m[1])) { const l = byId.get(m[1]); return 'sq'.includes(m[2][0]) ? { lesson: l, sec: m[2] } : { lesson: l, ex: l.x.findIndex(x => x[0] === m[2].slice(1)) + 1 }; }
  const g = G.find(g => g.id === h); return g ? { group: g } : { home: 1 };
}
// Nút quay lại: về đúng trang vừa xem; mở thẳng từ link ngoài thì về trang cha.
let hops = 0; const canBack = () => self.navigation?.canGoBack ?? hops > 0;
function parentOf() { return cur.ex ? cur.lesson.id : cur.lesson ? cur.group.id : cur.topic ? cur.view : ''; }
$('#b-back').onclick = () => { if (canBack() && hops > 0) { memY[cur.hash ?? ''] = scrollY; via = 'back'; history.back(); } else { via = 'up'; location.replace('#' + parentOf()); } };
let turn = 0;
async function route(refresh) {
  const h = location.hash.slice(1), to = parseHash(h), me = ++turn, how = via; via = 'back'; if (cur.hash !== null && cur.hash !== h) hops = how === 'link' ? hops + 1 : how === 'up' ? hops : Math.max(0, hops - 1); keepPos(); const find = want; want = null;
  const same = to.lesson && to.lesson === cur.lesson && !to.ex && !cur.ex;
  cur.hash = h; closeFind();
  if (same && !refresh) { if (to.sec) jump(to.sec); else if (how === 'back') scrollTo(0, memY[h] || 0); else scrollTo(0, 0); if (find) startFind(find); drawTrail(); return; }
  cur.lesson = to.lesson || null; cur.ex = to.ex || 0; cur.group = to.group || (to.lesson && to.lesson.g) || null; cur.art = null; cur.heads = []; cur.view = to.view || ''; cur.topic = to.topic || null; feed = null;
  body.className = to.lesson && !to.ex ? 'les-v' : to.home || to.saved ? 'home-v' : to.view ? 'q-v' : ''; $('#prog').style.transform = 'scaleX(0)';
  $('#dock').hidden = !to.lesson && !to.topic; $('#toc').textContent = ''; drawTrail();
  $('#b-title').textContent = to.lesson ? `${gname(cur.group)} · ${to.lesson.code || 'Tổng quan'}` : to.group ? gname(to.group) : to.view ? VN[to.view] + (to.topic ? ': ' + to.topic.name : '') : 'Senior Board';
  $('#b-title').href = to.lesson ? '#' + cur.group.id : to.topic ? '#' + to.view : '#';
  $('#b-back').hidden = !!to.home; drawSide();
  if (to.home) { home(); restoreY(how, h); }
  else if (to.saved) { saved(); restoreY(how, h); }
  else if (to.group) { group(to.group); restoreY(how, h); }
  else if (to.view) { await (to.topic ? topicPage(to.view, to.topic, me, how, h) : hub(to.view, me)); if (me === turn && !to.topic) restoreY(how, h); }
  else {
    const l = to.lesson; dock(l);
    main.innerHTML = `<div class="wrap les"><p class="crumb">${crumb(l)}</p><h1>${esc(to.ex ? l.x[to.ex - 1][1] : l.t)}</h1><p class="load" style="padding:12px 0">Đang mở bài…</p></div>`; scrollTo(0, 0);
    let d; try { d = await lessonData(l); } catch { if (me === turn) { $('.load', main).innerHTML = 'Chưa tải được bài này. Kiểm tra mạng rồi thử lại.<br><br><button class="btn" id="again">Thử lại</button>'; $('#again').onclick = () => route(true); } return; }
    if (me !== turn) return;
    if (to.ex) { exercise(l, d, to.ex); restoreY(how, h); }
    else { lesson(l, d); if (to.sec) jump(to.sec); else if (how === 'back' && memY[h]) scrollTo(0, memY[h]); else if (!find) resume(l); if (find) startFind(find); S.last = [l.id, Date.now()]; save('pos'); }
  }
  document.title = to.lesson ? `${ltitle(to.lesson)} · Senior Board` : to.view ? `${VN[to.view]}${to.topic ? ': ' + to.topic.name : ''} · Senior Board` : to.group ? `${to.group.name} · Senior Board` : 'Senior Board';
}
const restoreY = (how, h) => scrollTo(0, how === 'back' ? memY[h] || 0 : 0);
addEventListener('hashchange', () => { route(); });
function drawTrail() { const t = $('#trail'); if (trail && cur.lesson && trail.from === cur.lesson && trail.hash !== cur.hash) { t.hidden = false; t.textContent = '‹ Về ' + trail.label; t.href = '#' + trail.hash; t.onclick = () => { memY[trail.hash] = trail.y; setTimeout(() => via = 'back'); trail = null; }; } else t.hidden = true; }
const CAT = { m: 'Bài chính', f: 'Nền tảng', b: 'Cơ bản', o: 'Tổng quan' };
const crumb = l => `<a href="#">Trang đầu</a> / <a href="#${l.g.id}">${esc(gname(l.g))}</a>${l.g.n && l.cat !== 'o' ? ' / ' + CAT[l.cat] : ''}`;

/* ---------- trang đầu ---------- */
const count = g => { const a = g.list.filter(l => l.cat !== 'o'); return [a.filter(l => isOn('done', l.id)).length, a.length]; };
function home() {
  const last = byId.get(S.last[0]), weeks = G.filter(g => g.kind === 'week'), max = Math.max(...weeks.map(g => g.list.length));
  const nb = L.filter(l => l.cat !== 'o').length, nq = L.reduce((a, l) => a + l.nq, 0), nx = L.reduce((a, l) => a + l.x.length, 0), vi = n => n.toLocaleString('vi-VN');
  const stars = L.filter(l => isOn('star', l.id)).length;
  main.innerHTML = `<div class="band"><h1>Senior Board</h1><p>${vi(nb)} bài, ${vi(nq)} câu hỏi và ${vi(nx)} bài tập trên đường lên Senior Backend.</p>
  <button class="fake" data-search><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>Tìm bài, mục, từ khoá</button>
  <div class="two"><a href="#cau-hoi"><strong>Câu hỏi phỏng vấn</strong><small>${vi(qsum('n', 0))} câu cốt lõi, ${vi(qsum('n', 1))} câu trọng tâm</small></a><a href="#tinh-huong"><strong>Tình huống</strong><small>${vi(qsum('s', 0))} tình huống trọng tâm</small></a></div>
  ${last ? `<a class="cont" href="#${last.id}"><small>Đọc tiếp · ${esc(gname(last.g))}</small><strong>${esc(ltitle(last))}</strong><i style="--p:${Math.round((S.pos[last.id]?.[1] || 0) * 100)}"></i></a>` : ''}</div>
  <div class="home">${stars ? `<p style="margin:22px 0 -14px"><a class="btn o" href="#da-luu">${STAR} Bài đã lưu (${stars})</a></p>` : ''}
  <h2>16 tuần</h2><div class="wks">${weeks.map(g => { const [d, n] = count(g); return `<a class="wk" href="#${g.id}"><b>${g.n}</b><span><strong>${esc(g.name)}</strong><small>${esc(g.sub)}</small><i style="--w:${n / max * 100};--p:${d / n * 100}"></i></span><em>${d ? d + '/' : ''}${n} bài</em></a>`; }).join('')}</div>
  <h2>Làm dự án</h2>${G.filter(g => g.kind === 'project').map(g => `<a class="wk" style="grid-template-columns:minmax(0,1fr) auto" href="#${g.id}"><span><strong>${esc(g.name)}</strong><small style="margin:2px 0 0">${esc(g.sub)}</small></span><em>${count(g)[1]} bài</em></a>`).join('')}
  <h2>Thư viện mở rộng</h2><p class="sub">Đọc thêm khi cần, không theo thứ tự.</p><div class="libs">${G.filter(g => g.kind === 'lib' || g.kind === 'sup').sort((a, b) => a.name.localeCompare(b.name, 'vi')).map(g => `<a href="#${g.id}">${esc(g.name)}<span>${count(g)[1]}</span></a>`).join('')}</div></div>`;
}
const info = l => [l.min ? l.min + ' phút' : '', l.nq ? l.nq + ' câu hỏi' : '', l.x.length ? l.x.length + ' bài tập' : '', l.nc ? l.nc + ' thẻ' : '', N.labs[l.id] ? 'có lab' : ''].filter(Boolean).join(' · ');
const row = (l, c) => `<a class="li${l === c ? ' cur' : ''}${l.code.length > 4 ? ' code6' : ''}" href="#${l.id}"><b>${esc(l.code)}</b><span><strong>${esc(l.t)}</strong><small>${info(l)}</small></span>${isOn('done', l.id) ? TICK : isOn('star', l.id) ? STAR : ''}</a>`;
function saved() { const a = L.filter(l => isOn('star', l.id)).sort((x, y) => S.star[y.id] - S.star[x.id]); main.innerHTML = `<div class="wrap grp"><p class="crumb"><a href="#">Trang đầu</a></p><h1>Bài đã lưu</h1><div class="ls">${a.map(l => row(l)).join('') || '<p class="sub">Chưa có bài nào. Mở một bài rồi bấm “Lưu bài” ở cuối trang.</p>'}</div></div>`; }

/* ---------- một tuần ---------- */
function listOf(g, c, small) {
  const of = k => g.list.filter(l => l.cat === k), f = of('f'), m = of('m'), b = of('b'); let h = '';
  const sec = (t, a) => a.length ? `<h2>${t}</h2><div class="ls">${a.map(l => row(l, c)).join('')}</div>` : '';
  h += sec(g.n ? 'Bài chính' : 'Các bài', m);
  if (f.length) {
    h += `<h2>Nền tảng</h2>`;
    if (!g.blocks) h += `<div class="ls">${f.map(l => row(l, c)).join('')}</div>`;
    else { const open = (c && c.cat === 'f' ? c : byId.get(S.last[0])?.g === g && byId.get(S.last[0]).cat === 'f' ? byId.get(S.last[0]) : f.find(l => !isOn('done', l.id)) || f[0]).b;
      h += g.blocks.map(([n, t]) => { const a = f.filter(l => l.b === n), d = a.filter(l => isOn('done', l.id)).length; return `<details class="bk"${n === open && (!small || c) ? ' open' : ''}><summary>${esc(t || 'Phần ' + n)}<span>${d ? d + '/' : ''}${a.length} bài</span></summary><div class="ls">${a.map(l => row(l, c)).join('')}</div></details>`; }).join(''); }
  }
  return h + sec('Cơ bản', b);
}
function group(g) {
  const [d, n] = count(g), o = g.list.find(l => l.cat === 'o'), q = g.list.reduce((a, l) => a + l.nq, 0);
  main.innerHTML = `<div class="wrap grp"><p class="crumb"><a href="#">Trang đầu</a>${g.n ? ' / Tuần ' + g.n : ''}</p><h1>${esc(g.name)}</h1><p class="sub">${esc([g.sub, `${n} bài${q ? `, ${q.toLocaleString('vi-VN')} câu hỏi` : ''}`, d ? `đã đọc ${d}` : ''].filter(Boolean).join(' · '))}</p>${o ? `<a class="ov" href="#${o.id}">Mục tiêu và tổng quan</a>` : ''}${q ? `<a class="ov" style="margin-left:${o ? 18 : 0}px" href="#cau-hoi-${topicOf(g).id}">Lướt câu hỏi</a>` : ''}${listOf(g, null)}</div>`;
}
function drawSide() { const g = cur.group, h = cur.view ? `<a class="ov" href="#${cur.view}"><strong>${VN[cur.view]}</strong></a>` + topicsOf(cur.view, 2).filter(t => t.p < 5).map(t => `<a class="tc${t === cur.topic ? ' cur' : ''}" style="font-weight:400" href="#${cur.view}-${t.id}">${esc(t.name)}</a>`).join('') : g ? `<a class="ov" href="#${g.id}"><strong>${esc(g.n ? `Tuần ${g.n}: ${g.name}` : g.name)}</strong></a>${listOf(g, cur.lesson, 1)}` : ''; $('#side').innerHTML = h; const c = $('#side .cur'); if (c) $('#side').scrollTop = Math.max(0, c.offsetTop - 200); }
$('#b-menu').onclick = () => {
  const g = cur.group; $('#m-t').textContent = g ? (g.n ? `Tuần ${g.n}: ${g.name}` : g.name) : 'Các tuần';
  $('#m-b').innerHTML = `<a class="tc" href="#">Trang đầu</a><a class="tc" href="#cau-hoi">Câu hỏi phỏng vấn</a><a class="tc" href="#tinh-huong">Tình huống</a>` + (g ? `<div class="grp">${listOf(g, cur.lesson, 1)}</div>` : '') + `<h2 style="font-size:17px;margin:26px 0 4px">Tất cả các tuần</h2>` + G.filter(x => x.kind === 'week' || x.kind === 'project').map(x => `<a class="tc${x === g ? ' cur' : ''}" style="font-weight:400" href="#${x.id}">${x.n ? x.n + '. ' : ''}${esc(x.name)}</a>`).join('');
  show('#s-menu'); const c = $('#m-b .cur'); $('#m-b').scrollTop = c ? Math.max(0, c.offsetTop - 160) : 0;
};

/* ---------- một bài ---------- */
function dock(l) {
  const i = l.g.list.indexOf(l), a = $('#d-p'), b = $('#d-n'), set = (e, x) => x ? (e.href = '#' + x) : e.removeAttribute('href');
  if (cur.ex) { set(a, cur.ex > 1 ? `${l.id}-x${l.x[cur.ex - 2][0]}` : l.id); set(b, cur.ex < l.x.length ? `${l.id}-x${l.x[cur.ex][0]}` : l.g.list[i + 1]?.id); $('#d-toc small').textContent = 'Về bài đọc'; $('#d-sec').textContent = ltitle(l); }
  else { set(a, l.g.list[i - 1]?.id); set(b, l.g.list[i + 1]?.id); $('#d-toc small').textContent = 'Mục lục'; $('#d-sec').textContent = l.t; }
}
const LV = ['', 'Dễ', 'Vừa', 'Khó'];
function lesson(l, d) {
  const labs = N.labs[l.id] || [], nx = l.g.list[l.g.list.indexOf(l) + 1]; const qsec = d.toc.find(t => t[3]);
  main.innerHTML = `<div class="wrap les"><p class="crumb">${crumb(l)}</p><h1>${esc(l.t)}</h1><p class="meta">${[l.code, l.min + ' phút đọc', d.lv].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</p>
  ${d.pre ? `<p class="pre"><b>Nên đọc trước:</b> ${d.pre}</p>` : ''}${d.nxt ? `<p class="pre"><b>Chuẩn bị cho:</b> ${d.nxt}</p>` : ''}
  <div class="jump" style="margin-top:14px">${labs.map(x => `<button class="lab" data-lab="${x[0]}">Lab: ${esc(x[1])}</button>`).join('')}${qsec ? `<button data-go="${qsec[1]}">${l.nq} câu hỏi</button>` : ''}${d.x.length ? `<button data-go="bai-tap">${d.x.length} bài tập</button>` : ''}${d.c.length ? `<button data-cards>${d.c.length} thẻ ghi nhớ</button>` : ''}</div>
  <article>${d.h}</article>
  <div class="end" id="bai-tap">${d.x.length ? `<h2>Bài tập</h2><div class="ls">${d.x.map((x, i) => `<a class="li" href="#${x.id}"><b>${i + 1}</b><span><strong>${esc(x.t)}</strong><small>${[LV[x.d], x.m ? x.m + ' phút' : '', x.k].filter(Boolean).map(esc).join(' · ')}</small></span>${isOn('done', x.id) ? TICK : ''}</a>`).join('')}</div>` : ''}
  ${d.g ? `<details class="rv bk" style="margin-top:18px"><summary>Thuật ngữ và phát âm</summary><article>${d.g}</article></details>` : ''}
  <div class="acts"><button class="btn" id="a-done"></button><button class="btn o" id="a-star"></button></div>
  ${nx ? `<a class="nx" href="#${nx.id}"><small>Bài tiếp theo</small><strong>${esc(ltitle(nx))}</strong></a>` : ''}</div></div>`;
  cur.data = d; const art = cur.art = $('article', main); dress(main);
  const qa = $('.qa', art); if (qa) { const h = $('h2', qa); h.insertAdjacentHTML('afterend', `<div class="qb"><button class="btn o" data-drill>Luyện từng câu</button><button class="btn o" data-all>Mở hết đáp án</button></div>`); }
  cur.heads = $$('section>h2[id],section>h3[id]', art); cur.toc = d.toc;
  const th = tocHTML(d); $('#toc').innerHTML = th; $('#t-b').innerHTML = th; marks(l); lastSec = null; onScroll();
}
function marks(l) {
  const a = $('#a-done'), s = $('#a-star'), up = () => { const d = isOn('done', l.id), t = isOn('star', l.id); a.textContent = d ? 'Đã đọc xong' : 'Đánh dấu đã đọc'; a.classList.toggle('on', d); s.textContent = t ? 'Bỏ lưu' : 'Lưu bài'; };
  a.onclick = () => { flip('done', l.id); up(); drawSide(); }; s.onclick = () => { flip('star', l.id); up(); toast(isOn('star', l.id) ? 'Đã lưu. Xem lại ở trang đầu, mục Bài đã lưu.' : 'Đã bỏ lưu.'); }; up();
}
const gap = t => t.replace(/^(\d+(?:\.\d+)*\.?)\s+/, '$1\u2002');
const tocHTML = d => d.toc.map(t => `<button class="tc${t[0] === 3 ? ' l3' : ''}" data-go="${t[1]}">${esc(gap(t[2]))}</button>`).join('') + (d.x.length ? '<button class="tc" data-go="bai-tap">Bài tập</button>' : '');
function dress(el) {
  $$('pre', el).forEach(p => {
    if (p.closest('figure')) return; if (!p.dataset.lang && parseInt(p.style.getPropertyValue('--c')) > 58 && (p.classList.contains('tx') || p.textContent.split('\n').every(x => /^[\s│├└─]*[^│├└┌┐┘┤┬┴┼║╔█▼▲]*$/.test(x)))) p.classList.add('wr'); const f = document.createElement('figure'); p.replaceWith(f); f.append(p);
    if (p.dataset.lang) f.insertAdjacentHTML('afterbegin', `<figcaption><span>${esc(p.dataset.lang)}</span><button data-zoom>Xem lớn</button><button data-copy>Chép</button></figcaption>`), io.observe(p);
    else if (!p.classList.contains('tx') && !p.classList.contains('wr') && p.textContent.split('\n').length > 3) f.insertAdjacentHTML('beforeend', ZOOM);
  });
  $$('table.st', el).forEach(t => { const h = $$('thead th', t).map(x => x.textContent.trim()); const key = /^(#|stt|no\.?|tt|)$/i.test(h[0] || '') ? 1 : 0; $$('tbody tr', t).forEach(r => [...r.cells].forEach((c, i) => { c.dataset.l = h[i] || ''; if (i === key) c.className = 'k'; })); if (key) $$('tbody tr', t).forEach(r => { const n = r.cells[0], k = r.cells[1]; if (k && n.textContent.trim()) { k.dataset.n = n.textContent.trim(); if (innerWidth <= 700) n.hidden = true; } }); });
  $$('article a[href^="http"]', el).forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; a.classList.add('x'); });
}
// tô màu code khi khối sắp vào màn hình
const ALIAS = { jsx: 'javascript', tsx: 'typescript', html: 'xml', vue: 'xml', sh: 'bash', shell: 'bash', yml: 'yaml', jsonc: 'json', jsonl: 'json', toml: 'ini', conf: 'ini', gradle: 'groovy', hcl: 'ini', redis: 'bash', docker: 'dockerfile', proto: 'protobuf', jinja2: 'xml', jpql: 'sql', cql: 'sql', hql: 'sql' };
const paint = p => { if (p.dataset.hl || !self.hljs) return; p.dataset.hl = 1; const g = ALIAS[p.dataset.lang] || p.dataset.lang; if (hljs.getLanguage(g) && p.textContent.length < 40000) p.innerHTML = hljs.highlight(p.textContent, { language: g, ignoreIllegals: true }).value; };
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && self.hljs) { io.unobserve(e.target); paint(e.target); } }), { rootMargin: '600px 0px' });
{ const B = 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/', add = s => new Promise((ok, no) => { const t = document.createElement('script'); t.src = B + s; t.onload = ok; t.onerror = no; document.head.append(t); });
  add('highlight.min.js').then(() => Promise.allSettled(['dockerfile', 'properties', 'groovy', 'nginx', 'protobuf', 'http', 'scala', 'dart'].map(x => add(`languages/${x}.min.js`)))).then(() => $$('pre[data-lang]').forEach(p => { io.unobserve(p); io.observe(p); })).catch(() => {}); }

/* ---------- cuộn: thanh trên, mục đang đọc, vị trí đã đọc ---------- */
let lastY = 0, lastSec, tick = 0, hold = 0;
function secAt() { const a = cur.heads; let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].getBoundingClientRect().top < 120) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function onScroll() {
  tick = 0; const y = scrollY, dy = y - lastY; if (Math.abs(dy) > 6 && Date.now() > hold) { body.classList.toggle('down', dy > 0 && y > 140 && (!!cur.lesson || !!cur.topic)); } lastY = y;
  if (!cur.art || cur.ex) return; const r = cur.art.getBoundingClientRect(), p = Math.min(1, Math.max(0, (innerHeight - r.top) / r.height)); $('#prog').style.transform = `scaleX(${r.top > 60 ? 0 : p})`;
  const i = secAt(), id = i < 0 ? '' : cur.heads[i].id; if (id !== lastSec) { lastSec = id; $('#d-sec').textContent = i < 0 ? (cur.lesson ? cur.lesson.t : cur.toc[0]?.[2] || '') : gap(cur.toc.find(t => t[1] === id)?.[2] || ''); for (const box of ['#toc', '#t-b']) { $(box + ' .cur')?.classList.remove('cur'); const e = id && $(`${box} [data-go="${id}"]`); if (e) { e.classList.add('cur'); if (box === '#toc' && $('#toc').offsetHeight) $('#toc').scrollTop = e.offsetTop - 200; } } }
}
addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(onScroll); }, { passive: true });
function anchorAt() { if (!cur.art || cur.ex) return null; const kids = [cur.art, ...$$('section>*', cur.art)]; let e = null; for (const k of kids) { if (k.getBoundingClientRect().bottom > 110) { if (k !== cur.art) { e = k; break; } } } return e && scrollY > 60 ? [e, e.getBoundingClientRect().top] : null; }
const backTo = ([e, t]) => { hold = Date.now() + 300; scrollBy(0, e.getBoundingClientRect().top - t); };
function keepPos() { if (!cur.lesson || !cur.art || cur.ex || !cur.art.isConnected) return; const i = secAt(), r = cur.art.getBoundingClientRect(), p = Math.min(1, Math.max(0, (110 - r.top) / r.height)); if (r.height < 50) return; S.pos[cur.lesson.id] = [i < 0 ? '' : cur.heads[i].id, +p.toFixed(3), Date.now(), i < 0 ? 0 : Math.round(110 - cur.heads[i].getBoundingClientRect().top)]; save('pos'); }
setInterval(() => { if (!document.hidden && cur.art && !cur.ex && Math.abs(scrollY - (keepPos.y || 0)) > 200) { keepPos.y = scrollY; keepPos(); } }, 4000);
function resume(l) { const p = S.pos[l.id]; if (!p || p[1] < .03 || p[1] > .96 || !p[0]) return scrollTo(0, 0); const h = document.getElementById(p[0]); if (!h) return; hold = Date.now() + 400; scrollTo(0, h.getBoundingClientRect().top + scrollY - 110 + (p[3] || 0)); toast('Đọc tiếp từ chỗ đang dở.<button>Về đầu bài</button>', () => scrollTo(0, 0)); }
function jump(id) { if (/^q\d/.test(id) && cur.lesson) { const q = $$('.q', cur.art)[id.slice(1) - 1]; if (!q) return; q.open = true; q.id ||= id; } const e = document.getElementById(id); if (!e) return; for (let d = e.parentElement; d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true; hold = Date.now() + 500; body.classList.remove('down'); scrollTo(0, e.getBoundingClientRect().top + scrollY - (cur.topic ? 104 : 62)); }

/* ---------- bài tập ---------- */
function exercise(l, d, n) {
  const x = d.x[n - 1], nx = d.x[n]; cur.data = d;
  main.innerHTML = `<div class="wrap les"><p class="crumb">${crumb(l)} / <a href="#${l.id}">${esc(l.code)}</a> / Bài tập ${n} trên ${d.x.length}</p><h1>${esc(x.t)}</h1><p class="meta">${[LV[x.d] && `<span class="lv">${LV[x.d]}</span>`, x.m ? `<span>${x.m} phút</span>` : '', x.k ? `<span>${esc(x.k)}</span>` : ''].filter(Boolean).join('')}</p>
  <article>${x.p}</article>
  <div class="ans"><label for="ans">Bài làm của bạn</label><textarea id="ans" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="Viết code hoặc gạch ý ở đây">${esc(S.ans[x.id]?.[0] || '')}</textarea>
  <div class="keys">${['Tab', '{', '}', '(', ')', '[', ']', ';', '=', '<', '>', '"', "'", '.', '->', '&&', '|', '!', '@', '/'].map(k => `<button data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div></div>
  <article>${x.h ? `<details class="rv"><summary>Xem gợi ý</summary>${x.h}</details>` : ''}${x.s ? `<details class="rv"><summary>Xem lời giải</summary>${x.s}</details>` : ''}</article>
  <div class="acts"><button class="btn" id="a-done"></button><a class="btn o" href="#${l.id}">Về bài đọc</a></div>${nx ? `<a class="nx" href="#${nx.id}"><small>Bài tập tiếp theo</small><strong>${esc(nx.t)}</strong></a>` : ''}</div>`;
  dress(main); const a = $('#a-done'), up = () => { const k = isOn('done', x.id); a.textContent = k ? 'Đã làm xong' : 'Đánh dấu đã làm'; a.classList.toggle('on', k); }; a.onclick = () => { flip('done', x.id); up(); }; up();
  const t = $('#ans'), keep = () => { S.ans[x.id] = [t.value, Date.now()]; save('a:' + x.id); }; let kt; const size = () => { t.style.height = 'auto'; t.style.height = Math.min(620, t.scrollHeight + 4) + 'px'; };
  t.oninput = () => { size(); clearTimeout(kt); kt = setTimeout(keep, 500); }; if (t.value) size(); t.onblur = () => { clearTimeout(kt); if (t.value !== (S.ans[x.id]?.[0] || '')) keep(); };
  const put = s => { t.focus(); t.setRangeText(s, t.selectionStart, t.selectionEnd, 'end'); t.oninput(); };
  $('.keys').onpointerdown = e => e.preventDefault(); $('.keys').onclick = e => { const k = e.target.dataset.k; if (k) put(k === 'Tab' ? '    ' : k); };
  t.onkeydown = e => { if (e.key === 'Enter') { const b = t.value.slice(0, t.selectionStart), ln = b.slice(b.lastIndexOf('\n') + 1), ind = ln.match(/^\s*/)[0] + (/[{(]\s*$/.test(ln) ? '    ' : ''); if (ind) { e.preventDefault(); put('\n' + ind); } } };
}

/* ---------- bấm trong trang ---------- */
addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
  if ('search' in D) openSearch();
  else if ('go' in D) { $('#s-toc').open && $('#s-toc').close(); cur.topic ? feed.go(D.go) : jump(D.go); }
  else if ('copy' in D) { const p = $('pre', b.closest('figure')); navigator.clipboard.writeText(p.textContent).then(() => { b.textContent = 'Đã chép'; setTimeout(() => b.textContent = 'Chép', 1500); }, () => { getSelection().selectAllChildren(p); toast('Đã chọn cả khối, bạn bấm giữ để chép.'); }); }
  else if ('zoom' in D) zoom($('pre', b.closest('figure')));
  else if ('lab' in D) { const f = $('#l-f'); $('#l-t').textContent = b.textContent; f.onload = () => { try { f.contentDocument.documentElement.dataset.theme = isDark() ? 'dark' : 'light'; } catch {} }; f.src = `${BASE}lab/${D.lab}.html`; show('#s-lab'); }
  else if ('cards' in D) drill('Thẻ ghi nhớ', cur.data.c.map(c => ({ f: c[0], b: c[1] })));
  else if ('drill' in D) drill('Câu hỏi', $$('.q', cur.art).map(q => { const c = q.cloneNode(true), s = $('summary', c); s.remove(); return { f: s.innerHTML, b: c.innerHTML }; }));
  else if ('all' in D) { const q = $$('.q', cur.art), on = q.some(x => !x.open); q.forEach(x => x.open = on); b.textContent = on ? 'Đóng hết đáp án' : 'Mở hết đáp án'; }
});
$('#s-lab').addEventListener('close', () => { $('#l-f').src = 'about:blank'; });
$('#b-set').onclick = () => show('#s-set');
$('#d-toc').onclick = () => { $('#s-toc strong').textContent = cur.topic ? 'Nhảy tới' : 'Mục lục'; if (cur.ex) { via = 'link'; location.hash = cur.lesson.id; return; } show('#s-toc'); const c = $('#t-b .cur'); $('#t-b').scrollTop = c ? c.offsetTop - 180 : 0; };
let zs = 13; function zoom(p) { const b = $('#z-b'), c = p.cloneNode(true); c.removeAttribute('style'); b.replaceChildren(c); $('#z-t').textContent = p.dataset.lang || 'Sơ đồ'; zs = 13; b.style.setProperty('--z', zs + 'px'); show('#s-zoom'); b.scrollTo(0, 0); }
$('#z-p').onclick = () => $('#z-b').style.setProperty('--z', (zs = Math.min(30, zs * 1.2)) + 'px'); $('#z-m').onclick = () => $('#z-b').style.setProperty('--z', (zs = Math.max(6, zs / 1.2)) + 'px');

/* ---------- luyện từng câu ---------- */
function drill(title, cards, more) { // thẻ: {f, b, id?, s?}; có id thì nhớ/chưa nhớ được lưu lại
  let q = cards.map((c, i) => i), ok = 0; const B = $('#dr-b'), F = $('#dr-f'), unit = title === 'Thẻ ghi nhớ' ? 'thẻ' : 'câu'; $('#dr-t').textContent = title; show('#s-drill');
  const face = open => {
    if (!q.length) { B.innerHTML = `<p class="f">Xong ${cards.length} ${unit}.</p>`; $('#dr-n').textContent = ''; F.innerHTML = `<button class="btn o" id="dr-again">Làm lại</button>${more ? '<button class="btn" id="dr-more">Học tiếp 10 câu</button>' : '<button class="btn" data-x>Đóng</button>'}`; $('#dr-again').onclick = () => drill(title, cards, more); if (more) $('#dr-more').onclick = more; return; }
    const c = cards[q[0]]; $('#dr-n').textContent = `Nhớ ${ok}/${cards.length}`; B.innerHTML = `<article>${c.s ? `<p class="ds">${esc(c.s)}</p>` : ''}<div class="f">${c.f}</div>${open ? `<div class="b">${c.b}</div>` : ''}</article>`; dress(B); $$('pre[data-lang]', B).forEach(paint); if (!open) B.scrollTop = 0;
    F.innerHTML = open ? '<button class="btn o">Chưa nhớ</button><button class="btn">Nhớ rồi</button>' : '<button class="btn">Xem đáp án</button>';
    if (!open) F.firstChild.onclick = () => face(true); else { F.firstChild.onclick = () => { if (c.id) mark(c.id, -1); q.push(q.shift()); face(); }; F.lastChild.onclick = () => { if (c.id) mark(c.id, 1); q.shift(); ok++; face(); }; }
  }; face();
}
$('#s-drill').addEventListener('close', () => { if (cur.view) { paintMarks(); stats(); } });

/* ---------- câu hỏi và tình huống: trích từ các bài, xếp theo chủ đề ---------- */
let QN = null, QC = null, feed = null; const VN = { 'cau-hoi': 'Câu hỏi phỏng vấn', 'tinh-huong': 'Tình huống' }, qcache = new Map();
const TIER = { 'cau-hoi': ['Cốt lõi', 'Trọng tâm', 'Tất cả'], 'tinh-huong': ['Trọng tâm', 'Tất cả'] };
const PRI = { 1: 'Hỏi nhiều nhất', 2: 'Hay hỏi', 3: 'Hỏi vừa phải', 4: 'Học thêm', 5: 'Thư viện mở rộng' };
const num = n => n.toLocaleString('vi-VN'), key = v => v === 'cau-hoi' ? 'n' : 's';
const qsum = (k, i) => QN.topics.reduce((a, t) => a + t[k][i], 0);
const tierOf = v => Math.min(TIER[v].length - 1, +(S.set['tier-' + v] || 0));
const topicsOf = (v, tier) => QN.topics.filter(t => t[key(v)][Math.min(tier, TIER[v].length - 1)]);
const topicOf = g => { const l = g.list.find(l => l.cat !== 'o'); return QN.topics[QN.les[l.i] >> 1]; };
const mark = (id, v) => { S.q[id] = v * Date.now(); save('q'); };
const st = id => Math.sign(S.q[id] || 0);
const qfile = f => { if (!qcache.has(f)) { const p = getJSON('d/' + f); qcache.set(f, p); p.catch(() => qcache.delete(f)); } return qcache.get(f); };
const core = () => QC ? Promise.resolve(QC) : qfile('qcore.json').then(a => QC = new Map(a));
const seg = (v, t, at) => `<div class="seg" role="group">${TIER[v].map((x, i) => t && !t[key(v)][i] ? '' : `<button data-tier="${i}" class="${i === at ? 'on' : ''}">${x}<small>${num(t ? t[key(v)][i] : qsum(key(v), i))}</small></button>`).join('')}</div>`;
const why = (v, i) => v === 'tinh-huong' ? ['Đề bài có bối cảnh và câu hỏi xử lý sự cố, trong các bài trọng tâm.', 'Lấy từ mọi bài trong khoá.'][i] : ['Câu chọn từ các bài trọng tâm, thêm câu lặp lại ở ít nhất 4 bài.', `Mọi câu của ${QN.plan} bài trong kế hoạch 30 ngày.`, 'Mọi câu trong khoá, xếp theo bài.'][i];
function tally(v, tier) { // chủ đề → [đã nhớ, ôn lại]
  const r = new Map(QN.topics.map(t => [t, [0, 0]])), idx = new Map(L.map(l => [l.id, QN.les[l.i]])); const coreIds = v === 'cau-hoi' && tier === 0 && QC ? new Map([...QC].flatMap(([t, g]) => g.flatMap(x => x[1].map(y => [`${y[0]}-q${y[1]}`, t])))) : null;
  for (const [id, x] of Object.entries(S.q)) { if (!x) continue; const m = id.match(/^(.*)-([qx])\w+$/); if (!m) continue; let t; if (coreIds) t = QN.topics.find(t => t.id === coreIds.get(id)); else { const k = idx.get(m[1]); if (k === undefined || k < 0 || (v === 'cau-hoi' ? m[2] === 'x' || tier === 1 && !(k & 1) : m[2] === 'q' || tier === 0 && !(k & 1))) continue; t = QN.topics[k >> 1]; } if (t) r.get(t)[x > 0 ? 0 : 1]++; }
  return r;
}
async function hub(v, me) {
  const tier = tierOf(v), K = key(v); if (v === 'cau-hoi') { main.innerHTML = `<div class="wrap grp"><h1>${VN[v]}</h1><p class="load">Đang mở…</p></div>`; try { await core(); } catch {} if (me !== turn) return; }
  const T = tally(v, tier), again = [...T.values()].reduce((a, x) => a + x[1], 0); let h = '';
  for (const p of [1, 2, 3, 4, 5]) { const a = topicsOf(v, tier).filter(t => t.p === p); if (!a.length) continue; h += `<h2>${PRI[p]}</h2>` + a.map(t => { const [ok, ag] = T.get(t), n = t[K][tier]; return `<a class="wk tp" href="#${v}-${t.id}"><span><strong>${esc(t.name)}</strong>${ok || ag ? `<small>${[ok ? `${ok} đã nhớ` : '', ag ? `${ag} ôn lại` : ''].filter(Boolean).join(' · ')}</small>` : ''}${ok ? `<i style="--w:100;--p:${Math.max(2, Math.min(100, ok / n * 100))}"></i>` : ''}</span><em>${num(n)}${v === 'cau-hoi' ? ' câu' : ''}</em></a>`; }).join(''); }
  main.innerHTML = `<div class="wrap grp"><p class="crumb"><a href="#">Trang đầu</a></p><h1>${VN[v]}</h1>${seg(v, null, tier)}<p class="sub">${why(v, tier)}</p>${v === 'cau-hoi' ? `<div class="acts" style="margin:16px 0 0"><button class="btn" data-ten>Học 10 câu</button>${again && tier === 0 ? `<button class="btn o" data-ten="again">Ôn lại ${again} câu</button>` : ''}</div>` : ''}${h}</div>`;
  cur.again = () => hub(v, turn);
}
const FL = [['new', 'Chưa học'], ['again', 'Ôn lại'], ['ok', 'Đã nhớ']];
async function topicPage(v, t, me, how, h) {
  let tier = tierOf(v); while (!t[key(v)][tier]) tier++; const list = topicsOf(v, 2).filter(x => x.p < 5 || x === t), at = list.indexOf(t), set = (e, x) => x ? e.href = `#${v}-${x.id}` : e.removeAttribute('href'); set($('#d-p'), list[at - 1]); set($('#d-n'), list[at + 1]); $('#d-toc small').textContent = 'Nhảy tới'; $('#d-sec').textContent = t.name;
  const filter = S.set.qf || 'all', open = !!S.set.qo;
  main.innerHTML = `<div class="wrap les"><p class="crumb"><a href="#">Trang đầu</a> / <a href="#${v}">${VN[v]}</a></p><h1>${esc(t.name)}</h1>${seg(v, t, tier)}<p class="sub">${why(v, tier)} <span id="q-st"></span></p>${v === 'cau-hoi' ? '<div class="acts" style="margin:14px 0 4px"><button class="btn" data-ten>Học 10 câu</button></div>' : ''}</div>
  <div id="q-bar"><div>${v === 'cau-hoi' ? `<button data-qo class="${open ? 'on' : ''}" aria-pressed="${open}">Hiện đáp án</button><i></i>` : ''}${FL.map(([k, n]) => `<button data-qf="${k}" class="${k === filter ? 'on' : ''}" aria-pressed="${k === filter}">${n}</button>`).join('')}</div></div>
  <div class="wrap les" style="padding-top:0"><article id="feed"><p class="load" style="padding:20px 0">Đang lấy ${v === 'cau-hoi' ? 'câu hỏi' : 'tình huống'}…</p></article></div>`; scrollTo(0, 0);
  let secs = []; const Q = (l, x) => ({ id: `${l.id}-q${x[0]}`, l, q: x[1], a: x[2], rep: x[3] });
  try {
    if (v === 'cau-hoi' && tier === 0) secs = (await core()).get(t.id).map(([n, a]) => [n, '', a.map(x => Q(byId.get(x[0]), x.slice(1)))]);
    else if (v === 'cau-hoi') { const names = [...Array(t.f[0])].map((_, i) => `qt-${t.id}-${i}.json`).concat(tier === 2 ? [...Array(t.f[1])].map((_, i) => `qa-${t.id}-${i}.json`) : []); secs = (await Promise.all(names.map(qfile))).flat().map(([id, a]) => { const l = byId.get(id); return [ltitle(l), id, a.map(x => Q(l, x))]; }); }
    else { const R = (await Promise.all([...Array(t.f[2])].map((_, i) => qfile(`s-${t.id}-${i}.json`)))).flat().filter(r => tier || r[1]); secs = [['Đề có bối cảnh', '', R.flatMap(r => r[3].map(x => ({ id: x[0], l: byId.get(r[0]), t: x[1], d: x[2], m: x[3], p: x[4] })))], ['Hỏi nhanh', '', R.flatMap(r => r[2].map(x => Q(byId.get(r[0]), x)))]].filter(s => s[2].length); }
  } catch { if (me === turn) { $('#feed').innerHTML = '<p class="load" style="padding:20px 0">Chưa tải được. Kiểm tra mạng rồi thử lại.<br><br><button class="btn" id="again">Thử lại</button></p>'; $('#again').onclick = () => route(true); } return; }
  if (me !== turn) return;
  const all = secs.flatMap(s => s[2]), inTier = tier > 0 || v === 'tinh-huong';
  const one = x => x.p ? `<details class="q sc" data-q="${x.id}" data-s="${st(x.id)}"><summary>${esc(x.t)}<small>${[gname(x.l.g), x.l.code, LV[x.d], x.m ? x.m + ' phút' : ''].filter(Boolean).map(esc).join(' · ')}</small><span>${esc(peek(x.p))}</span></summary>${x.p}<div class="qx"><button class="btn o" data-sol="${x.id}">Xem gợi ý và lời giải</button></div>${acts(x)}</details>`
    : `<details class="q" data-q="${x.id}" data-s="${st(x.id)}"${open && v === 'cau-hoi' ? ' open' : ''}><summary>${x.q}${tier === 0 || v === 'tinh-huong' || x.rep > 2 ? `<small>${[v === 'tinh-huong' || tier === 0 ? x.l.code + ' ' + x.l.t : '', x.rep > 2 ? `gặp ở ${x.rep} bài` : ''].filter(Boolean).map(esc).join(' · ')}</small>` : ''}</summary>${x.a}${acts(x)}</details>`;
  const acts = x => `<div class="qm"><button data-mk="1">Nhớ rồi</button><button data-mk="-1">Ôn lại</button><a href="#${x.id}">Mở trong bài</a></div>`;
  const F = $('#feed'); const keep = x => filter === 'all' || (filter === 'new' ? !st(x.id) : filter === 'again' ? st(x.id) < 0 : st(x.id) > 0);
  const rows = []; cur.toc = []; secs.forEach(([n, id, a], i) => { const b = a.filter(keep); if (!b.length) return; cur.toc.push([2, 'g' + i, n]); rows.push({ i, n, id, c: b.length }); b.forEach(x => rows.push(x)); });
  let done = 0, sec = null; const sen = document.createElement('div');
  const draw = upto => { const end = Math.min(rows.length, Math.max(upto || 0, done + 40)); while (done < end) { const r = rows[done++]; if (r.n !== undefined) { sec = document.createElement('section'); sec.innerHTML = `<h2 id="g${r.i}">${esc(r.n)}<small>${r.c}</small></h2>`; F.append(sec); cur.heads.push(sec.firstChild); if (r.id) sec.insertAdjacentHTML('beforeend', `<p class="ql"><a href="#${r.id}">Đọc bài này</a></p>`); } else { const d = document.createElement('template'); d.innerHTML = one(r); const e = d.content.firstChild; sec.append(e); if (e.open) ready(e); } } F.append(sen); };
  const ready = e => { if (!e.dataset.r) { e.dataset.r = 1; dress(e); $$('a[href^="http"]', e).forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; a.classList.add('x'); }); } };
  F.textContent = ''; cur.art = F; if (!rows.length) F.innerHTML = `<p class="sub" style="padding:24px 0">${filter === 'again' ? 'Chưa có câu nào cần ôn lại.' : filter === 'ok' ? 'Chưa có câu nào được đánh dấu đã nhớ.' : 'Đã học hết các câu ở đây.'}</p>`; else { const y = how === 'back' ? memY[h] || 0 : 0; draw(y ? Math.ceil(y / 60) + 40 : 0); if (y) { while (document.documentElement.scrollHeight < y + innerHeight && done < rows.length) draw(); scrollTo(0, y); } }
  F.addEventListener('toggle', e => { if (e.target.open && e.target.matches('.q')) ready(e.target); }, true);
  const ob = new IntersectionObserver(es => { if (!sen.isConnected) return ob.disconnect(); if (es[0].isIntersecting && done < rows.length) { draw(); ob.unobserve(sen); ob.observe(sen); } }, { rootMargin: '1400px 0px' }); ob.observe(sen);
  const th = cur.toc.map(x => `<button class="tc" data-go="${x[1]}">${esc(x[2])}</button>`).join(''); $('#t-b').innerHTML = th; lastSec = null;
  feed = { all, v, t, tier, go: id => { const i = rows.findIndex(r => r.n !== undefined && 'g' + r.i === id); draw(i + 30); jump(id); } }; cur.again = () => route(true); stats(); onScroll();
}
const peek = h => { const t = h.replace(/<(pre|table)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x26;|&amp;/g, '&').replace(/\s+/g, ' ').trim(); return t.length > 230 ? t.slice(0, 230).replace(/\s\S*$/, '') + '…' : t; };
function stats() { if (!feed || !$('#q-st')) return; const a = feed.all, ok = a.filter(x => st(x.id) > 0).length, ag = a.filter(x => st(x.id) < 0).length; $('#q-st').textContent = ok || ag ? `Đã nhớ ${ok}, ôn lại ${ag}, chưa học ${num(a.length - ok - ag)}.` : ''; }
function paintMarks() { $$('.q[data-q]').forEach(q => q.dataset.s = st(q.dataset.q)); }
async function ten(only) { // 10 câu: câu cần ôn trước, rồi câu chưa học
  let pool; if (feed) pool = feed.all.filter(x => !x.p); else { const C = await core(); pool = QN.topics.filter(t => C.has(t.id)).flatMap(t => C.get(t.id).flatMap(g => g[1].map(x => ({ id: `${x[0]}-q${x[1]}`, l: byId.get(x[0]), q: x[2], a: x[3] })))); }
  const ag = pool.filter(x => st(x.id) < 0).sort((a, b) => S.q[b.id] - S.q[a.id]), a = (only ? ag : [...ag.slice(0, 4), ...pool.filter(x => !st(x.id))]).slice(0, 10);
  if (!a.length) return toast('Bạn đã học hết các câu ở đây.'); drill(only ? 'Ôn lại' : 'Học 10 câu', a.map(x => ({ id: x.id, f: x.q, b: x.a, s: `${gname(x.l.g)} · ${ltitle(x.l)}` })), () => ten(only));
}
main.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !cur.view) return; const D = b.dataset;
  if ('tier' in D) { S.set['tier-' + cur.view] = +D.tier; save(); cur.again(); }
  else if ('ten' in D) ten(D.ten === 'again');
  else if ('qf' in D) { S.set.qf = S.set.qf === D.qf ? '' : D.qf; save(); cur.again(); }
  else if ('qo' in D) { const on = S.set.qo = S.set.qo ? '' : 1; save(); b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', !!on); const a = anchorAt(); $$('#feed .q:not(.sc)').forEach(q => q.open = !!on); if (a) backTo(a); cur.again && feed && (feed.open = on); }
  else if ('mk' in D) { const q = b.closest('.q'); mark(q.dataset.q, +D.mk); q.dataset.s = D.mk; stats(); if (+D.mk > 0 && !S.set.qo) { const t = q.getBoundingClientRect().top; q.open = false; if (t < 110) scrollBy(0, q.getBoundingClientRect().top - 110); } }
  else if ('sol' in D) { const l = parseHash(D.sol).lesson; b.disabled = true; b.textContent = 'Đang mở…'; try { const x = (await lessonData(l)).x.find(x => x.id === D.sol), box = b.parentNode; box.innerHTML = (x.h ? `<details class="rv"><summary>Gợi ý</summary>${x.h}</details>` : '') + (x.s ? `<details class="rv"><summary>Lời giải</summary>${x.s}</details>` : '') || '<p>Bài này không có lời giải riêng.</p>'; dress(box); } catch { b.disabled = false; b.textContent = 'Chưa tải được, thử lại'; } }
});

/* ---------- tìm trong bài ---------- */
let hits = [], at = 0;
function closeFind() { $('#find').hidden = true; if (!hits.length) return; for (const m of hits) if (m.isConnected) { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); } hits = []; }
function textHits(q, mark) { // mark=false chỉ đếm
  if (!cur.art) return 0; const nq = fold(q).trim(); if (nq.length < 2) return 0; let words = [nq], n = 0;
  const scan = () => { n = 0; const w = document.createTreeWalker(cur.art, NodeFilter.SHOW_TEXT), jobs = []; let t; while ((t = w.nextNode())) { const f = fold(t.data); if (f.length !== t.data.length) continue; const pos = []; for (const k of words) { let i = -1; while ((i = f.indexOf(k, i + 1)) >= 0) { if (/[a-z0-9]/.test(k[0]) && i && /[a-z0-9]/.test(f[i - 1])) continue; pos.push([i, i + k.length]); } } if (pos.length) { n += pos.length; jobs.push([t, pos.sort((a, b) => a[0] - b[0])]); } } return jobs; };
  let jobs = scan(); if (!n && /\s/.test(nq)) { words = nq.split(/\s+/).filter(x => x.length > 2); jobs = scan(); } if (!mark) return n;
  for (const [t, pos] of jobs) { const p = t.parentElement.closest('pre[data-lang]'); if (p) { p.dataset.hl = 1; io.unobserve(p); } const fr = document.createDocumentFragment(); let k = 0; for (const [a, b] of pos) { if (a < k) continue; fr.append(t.data.slice(k, a)); const m = document.createElement('mark'); m.textContent = t.data.slice(a, b); fr.append(m); hits.push(m); k = b; } fr.append(t.data.slice(k)); t.replaceWith(fr); }
  return n;
}
function startFind(q) { closeFind(); textHits(q, true); if (!hits.length) return; startFind.q = q; $('#find').hidden = false; step(0, true); }
function step(d, first) { $('mark.now')?.classList.remove('now'); at = first ? 0 : (at + d + hits.length) % hits.length; const m = hits[at]; m.classList.add('now'); for (let x = m.parentElement; x; x = x.parentElement) if (x.tagName === 'DETAILS') x.open = true; hold = Date.now() + 500; body.classList.remove('down'); m.scrollIntoView({ block: 'center', inline: 'nearest' }); $('#f-t').textContent = `“${startFind.q}” ${at + 1}/${hits.length}`; }
$('#f-n').onclick = () => step(1); $('#f-p').onclick = () => step(-1); $('#f-x').onclick = closeFind;

/* ---------- tìm kiếm ---------- */
let H = null, hLoad = null, tmap = null, scope = 'all', sT, sN = 0; const tfile = new Map();
const loadH = () => hLoad ||= Promise.all([0, 1, 2, 3].map(i => getJSON(`d/h${i}.json`))).then(a => { H = []; a.flat().forEach((s, li) => s.forEach(([n, t]) => H.push([li, n, t, null]))); });
function openSearch() { show('#s-search'); $('#q').focus(); $('#q').select(); scopes(); search(); loadH().then(search, () => hLoad = null); }
$('#b-search').onclick = openSearch;
addEventListener('keydown', e => { if ((e.key === '/' || (e.key === 'k' && (e.ctrlKey || e.metaKey))) && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(); } });
function scopes() { const g = cur.group; if (!g && scope === 'here') scope = 'all'; $('#q-s').innerHTML = [['all', 'Tất cả'], g && ['here', g.n ? 'Tuần ' + g.n : g.name], ['qs', 'Câu hỏi'], ['ex', 'Bài tập']].filter(Boolean).map(([k, t]) => `<button data-s="${k}" class="${k === scope ? 'on' : ''}">${esc(t)}</button>`).join(''); }
$('#q-s').onclick = e => { const k = e.target.dataset.s; if (k) { scope = k; scopes(); search(); } };
$('#q').oninput = () => { clearTimeout(sT); sT = setTimeout(search, 140); }; $('#q-f').onsubmit = e => { e.preventDefault(); $('#q').blur(); };
function hi(s, ts) { const f = fold(s); if (f.length !== s.length) return esc(s); const m = new Uint8Array(s.length); for (const t of ts) { let i = -1; while ((i = f.indexOf(t, i + 1)) >= 0) if (!i || !/[a-z0-9]/.test(f[i - 1])) m.fill(1, i, i + t.length); } let o = '', on = 0; for (let i = 0; i < s.length; i++) { if (m[i] !== on) { o += on ? '</mark>' : '<mark>'; on = m[i]; } o += esc(s[i]); } return o + (on ? '</mark>' : ''); }
const has = (f, t) => { let i = -1; while ((i = f.indexOf(t, i + 1)) >= 0) if (!i || !/[a-z0-9]/.test(f[i - 1])) return i; return -1; };
function rate(f, ts, q) { let s = 0; for (const t of ts) { const i = has(f, t); if (i < 0) return 0; s += 2 + (/[a-z0-9]/.test(f[i + t.length] || '') ? 0 : 2); } if (has(f, q) >= 0) s += 6; return s + Math.max(0, 6 - f.length / 16); }
async function bodyHits(ts) {
  tmap ||= await getJSON('d/tmap.json'); let acc = null;
  for (const [i, t] of ts.entries()) {
    const key = /[a-z]/.test(t[0]) ? (/[a-z]/.test(t[1] || '') ? t.slice(0, 2) : t[0] + '0') : '0', n = tmap[key]; const got = new Map();
    if (n !== undefined) { if (!tfile.has(n)) tfile.set(n, getJSON(`d/t${n}.json`).catch(e => { tfile.delete(n); throw e; })); const T = await tfile.get(n), ws = T[t] ? [t] : []; if (i === ts.length - 1 && t.length > 2) for (const w in T) if (w !== t && w.startsWith(t)) { ws.push(w); if (ws.length > 30) break; }
      for (const w of ws) { const s = T[w]; let d = 0, b = ''; const df = s.replace(/[^A-D]/g, '').length, idf = Math.log(1 + L.length / df); for (const c of s) if (c >= 'A' && c <= 'D') { d += parseInt(b || '0', 36); b = ''; got.set(d, (got.get(d) || 0) + ({ A: 1, B: 2, C: 3.4, D: 5 })[c] * idf * (w === t ? 1 : .6)); } else b += c; } }
    if (n === undefined || !got.size) { if (t.length < 4) continue; return []; }
    if (!acc) acc = got; else { const z = new Map(); for (const [d, v] of acc) if (got.has(d)) z.set(d, v + got.get(d)); acc = z; }
  }
  return [...(acc || [])].sort((a, b) => b[1] - a[1]);
}
async function search() {
  const me = ++sN, raw = $('#q').value.trim(), q = fold(raw).replace(/\s+/g, ' '), R = $('#q-r'); const ts = q.split(/[^a-z0-9_+#.]+/).filter(Boolean);
  if (!ts.length || q.length < 2) { const rec = S.set.rec || []; R.innerHTML = rec.length ? `<h3>Vừa tìm</h3>${rec.map(r => `<button class="r" data-q="${esc(r)}">${esc(r)}</button>`).join('')}` : '<p class="sub" style="padding-top:12px">Gõ tên bài, mã bài như “F03”, hoặc từ khoá. Không cần gõ dấu.</p>'; return; }
  if (scope === 'qs') { if (!qcache.has('qall.json')) R.innerHTML = '<p class="sub" style="padding-top:12px">Đang tải danh sách câu hỏi…</p>'; let A; try { A = await qfile('qall.json'); } catch { if (me === sN) R.innerHTML = '<p class="sub" style="padding-top:12px">Chưa tải được. Kiểm tra mạng rồi gõ lại.</p>'; return; } if (me !== sN) return;
    const out = []; for (const r of A) { const l = byId.get(r[0]), pr = QN.les[l.i] & 1, F = r[2] ||= r[1].map(fold); F.forEach((f, i) => { const s = rate(f, ts, q); if (s) out.push([s + pr * 2, l, i, r[1][i]]); }); } out.sort((a, b) => b[0] - a[0]);
    R.innerHTML = out.length ? `<h3>${num(out.length)} câu hỏi</h3>` + out.slice(0, 80).map(([, l, i, t]) => `<a class="r" href="#${l.id}-q${i + 1}">${hi(t, ts)}<small>${esc(gname(l.g))} · ${esc(ltitle(l))}</small></a>`).join('') : `<p class="sub" style="padding-top:12px">Không có câu hỏi nào khớp “${esc(raw)}”.</p>`; R.scrollTop = 0; return; }
  const g = scope === 'here' ? cur.group : null, inG = l => !g || l.g === g; let html = '';
  const box = (t, a, f, n = 6) => a.length ? `<h3>${t}</h3><div>${a.slice(0, n).map(f).join('')}${a.length > n ? `<div hidden>${a.slice(n, 60).map(f).join('')}</div><button class="more" data-more>Xem thêm ${Math.min(60, a.length) - n}</button>` : ''}</div>` : '';
  const code = q.replace(/\s/g, ''), cm = code.match(/^(?:w|tuan)?0?(\d{1,2})?[-.]?([a-z]{1,4}\d{2,3})$/);
  const top = scope === 'ex' ? [] : L.map(l => { let s = rate(l.f, ts, q); if (cm && l.code.toLowerCase() === cm[2] && (!cm[1] || l.g.n === +cm[1])) s += 30 + (l.g === cur.group ? 9 : 0); return s && inG(l) ? [s + (l.cat === 'm' ? 1.5 : 0) - (l.cat === 'o' ? 3 : 0), l] : null; }).filter(Boolean).sort((a, b) => b[0] - a[0]);
  const gs = scope === 'all' ? G.filter(x => rate(fold(x.n ? `tuan ${x.n} ${x.name}` : x.name), ts, q)) : [];
  if (cur.art && cur.lesson && !cur.ex && scope !== 'ex') { const n = textHits(raw, false); if (n) html += `<h3>Trong bài đang đọc</h3><button class="r" data-find>${n} chỗ có “${esc(raw)}”<small>Bấm để nhảy lần lượt từng chỗ</small></button>`; }
  html += box('Tuần và thư viện', gs, x => `<a class="r" href="#${x.id}">${esc(x.n ? `Tuần ${x.n}: ${x.name}` : x.name)}</a>`, 3);
  html += box('Bài', top.map(x => x[1]), l => `<a class="r" href="#${l.id}">${hi(l.t, ts)}<small>${esc(gname(l.g))} · ${esc(l.code)}${l.min ? ` · ${l.min} phút` : ''}</small></a>`);
  if (scope !== 'ex' && H) { const a = []; for (const h of H) { const l = L[h[0]]; if (!inG(l)) continue; h[3] ??= fold(h[2]); const s = rate(h[3], ts, q); if (s) a.push([s + (l.g === cur.group ? 1 : 0), h]); } a.sort((x, y) => y[0] - x[0]); html += box('Mục trong bài', a.map(x => x[1]), h => `<a class="r" href="#${L[h[0]].id}-s${h[1]}">${hi(h[2], ts)}<small>${esc(gname(L[h[0]].g))} · ${esc(ltitle(L[h[0]]))}</small></a>`, 8); }
  else if (scope !== 'ex') html += '<p class="sub" style="padding-top:12px">Đang tải danh sách mục…</p>';
  const xs = []; for (const l of L) if (inG(l)) for (const x of l.x) { const s = rate(x[3] ??= fold(x[1]), ts, q); if (s) xs.push([s, l, x]); } xs.sort((a, b) => b[0] - a[0]);
  html += box('Bài tập', xs, ([, l, x]) => `<a class="r" href="#${l.id}-x${x[0]}">${hi(x[1], ts)}<small>${esc(gname(l.g))} · ${esc(l.code)}${x[2] ? ' · ' + LV[x[2]] : ''}</small></a>`, scope === 'ex' ? 30 : 4);
  if (me !== sN) return; R.innerHTML = html + '<div id="q-b"></div>'; R.scrollTop = 0;
  if (scope !== 'ex') try { const b = (await bodyHits(ts)).map(x => L[x[0]]).filter(l => l && inG(l)); if (me !== sN) return; $('#q-b').innerHTML = box('Nhắc đến trong nội dung', b, l => `<a class="r" data-w href="#${l.id}">${esc(l.t)}<small>${esc(gname(l.g))} · ${esc(l.code)}</small></a>`, 10); if (!html && !b.length) R.innerHTML = `<p class="sub" style="padding-top:12px">Không thấy “${esc(raw)}”. Thử từ ngắn hơn hoặc từ tiếng Anh.</p>`; } catch { if (me === sN && $('#q-b')) $('#q-b').innerHTML = '<p class="sub">Chưa tải được phần tìm trong nội dung. Kiểm tra mạng rồi gõ lại.</p>'; }
  else if (!html) R.innerHTML = `<p class="sub" style="padding-top:12px">Không có bài tập nào tên “${esc(raw)}”.</p>`;
}
$('#q-r').addEventListener('click', e => {
  const t = e.target.closest('.r,.more'); if (!t) return; const raw = $('#q').value.trim();
  if ('more' in t.dataset) { t.previousElementSibling.hidden = false; t.remove(); return; }
  if ('q' in t.dataset) { $('#q').value = t.dataset.q; search(); return; }
  S.set.rec = [raw, ...(S.set.rec || []).filter(x => x !== raw)].slice(0, 8); save();
  if ('find' in t.dataset) { $('#s-search').close(); startFind(raw); } else if ('w' in t.dataset) want = raw;
}, true);

/* ---------- khởi động ---------- */
(async () => {
  try { [N, QN] = await Promise.all([getJSON('d/nav.json'), getJSON('d/qnav.json')]); } catch { $('#boot').innerHTML = 'Chưa tải được danh sách bài. Kiểm tra mạng rồi mở lại trang.'; return; }
  G = N.groups; G.forEach(g => g.list = []);
  const ord = { o: 0, m: 1, f: 2, b: 3 };
  L = N.lessons.map(([id, gi, cat, code, t, min, nq, nc, s, b, x], i) => { const l = { i, id, g: G[gi], cat, code, t, min, nq, nc, s, b, x, f: fold(t) }; byId.set(id, l); l.g.list.push(l); return l; });
  for (const g of G) { const bi = new Map((g.blocks || []).map((b, i) => [b[0], i])); g.list = g.list.map((l, i) => [l, i]).sort((a, b) => ord[a[0].cat] - ord[b[0].cat] || (bi.get(a[0].b) ?? 0) - (bi.get(b[0].b) ?? 0) || a[1] - b[1]).map(x => x[0]); }
  via = 'link'; await route(); if (self.claude?.use) sync();
})();
}
