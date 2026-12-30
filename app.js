// تحضير الكابلات — الموقع
(function () {
  const cfg = window.APP_CONFIG;
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  window.sb = sb;

  const $app = document.getElementById('app');
  const state = { locq: '', routeFilter: 'priority', labels: {}, labelsLoaded: false, session: null, profile: null, online: navigator.onLine, channel: null, channelVisit: null };

  // ------------------------------------------------------------------ helpers
  const ERR = {
    NOT_ALLOWED: 'حسابك موقوف أو مش مسجل',
    ADMIN_ONLY: 'العملية دي للمسؤول بس',
    VISIT_CLOSED: 'الزيارة دي منتهية وللقراءة بس',
    VISIT_NOT_FOUND: 'الزيارة مش موجودة',
    VISIT_NOT_OPEN: 'الزيارة مش مفتوحة',
    LOCATIONS_LOCKED: 'شيت اللوكيشنات اتقفل لأن في خصومات اتعملت في الزيارة دي',
    EMPTY_SHEET: 'مفيش أصناف مفهومة في الشيت',
    NOT_ENOUGH_AT_LOCATION: 'الكمية أكبر من المتبقي في اللوكيشن ده',
    ITEM_NOT_AT_LOCATION: 'الصنف مش موجود في اللوكيشن ده',
    ITEM_NOT_IN_PREP: 'الصنف مش في شيت التحضير',
    NOTHING_TO_TAKE: 'مفيش حاجة متبقية تتاخد من اللوكيشن ده',
    INVALID_QTY: 'الكمية لازم تكون أكبر من صفر',
    MORE_THAN_AVAILABLE: 'الكمية المخصصة أكبر من المتاح',
    NOT_YOUR_OPERATION: 'تقدر تلغي عملياتك إنت بس',
    ALREADY_CANCELLED: 'العملية دي اتلغت قبل كده',
    CANNOT_CANCEL_CANCEL: 'مينفعش تلغي عملية إلغاء',
    BATCH_NOT_FOUND: 'العملية مش موجودة',
    NAME_REQUIRED: 'اكتب اسم الزيارة',
    CANNOT_DISABLE_SELF: 'مينفعش توقف حسابك إنت',
    USERNAME_TAKEN: 'اسم المستخدم ده موجود قبل كده',
    INVALID_USERNAME: 'اسم المستخدم: حروف إنجليزي صغيرة وأرقام بس (2–32)',
    INVALID_PIN: 'الرقم السري لازم يكون من 4 لـ 6 أرقام',
  };
  function errMsg(e) {
    const code = String(e?.message || e?.error || e || '').trim();
    if (ERR[code]) return ERR[code];
    if (/Invalid login credentials/i.test(code)) return 'اسم المستخدم أو الرقم السري غلط';
    if (/Failed to fetch|NetworkError|network/i.test(code)) return 'مفيش اتصال بالسيرفر';
    return code || 'حصل خطأ';
  }
  function errCode(e) { return String(e?.message || '').trim(); }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 3 });
  const isAdmin = () => state.profile?.role === 'admin';
  const enc = encodeURIComponent;

  function toast(msg, kind = 'info') {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast ' + kind; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 3500);
  }

  // نافذة تأكيد بسيطة. بترجع true/false
  function confirmBox(title, bodyHtml, okText = 'تأكيد', danger = false) {
    return new Promise(resolve => {
      const m = document.getElementById('modal');
      m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">
        <h3>${esc(title)}</h3><div class="sheet-body">${bodyHtml}</div>
        <div class="row gap"><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okText)}</button>
        <button class="btn ghost" data-no>إلغاء</button></div></div>`;
      m.hidden = false;
      const done = v => { m.hidden = true; m.innerHTML = ''; resolve(v); };
      m.querySelector('[data-ok]').onclick = () => done(true);
      m.querySelector('[data-no]').onclick = () => done(false);
      m.onclick = e => { if (e.target === m) done(false); };
    });
  }

  // «فين الصنف ده؟»: كل اللوكيشنات اللي فيها الصنف
  async function whereIs(visit, item) {
    let rows, stale = false;
    try {
      rows = await q(sb.from('v_plan').select('*').eq('visit_id', visit.id).eq('item', item));
    } catch (e) {
      // مفيش نت: من آخر نسخة محفوظة لخط السير
      const c = await cached('planall:' + visit.id, () => { throw e; });
      rows = c.data.filter(r => r.item === item); stale = true;
    }
    rows.sort((a, b) => b.planned - a.planned || b.available - a.available || a.location.localeCompare(b.location));
    const m = document.getElementById('modal');
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="فين الصنف ده؟">
      <h3>فين الصنف ده؟</h3><div class="row gap" dir="ltr">${codeHtml(item)}</div>
      ${stale ? '<p class="muted small">نسخة محفوظة</p>' : ''}
      <div class="stack">${rows.map(r => `<a class="card where" href="#/v/${visit.id}/loc/${enc(r.location)}">
        <strong dir="ltr">${esc(r.location)}</strong>
        <span class="muted small">متاح <b>${fmt(r.available)}</b> · هتاخد <b>${fmt(r.planned)}</b> · اتاخد <b>${fmt(r.taken)}</b></span></a>`).join('')
        || '<p class="muted">الصنف ده مش موجود في أي لوكيشن في الزيارة دي.</p>'}</div>
      <button class="btn" data-no>إغلاق</button></div>`;
    m.hidden = false;
    const close = () => { m.hidden = true; m.innerHTML = ''; window.removeEventListener('hashchange', close); };
    window.addEventListener('hashchange', close);
    m.querySelector('[data-no]').onclick = close;
    m.onclick = e => { if (e.target === m) close(); };
  }

  async function q(builder) {
    const { data, error } = await builder;
    if (error) throw error;
    return data;
  }
  async function rpc(name, args) {
    if (!state.online) throw new Error('Failed to fetch');
    return q(sb.rpc(name, args));
  }

  // بيجيب كل الصفوف على دفعات (السيرفر بيرجّع 1000 صف بالكتير في المرة)
  async function fetchAll(make) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const d = await q(make().range(from, from + 999));
      out.push(...d);
      if (d.length < 1000) return out;
    }
  }

  // أسماء الأصناف زي ما هي مكتوبة في الشيت (بالمسافات). الكود الموحّد بيفضل للمطابقة بس.
  const normCode = t => String(t ?? '').replace(/\s+/g, '').toUpperCase();
  async function loadLabels(force) {
    if (state.labelsLoaded && !force) return;
    try {
      const r = await cached('labels', () => fetchAll(() => sb.from('item_labels').select('*').order('code')));
      state.labels = Object.fromEntries(r.data.map(x => [x.code, x.label]));
    } catch (_) { /* لو جدول الأسماء لسه متعملش، نعرض الكود عادي */ }
    state.labelsLoaded = true;
  }
  const lbl = code => state.labels[code] || code;
  const codeHtml = code => `${Codes.swatch(code)}<span class="code" dir="ltr">${esc(lbl(code))}</span>`;
  async function saveLabels(names) {
    const uniq = [...new Set(names.map(n => String(n).trim()).filter(Boolean))];
    if (!uniq.length) return;
    try {
      await rpc('save_labels', { p_rows: uniq });
      uniq.forEach(n => (state.labels[normCode(n)] = n));
    } catch (e) { console.warn('save_labels failed (run 002_item_labels.sql?)', e); }
  }

  // بيجيب البيانات ويحفظ نسخة؛ لو مفيش نت يرجّع آخر نسخة محفوظة
  async function cached(key, fetcher) {
    try {
      const data = await fetcher();
      try { localStorage.setItem('c:' + key, JSON.stringify(data)); } catch (_) {}
      return { data, stale: false };
    } catch (e) {
      let raw = null;
      try { raw = localStorage.getItem('c:' + key); } catch (_) {}
      if (raw) return { data: JSON.parse(raw), stale: true };
      throw e;
    }
  }

  // لو المستخدم في نص كتابة رقم والشاشة اتحدّثت، نرجّع اللي كان كاتبه
  function snapshotInputs() {
    const s = {};
    $app.querySelectorAll('input[data-key]').forEach(i => { if (i.dataset.dirty) s[i.dataset.key] = i.value; });
    const f = document.activeElement?.dataset?.key;
    return { s, f };
  }
  function restoreInputs(snap) {
    $app.querySelectorAll('input[data-key]').forEach(i => {
      if (i.dataset.key in snap.s) { i.value = snap.s[i.dataset.key]; i.dataset.dirty = '1'; }
      if (i.dataset.key === snap.f) i.focus();
    });
  }
  $app.addEventListener('input', e => { if (e.target.dataset?.key) e.target.dataset.dirty = '1'; });

  function header(title, back) {
    const p = state.profile;
    return `<header class="top">
      ${back ? `<a class="back" href="${back}" aria-label="رجوع">→</a>` : '<span class="brand">◎</span>'}
      <h1>${esc(title)}</h1>
      <div class="who"><span>${esc(p?.display_name || '')}${isAdmin() ? ' · مسؤول' : ''}</span>
      <button class="link" data-logout>خروج</button></div>
    </header>`;
  }

  // ------------------------------------------------------------------ auth
  function renderLogin(msg) {
    $app.innerHTML = `<section class="login">
      <div class="logo">◎</div><h1>تحضير الكابلات</h1>
      <form id="lf" class="card stack" autocomplete="on">
        <label>اسم المستخدم<input name="u" autocapitalize="none" autocomplete="username" required dir="ltr"></label>
        <label>الرقم السري<input name="p" type="password" inputmode="numeric" pattern="\\d{4,6}" autocomplete="current-password" required dir="ltr"></label>
        <button class="btn primary big">دخول</button>
        <p class="error" ${msg ? '' : 'hidden'}>${esc(msg || '')}</p>
      </form></section>`;
    document.getElementById('lf').onsubmit = async e => {
      e.preventDefault();
      const f = e.target, btn = f.querySelector('button');
      btn.disabled = true;
      const { error } = await sb.auth.signInWithPassword({
        email: f.u.value.trim().toLowerCase() + '@' + cfg.EMAIL_DOMAIN,
        password: 'cp-' + f.p.value.trim(),
      });
      btn.disabled = false;
      if (error) renderLogin(errMsg(error));
    };
  }

  async function loadProfile() {
    const r = await cached('profile', () => q(sb.from('profiles').select('*').eq('id', state.session.user.id).single()));
    state.profile = r.data;
  }

  // ------------------------------------------------------------------ realtime
  function ensureChannel(visitId) {
    if (state.channelVisit === visitId) return;
    if (state.channel) sb.removeChannel(state.channel);
    state.channel = null; state.channelVisit = visitId;
    if (!visitId) return;
    let t;
    const refresh = () => { clearTimeout(t); t = setTimeout(() => route(true), 300); };
    const ch = sb.channel('visit-' + visitId);
    for (const table of ['operations', 'prep_items', 'stock', 'custom_qty']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: 'visit_id=eq.' + visitId }, refresh);
    }
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'visits', filter: 'id=eq.' + visitId }, refresh);
    ch.subscribe();
    state.channel = ch;
  }

  // ------------------------------------------------------------------ visits list
  async function renderVisits() {
    ensureChannel(null);
    const { data: visits, stale } = await cached('visits',
      () => q(sb.from('visits').select('*').order('status', { ascending: false }).order('visit_date', { ascending: false })));
    const open = visits.filter(v => v.status === 'open'), closed = visits.filter(v => v.status !== 'open');
    const card = v => `<a class="card visit" href="#/v/${v.id}">
        <div><strong>${esc(v.name)}</strong><div class="muted">${esc(v.visit_date)}</div></div>
        <span class="pill ${v.status}">${v.status === 'open' ? 'شغالة' : 'منتهية'}</span></a>`;
    $app.innerHTML = header('الزيارات') + `<section class="pad stack">
      ${stale ? '<p class="muted small">نسخة محفوظة</p>' : ''}
      ${isAdmin() ? `<form id="nv" class="card row gap wrap">
          <input name="name" placeholder="اسم الزيارة الجديدة" required>
          <input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}">
          <button class="btn primary">+ زيارة جديدة</button></form>
          <a class="link" href="#/users">إدارة المستخدمين ←</a>` : ''}
      <h2>شغالة</h2>${open.map(card).join('') || '<p class="muted">مفيش زيارات شغالة</p>'}
      ${closed.length ? `<h2>الأرشيف</h2>${closed.map(card).join('')}` : ''}
    </section>`;
    const nv = document.getElementById('nv');
    if (nv) nv.onsubmit = async e => {
      e.preventDefault();
      try {
        const id = await rpc('create_visit', { p_name: nv.name.value, p_date: nv.date.value || null });
        location.hash = '#/v/' + id + '/admin';
      } catch (err) { toast(errMsg(err), 'error'); }
    };
  }

  // ------------------------------------------------------------------ visit
  const TABS = [['route', 'خط السير'], ['prep', 'التحضير'], ['log', 'السجل'], ['admin', 'إدارة']];

  async function loadVisit(id) {
    return (await cached('visit:' + id, () => q(sb.from('visits').select('*').eq('id', id).single()))).data;
  }

  async function renderVisit(id, tab) {
    ensureChannel(id);
    const [visit] = await Promise.all([loadVisit(id), loadLabels()]);
    const tabs = TABS.filter(([k]) => k !== 'admin' || isAdmin());
    tab = tabs.some(([k]) => k === tab) ? tab : 'route';
    const closed = visit.status !== 'open';
    let body = '';
    if (tab === 'route') body = await routeTab(visit);
    if (tab === 'prep') body = await prepTab(visit);
    if (tab === 'log') body = await logTab(visit);
    if (tab === 'admin') body = await adminTab(visit);
    $app.innerHTML = header(visit.name, '#/') + `
      ${closed ? '<div class="banner">الزيارة منتهية — للقراءة بس</div>' : ''}
      <nav class="tabs">${tabs.map(([k, t]) => `<a href="#/v/${id}/${k}" class="${k === tab ? 'on' : ''}">${t}</a>`).join('')}</nav>
      <section class="pad stack">${body}</section>`;
    bindVisit(visit, tab);
  }

  async function routeTab(visit) {
    const [{ data: plan, stale }, { data: sum }] = await Promise.all([
      cached('planall:' + visit.id, () => fetchAll(() => sb.from('v_plan').select('*').eq('visit_id', visit.id).order('location').order('item'))),
      cached('prep:' + visit.id, () => q(sb.from('v_prep_summary').select('*').eq('visit_id', visit.id))),
    ]);
    const req = sum.reduce((a, r) => a + +r.required, 0);
    const prep = sum.reduce((a, r) => a + Math.min(+r.prepared, +r.required), 0);
    const pct = req ? Math.round((prep / req) * 100) : 0;
    if (!plan.length) return `<p class="muted">لسه مفيش خطة — ${isAdmin() ? 'استورد الشيتين من تبويب «إدارة»' : 'المسؤول لسه مستوردش الشيتات'}.</p>`;

    // تجميع حسب اللوكيشن
    const by = new Map();
    for (const r of plan) {
      const g = by.get(r.location) || { location: r.location, available: 0, planned: 0, taken: 0, to_take: 0, items: 0, items_planned: 0, items_done: 0 };
      g.available += +r.available; g.planned += +r.planned; g.taken += +r.taken; g.to_take += +r.to_take; g.items++;
      if (+r.planned > 0) g.items_planned++;
      if (r.done) g.items_done++;
      by.set(r.location, g);
    }
    const all = [...by.values()];
    const priority = all.filter(g => g.planned > 0 || g.taken > 0).sort((a, b) => b.planned - a.planned || a.location.localeCompare(b.location));
    priority.forEach((g, i) => (g.stop_no = i + 1));
    all.sort((a, b) => b.planned - a.planned || a.location.localeCompare(b.location));
    const f = state.routeFilter === 'all' ? 'all' : 'priority';
    const list = f === 'all' ? all : priority;

    return `${stale ? '<p class="muted small">نسخة محفوظة</p>' : ''}
      <div class="card"><div class="row between"><strong>التقدم الكلي</strong><span>${pct}%</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="muted small">${fmt(prep)} من ${fmt(req)}</div></div>
      <div class="chips">
        <button class="chip ${f === 'priority' ? 'on' : ''}" data-rf="priority">أولوية عالية <b>${priority.length}</b></button>
        <button class="chip ${f === 'all' ? 'on' : ''}" data-rf="all">الكل <b>${all.length}</b></button>
      </div>
      <input id="locsearch" type="search" placeholder="بحث عن لوكيشن…" dir="ltr" autocomplete="off" value="${esc(state.locq || '')}">
      <p id="locnone" class="muted" hidden></p>
      <ol class="stops">${list.map(g => {
        const done = g.items_planned > 0 && g.items_done >= g.items_planned;
        const num = done ? '✓' : g.stop_no || '·';
        return `<li data-loc="${esc(String(g.location).toLowerCase().replace(/\s+/g, ''))}"><a class="card stop ${done ? 'done' : ''} ${g.planned > 0 ? '' : 'low'}" href="#/v/${visit.id}/loc/${enc(g.location)}">
        <span class="num">${num}</span>
        <div class="grow"><strong dir="ltr">${esc(g.location)}</strong>
          <div class="muted small">${g.items} صنف · متاح ${fmt(g.available)}${g.planned > 0 ? ` · متبقي ${fmt(g.to_take)}` : ''}</div></div>
        <div class="qty">${fmt(g.planned)}<small>هتاخد</small></div></a></li>`;
      }).join('')}</ol>`;
  }

  async function prepTab(visit) {
    const { data: rows, stale } = await cached('prep:' + visit.id,
      () => q(sb.from('v_prep_summary').select('*').eq('visit_id', visit.id)));
    rows.sort((a, b) => a.item.localeCompare(b.item));
    const counts = {};
    rows.forEach(r => (counts[r.status] = (counts[r.status] || 0) + 1));
    const filters = [['all', 'الكل', rows.length], ...Object.entries(Excel.STATUS).map(([k, t]) => [k, t, counts[k] || 0])]
      .filter(f => f[0] === 'all' || f[2]);
    if (state.prep?.visit !== visit.id) state.prep = { visit: visit.id, open: true, f: 'all', s: '', fam: '', size: '', c1: '', mix: '' };
    if (!filters.some(x => x[0] === state.prep.f)) state.prep.f = 'all';
    return `${stale ? '<p class="muted small">نسخة محفوظة</p>' : ''}
      <input id="search" type="search" placeholder="بحث عن صنف…" dir="ltr" value="${esc(state.prep.s)}">
      <div id="picker" class="picker"></div>
      <div class="chips">${filters.map(([k, t, n]) => `<button class="chip ${k === state.prep.f ? 'on' : ''}" data-f="${k}">${t} <b>${n}</b></button>`).join('')}</div>
      <p id="prepcount" class="muted small" aria-live="polite"></p>
      <div class="table" id="prep">
        <div class="tr th"><span>الصنف</span><span>مطلوب</span><span>محضّر</span><span>متبقي</span></div>
        ${rows.map(r => `<div class="tr" data-s="${r.status}" data-i="${esc(lbl(r.item).toLowerCase())}" data-code="${esc(r.item)}">
          <button class="item" title="فين الصنف ده؟">${codeHtml(r.item)} <i class="dot ${r.status}" title="${Excel.STATUS[r.status]}"></i></button>
          <span>${fmt(r.required)}</span><span>${fmt(r.prepared)}</span>
          <span class="${+r.over ? 'warn' : ''}">${+r.over ? '+' + fmt(r.over) : fmt(r.remaining)}</span></div>`).join('')}
      </div>`;
  }

  async function logTab(visit) {
    const { data: log, stale } = await cached('log:' + visit.id,
      () => q(sb.from('v_log').select('*').eq('visit_id', visit.id).order('created_at', { ascending: false })));
    if (!log.length) return '<p class="muted">لسه مفيش عمليات.</p>';
    const me = state.profile.id, open = visit.status === 'open';
    return `${stale ? '<p class="muted small">نسخة محفوظة</p>' : ''}` + log.map(b => {
      const cancelled = !!b.cancelled_by_batch, isCancel = b.kind === 'cancel';
      const canCancel = open && !isCancel && !cancelled && (b.user_id === me || isAdmin());
      return `<div class="card log ${cancelled ? 'cancelled' : ''} ${isCancel ? 'is-cancel' : ''}">
        <div class="row between"><strong>${isCancel ? 'إلغاء عملية' : b.batch_location ? 'أخذ لوكيشن كامل ' + esc(b.batch_location) : 'أخذ'}</strong>
          <span class="muted small">${new Date(b.created_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
        <div class="muted small">${esc(b.user_name)}</div>
        <ul class="lines">${b.lines.map(l => `<li>${codeHtml(l.item)} · <span dir="ltr">${esc(l.location)}</span> · <b>${fmt(l.qty)}</b></li>`).join('')}</ul>
        ${cancelled ? `<div class="small warn">اتلغت بواسطة ${esc(b.cancelled_by_name)}</div>` : ''}
        ${canCancel ? `<button class="btn ghost small" data-cancel="${b.batch_id}">إلغاء العملية</button>` : ''}
      </div>`;
    }).join('');
  }

  async function adminTab(visit) {
    const [{ data: sum }, { data: log }] = await Promise.all([
      cached('prep:' + visit.id, () => q(sb.from('v_prep_summary').select('*').eq('visit_id', visit.id))),
      cached('log:' + visit.id, () => q(sb.from('v_log').select('*').eq('visit_id', visit.id).order('created_at', { ascending: false }))),
    ]);
    const stockCount = (await cached('stockcount:' + visit.id, async () => {
      const { count, error } = await sb.from('stock').select('*', { count: 'exact', head: true }).eq('visit_id', visit.id);
      if (error) throw error;
      return count;
    })).data;
    const locked = log.length > 0, open = visit.status === 'open';
    const c = s => sum.filter(r => r.status === s).length;
    return `
      ${open ? `<div class="card stack">
        <h3>1) شيت التحضير</h3>
        <p class="muted small">${sum.length ? `فيه ${sum.length} صنف. إعادة الاستيراد بتحدّث المطلوب ومش بتمسح أي خصم.` : 'لسه متستوردش.'}</p>
        <label class="btn file">اختار ملف Excel<input type="file" accept=".xlsx,.xls" data-import="prep" hidden></label>
      </div>
      <div class="card stack">
        <h3>2) شيت اللوكيشنات</h3>
        <p class="muted small">${stockCount ? `فيه ${stockCount} سطر.` : 'لسه متستوردش.'} ${locked ? '<b>مقفول</b> لأن الخصم بدأ.' : ''}</p>
        <label class="btn file ${locked ? 'disabled' : ''}">اختار ملف Excel<input type="file" accept=".xlsx,.xls" data-import="stock" hidden ${locked ? 'disabled' : ''}></label>
      </div>` : ''}
      <div class="card stack">
        <h3>الملخص</h3>
        <div class="stats"><div><b>${c('complete')}</b>مكتمل</div><div><b>${c('partial') + c('pending')}</b>ناقص</div>
          <div><b>${c('over')}</b>زيادة</div><div><b>${c('removed')}</b>اتشال</div></div>
        <button class="btn" data-export>تحميل تقرير Excel</button>
        ${open ? '<button class="btn danger" data-close>إنهاء الزيارة</button>' : ''}
      </div>`;
  }

  function bindVisit(visit, tab) {
    if (tab === 'route') {
      const box = document.getElementById('locsearch');
      if (box) {
        const none = document.getElementById('locnone');
        const apply = () => {
          state.locq = box.value;
          const v = box.value.trim().toLowerCase().replace(/\s+/g, '');
          let shown = 0;
          document.querySelectorAll('.stops li').forEach(li => { li.hidden = !!v && !li.dataset.loc.includes(v); if (!li.hidden) shown++; });
          none.hidden = shown > 0;
          // لوكيشن مش في خط السير: نقدر نفتحه برضه ونشوف اللي فيه
          none.innerHTML = shown ? '' : `مفيش لوكيشن بالاسم ده في القائمة. <a class="link" href="#/v/${visit.id}/loc/${enc(box.value.trim().toUpperCase())}">افتح ${esc(box.value.trim().toUpperCase())}</a>`;
        };
        box.oninput = apply;
        document.querySelectorAll('[data-rf]').forEach(b => (b.onclick = () => { state.routeFilter = b.dataset.rf; route(true); }));
        box.onkeydown = e => {
          if (e.key !== 'Enter') return;
          const vis = [...document.querySelectorAll('.stops li:not([hidden]) a')];
          if (vis.length === 1) location.hash = vis[0].getAttribute('href').slice(1);
          else if (!vis.length && box.value.trim()) location.hash = `/v/${visit.id}/loc/${enc(box.value.trim().toUpperCase())}`;
        };
        if (box.value) apply();
      }
    }
    if (tab === 'prep') {
      const search = document.getElementById('search'), picker = document.getElementById('picker'), P = state.prep;
      const rows = [...document.querySelectorAll('#prep .tr[data-s]')].map(el => ({ el, c: Codes.parse(el.dataset.code) }));
      const uniq = (list, k) => [...new Set(list.map(r => r.c[k]).filter(Boolean))].sort();

      // اللوحة بتعرض بس العائلات والمقاسات والألوان الموجودة في الزيارة
      const drawPicker = () => {
        const known = rows.filter(r => r.c);
        const fams = Codes.families.filter(f => known.some(r => r.c.fam === f));
        if (!fams.includes(P.fam)) P.fam = '';
        const inFam = known.filter(r => r.c.fam === P.fam), sizes = P.fam ? uniq(inFam, 'size') : [];
        if (sizes.length === 1) P.size = sizes[0];
        if (!sizes.includes(P.size)) P.size = '';
        const inSize = inFam.filter(r => r.c.size === P.size), colors = P.size ? uniq(inSize, 'c1') : [];
        if (!colors.includes(P.c1)) P.c1 = '';
        const inColor = inSize.filter(r => r.c.c1 === P.c1), mixes = P.c1 ? uniq(inColor, 'c2') : [];
        if (P.mix && P.mix !== 'solid' && !mixes.includes(P.mix)) P.mix = '';
        const btn = (k, v, text, bg, fg) => `<button class="pk ${P[k] === v ? 'on' : ''}" data-k="${k}" data-v="${esc(v)}" aria-pressed="${P[k] === v}" style="background:${bg};color:${fg}">${P[k] === v && (k === 'c1' || k === 'mix') ? '✓ ' : ''}${text}</button>`;
        const line = (label, html, cls = '') => `<div class="pkrow ${cls}" dir="ltr" role="group" aria-label="${label}">${html}</div>`;
        const chosen = [P.fam, P.size, P.c1 + (P.mix === 'solid' ? ' سادة' : P.mix ? '-' + P.mix : '')].filter(Boolean).join(' ');
        const scroll = [...picker.querySelectorAll('.pkrow')].map(x => x.scrollLeft);
        picker.innerHTML = !fams.length ? '' : `<div class="row between">
            <button class="pkhead" data-toggle aria-expanded="${P.open}">لوحة الاختصارات السريعة: ${P.open ? '' : `${chosen ? `<bdi>${esc(chosen)}</bdi>` : ''} ▾`}</button>
            ${chosen ? '<button class="pkhead" data-reset aria-label="مسح الاختيار"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M17.65 6.35A8 8 0 1 0 19.73 14h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z"/></svg></button>' : ''}</div>
          ${P.open ? line('العائلة', fams.map(f => btn('fam', f, f, ...Codes.fam(f))).join(''), 'fams')
            + (sizes.length ? line('المقاس', sizes.map(z => btn('size', z, z, '#00b0ff', '#fff')).join(''), 'sizes') : '')
            + (colors.length ? line('اللون', colors.map(c => btn('c1', c, esc(c), ...Codes.color(c))).join('')) : '')
            + (mixes.length ? `<div class="pkmix"><p>اختصارات المكس للون (<bdi>${esc(P.c1)}</bdi>):</p>` + line('المكس', (inColor.some(r => !r.c.c2) ? btn('mix', 'solid', esc(P.c1), ...Codes.color(P.c1)) : '')
              + mixes.map(c => btn('mix', c, `<b>${esc(P.c1)} -<span style="color:${Codes.color(c)[0]}">${esc(c)}</span></b>`, Codes.paint(P.c1, c), '#000')).join('')) + '</div>' : '') : ''}`;
        picker.querySelectorAll('.pkrow').forEach((x, i) => (x.scrollLeft = scroll[i] || 0));
      };
      const apply = () => {
        const s = search.value.trim().toLowerCase().replace(/\s+/g, '');
        P.s = search.value;
        let shown = 0;
        rows.forEach(({ el, c }) => {
          const pick = !P.fam || (c && c.fam === P.fam && (!P.size || c.size === P.size) && (!P.c1 || c.c1 === P.c1)
            && (!P.mix || c.c2 === (P.mix === 'solid' ? '' : P.mix)));
          const ok = pick && (P.f === 'all' || el.dataset.s === P.f) && el.dataset.i.replace(/\s+/g, '').includes(s);
          el.hidden = !ok; if (ok) shown++;
        });
        document.getElementById('prepcount').textContent = !rows.length ? '' : shown ? `ظاهر ${shown} من ${rows.length} — دوس على الصنف تعرف هو فين` : 'مفيش أصناف بالاختيار ده';
      };
      search.oninput = apply;
      document.querySelectorAll('[data-f]').forEach(b => (b.onclick = () => {
        P.f = b.dataset.f; document.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b)); apply();
      }));
      picker.onclick = e => {
        const b = e.target.closest('button');
        if (!b) return;
        if ('toggle' in b.dataset) P.open = !P.open;
        else if ('reset' in b.dataset) P.fam = P.size = P.c1 = P.mix = '';
        else {
          const { k, v } = b.dataset, order = ['fam', 'size', 'c1', 'mix'];
          P[k] = P[k] === v ? '' : v; // دوسة تانية بتلغي الاختيار
          order.slice(order.indexOf(k) + 1).forEach(x => (P[x] = ''));
          // اختيار لون بيحدد السادة على طول؛ دوسة على السادة تاني بتعرض اللون بكل المكس بتاعه
          if (k === 'c1' && P.c1 && rows.some(r => r.c && r.c.fam === P.fam && r.c.size === P.size && r.c.c1 === P.c1 && !r.c.c2)) P.mix = 'solid';
        }
        drawPicker(); apply();
      };
      rows.forEach(({ el }) => (el.onclick = () => whereIs(visit, el.dataset.code).catch(e => toast(errMsg(e), 'error'))));
      drawPicker(); apply();
    }

    $app.querySelectorAll('[data-cancel]').forEach(b => (b.onclick = async () => {
      if (!(await confirmBox('إلغاء العملية؟', '<p>الكميات هترجع للمتبقي، والعملية هتفضل ظاهرة في السجل إنها اتلغت.</p>', 'إلغاء العملية', true))) return;
      try { await rpc('cancel_batch', { p_batch: b.dataset.cancel }); toast('اتلغت العملية', 'ok'); route(true); }
      catch (e) { toast(errMsg(e), 'error'); }
    }));

    $app.querySelectorAll('[data-import]').forEach(inp => (inp.onchange = async () => {
      const file = inp.files[0]; inp.value = '';
      if (!file) return;
      let rows;
      try { rows = Excel.firstSheetRows(await file.arrayBuffer()); }
      catch (_) { return toast('الملف مش Excel مفهوم', 'error'); }
      try {
        if (inp.dataset.import === 'stock') await importStock(visit, rows);
        else await importPrep(visit, rows);
      } catch (e) { toast(errMsg(e), 'error'); }
    }));

    const ex = $app.querySelector('[data-export]');
    if (ex) ex.onclick = async () => {
      try {
        const [summary, log] = await Promise.all([
          q(sb.from('v_prep_summary').select('*').eq('visit_id', visit.id).order('item')),
          q(sb.from('v_log').select('*').eq('visit_id', visit.id).order('created_at')),
        ]);
        Excel.exportVisit(visit, summary, log, state.labels);
      } catch (e) { toast(errMsg(e), 'error'); }
    };

    const cl = $app.querySelector('[data-close]');
    if (cl) cl.onclick = async () => {
      const sum = await q(sb.from('v_prep_summary').select('*').eq('visit_id', visit.id));
      const short = sum.filter(r => r.status === 'pending' || r.status === 'partial');
      const over = sum.filter(r => r.status === 'over');
      const body = `<p>${sum.filter(r => r.status === 'complete').length} صنف مكتمل.</p>
        ${short.length ? `<p class="warn">${short.length} صنف ناقص:</p><ul class="lines">${short.slice(0, 12).map(r => `<li dir="ltr">${codeHtml(r.item)} — ${fmt(r.remaining)}</li>`).join('')}</ul>` : ''}
        ${over.length ? `<p class="warn">${over.length} صنف زيادة.</p>` : ''}
        <p>بعد الإنهاء محدش هيقدر يخصم أو يلغي.</p>`;
      if (!(await confirmBox('إنهاء الزيارة؟', body, 'إنهاء الزيارة', true))) return;
      try { await rpc('close_visit', { p_visit: visit.id }); toast('الزيارة اتقفلت', 'ok'); route(true); }
      catch (e) { toast(errMsg(e), 'error'); }
    };
  }

  async function importStock(visit, rows) {
    const parsed = Excel.parseStock(rows);
    if (!parsed.length) return toast('مفيش سطور مفهومة (A كود، B لوكيشن، C طول البكرة)', 'error');
    const locs = new Set(parsed.map(r => r.location.toUpperCase())).size;
    if (!(await confirmBox('استيراد شيت اللوكيشنات', `<p>${parsed.length} بكرة في ${locs} لوكيشن.</p><p>هيستبدل أي بيانات لوكيشنات قديمة في الزيارة دي (والكميات المخصصة).</p>`, 'استيراد'))) return;
    const r = await rpc('import_stock', { p_visit: visit.id, p_rows: parsed });
    await saveLabels(parsed.map(x => x.item));
    toast(`اتستورد: ${r.items} صنف في ${r.locations} لوكيشن`, 'ok');
    route(true);
  }

  async function importPrep(visit, rows) {
    const parsed = Excel.parsePrep(rows);
    if (!parsed.length) return toast('مفيش أصناف مفهومة في الشيت', 'error');
    await saveLabels(parsed.map(x => x.item));
    const p = await rpc('import_prep', { p_visit: visit.id, p_rows: parsed, p_apply: false });
    const list = (arr, f) => arr.length ? `<ul class="lines">${arr.slice(0, 15).map(x => `<li dir="ltr">${f(x)}</li>`).join('')}${arr.length > 15 ? `<li>… و${arr.length - 15} كمان</li>` : ''}</ul>` : '';
    const body = `<p>${p.total} صنف في الشيت.</p>
      ${p.added.length ? `<p><b>${p.added.length}</b> صنف جديد</p>` : ''}
      ${p.changed.length ? `<p><b>${p.changed.length}</b> صنف المطلوب بتاعه هيتغير</p>${list(p.changed, x => `${codeHtml(x.item)}: ${fmt(x.from)} ← ${fmt(x.to)}`)}` : ''}
      ${p.removed.length ? `<p class="warn"><b>${p.removed.length}</b> صنف مش في الشيت الجديد (اللي اتخصم منه هيفضل بعلامة «اتشال»)</p>${list(p.removed, x => codeHtml(x.item))}` : ''}
      ${p.over.length ? `<p class="warn"><b>${p.over.length}</b> صنف هيبقى زيادة عن المطلوب</p>${list(p.over, x => `${codeHtml(x.item)}: محضّر ${fmt(x.prepared)} / مطلوب ${fmt(x.required)}`)}` : ''}`;
    if (!(await confirmBox('استيراد شيت التحضير', body, 'تأكيد الاستيراد'))) return;
    await rpc('import_prep', { p_visit: visit.id, p_rows: parsed, p_apply: true });
    toast('اتستورد شيت التحضير', 'ok');
    route(true);
  }

  // ------------------------------------------------------------------ location
  async function renderLocation(id, loc) {
    ensureChannel(id);
    const [visit] = await Promise.all([loadVisit(id), loadLabels()]);
    const [{ data: plan, stale }, { data: sum }] = await Promise.all([
      cached(`plan:${id}:${loc}`, () => q(sb.from('v_plan').select('*').eq('visit_id', id).eq('location', loc))),
      cached('prep:' + id, () => q(sb.from('v_prep_summary').select('*').eq('visit_id', id))),
    ]);
    const byItem = Object.fromEntries(sum.map(r => [r.item, r]));
    const open = visit.status === 'open', canAct = open && state.online;
    const rows = plan.slice()
      .sort((a, b) => (a.done - b.done) || (+b.planned - +a.planned) || a.item.localeCompare(b.item));
    const toTakeTotal = plan.reduce((a, r) => a + +r.to_take, 0);

    $app.innerHTML = header('لوكيشن ' + loc, `#/v/${id}/route`) + `<section class="pad stack">
      ${stale ? '<p class="muted small">نسخة محفوظة</p>' : ''}
      ${open ? `<button class="btn primary big" data-takeall ${canAct && toTakeTotal > 0 ? '' : 'disabled'}>
        تم أخذ اللوكيشن كله <small>(${fmt(toTakeTotal)})</small></button>` : ''}
      ${rows.map(r => {
        const s = byItem[r.item] || {};
        return `<div class="card item ${r.done ? 'done' : ''}">
          <div class="row between"><strong>${codeHtml(r.item)}</strong>
            ${r.done ? '<span class="pill ok">✓ اتاخد</span>' : ''}${r.custom_qty !== null ? '<span class="pill">مخصص</span>' : ''}</div>
          <div class="grid4">
            <div><small>المتاح</small>${fmt(r.available)}</div>
            <div class="hl"><small>هتاخد</small>${fmt(r.planned)}</div>
            <div><small>اتاخد</small>${fmt(r.taken)}</div>
            <div><small>هتسيب</small>${fmt(r.leave_behind)}</div>
          </div>
          <div class="muted small">الصنف كله: مطلوب ${fmt(s.required)} · محضّر ${fmt(s.prepared)} · ${+s.over ? `<span class="warn">زيادة ${fmt(s.over)}</span>` : `متبقي ${fmt(s.remaining)}`}</div>
          ${open ? `<div class="row gap take">
            <input type="number" inputmode="decimal" min="0" step="any" data-key="q:${esc(r.item)}" value="${+r.to_take || ''}" placeholder="الكمية" ${canAct ? '' : 'disabled'}>
            <button class="btn primary" data-take="${esc(r.item)}" ${canAct ? '' : 'disabled'}>تم الأخذ</button></div>` : ''}
          ${open && isAdmin() ? `<details class="custom"><summary>تخصيص الكمية${r.custom_qty !== null ? ` (${fmt(r.custom_qty)})` : ''}</summary>
            <div class="row gap"><input type="number" inputmode="decimal" min="0" step="any" data-key="c:${esc(r.item)}" value="${r.custom_qty ?? ''}" placeholder="كمية مخصصة">
            <button class="btn" data-custom="${esc(r.item)}">حفظ</button>
            ${r.custom_qty !== null ? `<button class="btn ghost" data-uncustom="${esc(r.item)}">تلقائي</button>` : ''}</div></details>` : ''}
        </div>`;
      }).join('') || '<p class="muted">مفيش أصناف هتتاخد من اللوكيشن ده.</p>'}
    </section>`;

    const take = async (fn, args, label) => {
      try { await rpc(fn, args); }
      catch (e) {
        if (errCode(e) !== 'OVER_REQUIRED') throw e;
        let over = [];
        try { over = JSON.parse(e.details || '[]'); } catch (_) {}
        const body = `<p>الكمية دي هتعدّي المطلوب:</p><ul class="lines">${over.map(o =>
          `<li dir="ltr">${codeHtml(o.item)}: مطلوب ${fmt(o.required)} · محضّر ${fmt(o.prepared)} · هتاخد ${fmt(o.qty)}</li>`).join('')}</ul><p>متأكد؟</p>`;
        if (!(await confirmBox('زيادة عن المطلوب', body, 'أيوه، خصم', true))) return false;
        await rpc(fn, { ...args, p_allow_over: true });
      }
      toast(label, 'ok');
      return true;
    };

    $app.querySelectorAll('[data-take]').forEach(b => (b.onclick = async () => {
      const item = b.dataset.take;
      const inp = $app.querySelector(`input[data-key="q:${CSS.escape(item)}"]`);
      const qty = Number(inp.value);
      if (!(qty > 0)) return toast(ERR.INVALID_QTY, 'error');
      b.disabled = true;
      try { if (await take('take_item', { p_visit: id, p_item: item, p_location: loc, p_qty: qty }, `اتخصم ${fmt(qty)} من ${lbl(item)}`)) { delete inp.dataset.dirty; route(true); } }
      catch (e) { toast(errMsg(e), 'error'); }
      b.disabled = false;
    }));

    const all = $app.querySelector('[data-takeall]');
    if (all) all.onclick = async () => {
      const items = plan.filter(r => +r.to_take > 0);
      const body = `<ul class="lines">${items.map(r => `<li dir="ltr">${codeHtml(r.item)} — ${fmt(r.to_take)}</li>`).join('')}</ul>`;
      if (!(await confirmBox(`أخذ كل اللي متبقي من ${loc}؟`, body, 'تم الأخذ'))) return;
      all.disabled = true;
      try { if (await take('take_location', { p_visit: id, p_location: loc }, 'اتخصم اللوكيشن كله')) route(true); }
      catch (e) { toast(errMsg(e), 'error'); }
      all.disabled = false;
    };

    const setCustom = async (item, qty) => {
      try { await rpc('set_custom_qty', { p_visit: id, p_item: item, p_location: loc, p_qty: qty }); toast('اتحفظ', 'ok'); route(true); }
      catch (e) { toast(errMsg(e), 'error'); }
    };
    $app.querySelectorAll('[data-custom]').forEach(b => (b.onclick = () => {
      const v = $app.querySelector(`input[data-key="c:${CSS.escape(b.dataset.custom)}"]`).value;
      if (v === '' || Number(v) < 0) return toast(ERR.INVALID_QTY, 'error');
      setCustom(b.dataset.custom, Number(v));
    }));
    $app.querySelectorAll('[data-uncustom]').forEach(b => (b.onclick = () => setCustom(b.dataset.uncustom, null)));
  }

  // ------------------------------------------------------------------ users (admin)
  async function renderUsers() {
    ensureChannel(null);
    if (!isAdmin()) { location.hash = '#/'; return; }
    const users = await q(sb.from('profiles').select('*').order('display_name'));
    $app.innerHTML = header('المستخدمين', '#/') + `<section class="pad stack">
      <form id="nu" class="card stack">
        <h3>مستخدم جديد</h3>
        <label>الاسم<input name="display_name" required></label>
        <label>اسم المستخدم (إنجليزي)<input name="username" required dir="ltr" autocapitalize="none" pattern="[a-zA-Z0-9_.\\-]{2,32}"></label>
        <label>الرقم السري (4–6 أرقام)<input name="pin" required dir="ltr" inputmode="numeric" pattern="\\d{4,6}"></label>
        <label>الدور<select name="role"><option value="executor">منفذ</option><option value="admin">مسؤول</option></select></label>
        <button class="btn primary">إنشاء</button>
      </form>
      ${users.map(u => `<div class="card user ${u.active ? '' : 'off'}">
        <div class="row between"><div><strong>${esc(u.display_name)}</strong>
          <div class="muted small" dir="ltr">${esc(u.username)}</div></div>
          <span class="pill">${u.role === 'admin' ? 'مسؤول' : 'منفذ'}${u.active ? '' : ' · موقوف'}</span></div>
        ${u.id !== state.profile.id ? `<div class="row gap wrap">
          <button class="btn ghost small" data-pin="${u.id}">تغيير الرقم السري</button>
          <button class="btn ghost small" data-active="${u.id}" data-v="${!u.active}">${u.active ? 'إيقاف' : 'تفعيل'}</button>
        </div>` : ''}</div>`).join('')}
    </section>`;

    const call = async body => {
      const { data, error } = await sb.functions.invoke('admin-users', { body });
      if (error) {
        let code = error.message;
        try { code = (await error.context.json()).error || code; } catch (_) {}
        throw new Error(code);
      }
      return data;
    };
    document.getElementById('nu').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await call({ action: 'create', display_name: f.display_name.value.trim(), username: f.username.value.trim().toLowerCase(), pin: f.pin.value.trim(), role: f.role.value });
        toast('اتعمل الحساب', 'ok'); renderUsers();
      } catch (err) { toast(errMsg(err), 'error'); }
    };
    $app.querySelectorAll('[data-pin]').forEach(b => (b.onclick = async () => {
      const pin = prompt('الرقم السري الجديد (4–6 أرقام):');
      if (!pin) return;
      try { await call({ action: 'reset_pin', user_id: b.dataset.pin, pin: pin.trim() }); toast('اتغير الرقم السري', 'ok'); }
      catch (err) { toast(errMsg(err), 'error'); }
    }));
    $app.querySelectorAll('[data-active]').forEach(b => (b.onclick = async () => {
      try { await rpc('set_user_active', { p_user: b.dataset.active, p_active: b.dataset.v === 'true' }); renderUsers(); }
      catch (err) { toast(errMsg(err), 'error'); }
    }));
  }

  // ------------------------------------------------------------------ router
  let routing = false, again = false;
  async function route(keepInputs) {
    if (routing) { again = true; return; }
    routing = true;
    const snap = keepInputs ? snapshotInputs() : null;
    const y = window.scrollY;
    try {
      if (!state.session) { ensureChannel(null); renderLogin(); return; }
      if (!state.profile) await loadProfile();
      if (!state.profile?.active) { renderLogin('حسابك موقوف'); return; }
      const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
      if (parts[0] === 'v' && parts[1] && parts[2] === 'loc' && parts[3]) await renderLocation(parts[1], parts[3]);
      else if (parts[0] === 'v' && parts[1]) await renderVisit(parts[1], parts[2]);
      else if (parts[0] === 'users') await renderUsers();
      else await renderVisits();
      if (snap) { restoreInputs(snap); window.scrollTo(0, y); }
    } catch (e) {
      $app.innerHTML = (state.profile ? header('خطأ', '#/') : '') + `<section class="pad"><p class="error">${esc(errMsg(e))}</p>
        <button class="btn" onclick="location.reload()">إعادة المحاولة</button></section>`;
    } finally {
      routing = false;
      if (again) { again = false; route(true); }
    }
  }

  document.addEventListener('click', async e => {
    if (e.target.closest('[data-logout]')) {
      await sb.auth.signOut();
      try { Object.keys(localStorage).filter(k => k.startsWith('c:')).forEach(k => localStorage.removeItem(k)); } catch (_) {}
    }
  });

  function setOnline(v) {
    state.online = v;
    document.getElementById('offline').hidden = v;
    if (state.session) route(true);
  }
  window.addEventListener('online', () => setOnline(true));
  window.addEventListener('offline', () => setOnline(false));
  document.getElementById('offline').hidden = state.online;

  window.addEventListener('hashchange', () => route(false));
  sb.auth.onAuthStateChange((event, session) => {
    const changed = (session?.user?.id || null) !== (state.session?.user?.id || null);
    state.session = session;
    if (changed || event === 'INITIAL_SESSION') { state.profile = null; route(false); }
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
