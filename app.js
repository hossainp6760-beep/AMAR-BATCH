(function () {
  const $app = document.getElementById('app');
  const cfg = window.AMB;
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  let lang = 'bn';
  try { lang = localStorage.getItem('amb_lang') || 'bn'; } catch (e) {}
  let me = null;           // profile
  let drafts = [];         // File blobs for submit screen

  const t = (k) => (I18N[lang] && I18N[lang][k]) || k;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bnDigits = (s) => String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
  const num = (x) => (lang === 'bn' ? bnDigits(x) : String(x));
  const fmt = (iso, opts) => {
    const d = new Date(iso);
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', opts || { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' }).format(d);
  };
  const setLang = (l) => {
    lang = l; document.documentElement.lang = l;
    try { localStorage.setItem('amb_lang', l); } catch (e) {}
    if (me) sb.from('profiles').update({ lang: l }).eq('id', me.id).then(() => {});
    render();
  };
  window.__setLang = setLang;
  // installed app: open the board inside the app window (no browser bar)
  if (document.addEventListener) document.addEventListener('click', (e) => { const l = e.target.closest && e.target.closest('a[href^="board.html"]'); if (l && matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches) { e.preventDefault(); e.stopPropagation(); location.href = l.href; } }, true);

  const toggle = (light) => `<div class="tog${light ? ' light' : ''}"><button class="${lang === 'bn' ? 'on' : ''}" onclick="__setLang('bn')">বাংলা</button><button class="${lang === 'en' ? 'on' : ''}" onclick="__setLang('en')">English</button></div>`;
  const BOOK = (w) => `<svg width="${w}" height="${w * 0.78}" viewBox="0 0 72 56" aria-label="logo"><path d="M36 12C30 7 18 5 6 8V46C18 43 30 45 36 50Z" fill="#fff"/><path d="M36 12C42 7 54 5 66 8V46C54 43 42 45 36 50Z" fill="#CFE0FF"/><path d="M13 18c6-1 11 0 16 2M13 26c6-1 11 0 16 2M13 34c6-1 11 0 16 2M59 18c-6-1-11 0-16 2M59 26c-6-1-11 0-16 2M59 34c-6-1-11 0-16 2" fill="none" stroke="#2B6FE0" stroke-width="2.2" stroke-linecap="round"/></svg>`;

  const tabs = (on) => `<nav>${(me && (me.role === 'admin' || me.role === 'assistant') ? [['admin', '⚙', 'adminT'], ['hws', '✎', 'hsT']] : me && me.role === 'teacher' ? [['mine', '▶', 'mineT'], ['hws', '✎', 'hsT']] : me && me.role === 'parent' ? [['progress', '📊', 'tabProg'], ['batches', '📅', 'schedT'], ['more', '⋯', 'more']] : [['home', '⌂', 'home'], ['batches', '☰', 'batches'], ['hw', '✎', 'hw'], ['progress', '📊', 'tabProg'], ['more', '⋯', 'more']]).map(([r, i, k]) => `<a href="#/${r}" class="${on === r ? 'on' : ''}"><b>${i}</b>${t(k)}</a>`).join('')}${me && (me.role === 'student' || me.role === 'parent') ? '' : `<a href="#/logout"><b>⎋</b>${t('logout')}</a>`}</nav>`;
  const top = (title, sub, back, av) => `<div class="top"><div class="row">${back ? `<a href="#/${back}" style="color:#C9D3F0;text-decoration:none;font-weight:600">‹ ${t('back')}</a>` : ''}<div class="sp"></div>${toggle()}</div>${av ? `<div class="row" style="gap:12px;align-items:center">${av}<div>` : ''}<h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}${av ? '</div></div>' : ''}</div>`;
  const avatar = (p, size, edit) => {
    const s = size || 48; const ini = esc(((p && p.full_name) || '?').trim().charAt(0).toUpperCase());
    const inner = p && p.photo_url ? `<img src="${esc(p.photo_url)}" alt="" style="width:${s}px;height:${s}px;border-radius:50%;object-fit:cover;display:block">`
      : `<div style="width:${s}px;height:${s}px;border-radius:50%;background:#2B6FE0;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${Math.round(s * 0.45)}px">${ini}</div>`;
    return edit ? `<label style="cursor:pointer;display:block;flex:none" title="${esc(t('changePhoto'))}">${inner}<input id="avin" type="file" accept="image/*" hidden></label>` : `<div style="flex:none">${inner}</div>`;
  };
  async function uploadAvatar(uid, file) {
    const blob = await shrink(file, 480);
    const path = `${uid}/avatar.jpg`;
    const { error } = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
    if (error) return false;
    const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
    const { error: e2 } = await sb.from('profiles').update({ photo_url: url }).eq('id', uid);
    if (me && me.role === 'teacher') await sb.from('faculty').update({ photo_url: url }).eq('profile_id', uid);
    return !e2;
  }
  const statusPill = (s, due) => {
    if (!s) return due && new Date(due) < new Date() ? `<span class="pill p-bad">${t('late')}</span>` : `<span class="pill p-warn">${t('pending')}</span>`;
    const m = { submitted: ['p-blue', 'submitted'], checking: ['p-blue', 'checking'], review: ['p-warn', 'review'], published: ['p-ok', 'published'] }[s.status];
    return `<span class="pill ${m[0]}">${t(m[1])}</span>`;
  };

  // ---------- Screens ----------
  function splash() {
    $app.innerHTML = `<div class="splash"><div style="position:absolute;top:-120px;right:-140px;width:360px;height:360px;border-radius:50%;background:#1F5FD6;opacity:.22"></div>
      <div style="position:absolute;top:16px;right:16px;z-index:2">${toggle()}</div>
      <div class="logo" style="position:relative">${BOOK(88)}<div style="font-size:34px;font-weight:700">${t('app')}</div><div style="font-size:15px;font-weight:600;color:#CFE0FF">${t('academy')}</div><div style="font-size:14px;color:#B9C9F2">${t('slogan')}</div></div>
      <div style="flex:1;max-height:72px;min-height:28px"></div>
      <div style="font-size:30px;font-weight:700;line-height:1.2;position:relative">${t('hero')}</div>
      <div style="font-size:16px;line-height:1.6;color:#D3DDF7;margin:12px 0 24px;position:relative">${t('heroSub')}</div>
      <a href="#/signup" class="btn" style="background:#1F6FEB;text-decoration:none;position:relative">${t('start')}</a>
      <div style="margin-top:12px;position:relative"><a href="#/login" class="btn" style="background:transparent;border:1.5px solid #5B6785;color:#fff;text-decoration:none">${t('haveAcc')}</a></div></div>`;
  }

  const authEmail = (v) => (v.includes('@') ? v : `${v.replace(/\s/g, '')}@${cfg.EMAIL_DOMAIN}`);
  function login() {
    const logo = `<svg width="64" height="50" viewBox="0 0 72 56" aria-label="logo"><path d="M36 12C30 7 18 5 6 8V46C18 43 30 45 36 50Z" fill="#0D1B4C"/><path d="M36 12C42 7 54 5 66 8V46C54 43 42 45 36 50Z" fill="#1F5FD6"/><path d="M13 18c6-1 11 0 16 2M13 26c6-1 11 0 16 2M13 34c6-1 11 0 16 2M59 18c-6-1-11 0-16 2M59 26c-6-1-11 0-16 2M59 34c-6-1-11 0-16 2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    $app.innerHTML = `<div style="padding:10px 18px 0"><div class="row"><div class="sp"></div>${toggle(true)}</div></div>
      <main><div style="text-align:center;margin-top:6px">${logo}<div style="font-size:20px;font-weight:700;color:var(--navy)">${t('academy')}</div><div style="font-size:14px;font-weight:600;color:var(--navy)">${t('tracker')}</div></div>
      <div><div style="font-size:24px;font-weight:700">${t('welcomeBack')}</div><div class="muted">${t('loginSub2')}</div></div>
      <div class="card"><label style="margin-top:0">${t('sidOrPhone')}</label><input id="sid" placeholder="${esc(t('lgPh'))}" autocapitalize="characters" autocomplete="username"><div class="muted" style="font-size:13px;margin-top:6px">${t('lgHint')}</div>
      <label>${t('pw')}</label><div style="position:relative"><input id="pw" type="password" autocomplete="current-password" style="padding-right:64px"><button id="eye" type="button" style="position:absolute;right:8px;top:8px;height:32px;border:0;background:transparent;color:var(--blue);font:600 13px inherit;font-family:inherit;cursor:pointer">${t('showPw')}</button></div>
      <div style="text-align:right;margin-top:8px"><a href="javascript:void(0)" id="fg" style="color:var(--blue);font-size:13px;font-weight:600;text-decoration:none">${t('forgot')}</a></div>
      <div class="err" id="err"></div><div style="height:10px"></div><button class="btn" id="go">${t('login')}</button></div>
      <div style="text-align:center"><a href="#/signup" style="color:var(--blue);font-weight:600;text-decoration:none">${t('noAcc')}</a></div></main>`;
    document.getElementById('eye').onclick = () => { const p = document.getElementById('pw'); const show = p.type === 'password'; p.type = show ? 'text' : 'password'; };
    document.getElementById('fg').onclick = async () => {
      const v = document.getElementById('sid').value.trim().toLowerCase(); const err = document.getElementById('err');
      if (v.includes('@')) { const { error } = await sb.auth.resetPasswordForEmail(v, { redirectTo: location.origin + location.pathname }); err.style.color = error ? '' : 'var(--ok)'; err.textContent = error ? t('err') : t('resetSent'); }
      else { err.style.color = ''; err.textContent = t('forgotMsg'); }
    };
    document.getElementById('go').onclick = async () => {
      const sid = document.getElementById('sid').value.trim().toLowerCase().replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
      const pw = document.getElementById('pw').value, go = document.getElementById('go'); go.disabled = true;
      const ph = sid.replace(/[\s-]/g, ''); let tries = [authEmail(/^01\d{9}$/.test(ph) ? ph : sid)];
      if (/^01\d{9}$/.test(ph)) { const { data: ids } = await sb.rpc('login_ids', { ph }); if (ids && ids.length) tries = [...ids.map((x) => authEmail(x)), ...tries]; }
      let error = null;
      for (const email of tries) { error = (await sb.auth.signInWithPassword({ email, password: pw })).error; if (!error || error.code === 'user_banned') break; }
      go.disabled = false;
      if (error) { document.getElementById('err').textContent = t(error.code === 'user_banned' || /banned/i.test(error.message || '') ? 'suMsg' : 'badLogin'); return; }
      await boot();
      if (!me) { document.getElementById('err').textContent = 'Profile error: ' + (window.__bootErr || 'unknown'); return; }
      if (location.hash === '#/home') render(); else location.hash = '#/home';
    };
  }


  function resetScreen() {
    $app.innerHTML = `${top(t('resetT'), '')}<main><div class="card"><label style="margin-top:0">${t('newPw')}</label><input id="np" type="password" autocomplete="new-password"><div class="err" id="err"></div><div style="height:10px"></div><button class="btn" id="go">${t('savePw')}</button></div></main>`;
    document.getElementById('go').onclick = async () => {
      const np = document.getElementById('np').value; const err = document.getElementById('err');
      if (np.length < 6) { err.textContent = t('pwShort'); return; }
      const { error } = await sb.auth.updateUser({ password: np });
      if (error) { err.textContent = t('err'); return; }
      await boot(); location.hash = me ? '#/home' : '#/login';
    };
  }

  const posT = (n) => { n = +n; if (lang !== 'bn') return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); return num(n) + (['', 'ম', 'য়', 'য়', 'র্থ', 'ম', 'ষ্ঠ', 'ম', 'ম', 'ম', 'ম'][n] || 'তম'); };
  const resLine = (h, s, e) => { const f = s.feedback && s.feedback.v === 2 ? s.feedback : null; if (h.kind === 'exam') return s.marks == null ? '' : `${t('msExam').replace('#', num(e ? e.max : h.max_marks)).replace('@', `<b>${num(s.marks)}</b>`)}${e ? ` ${t('msPos').replace('#', num(e.total)).replace('@', `<b>${posT(e.pos)}</b>`)}` : ''}`; return f && f.n ? `${t('msHw').replace('#', num(f.n)).replace('@', `<b>${num(f.done)}</b>`)} · <b>${num(f.pct)}%</b>` : s.completion == null ? '' : `<b>${num(s.completion)}%</b>`; };
  // results the student has not opened yet
  async function newRes() {
    try { const { data: l, error } = await sb.from('submissions').select('id,homework_id,marks,completion,feedback,homeworks(id,title,kind,max_marks)').eq('student_id', me.id).eq('status', 'published').is('seen_at', null).order('checked_at', { ascending: false }).limit(4); if (error || !l || !l.length) return '';
      const { data: er } = await sb.from('exam_results').select('*').in('submission_id', l.map((x) => x.id)), E = Object.fromEntries((er || []).map((x) => [x.submission_id, x]));
      return l.filter((x) => x.homeworks).map((x) => `<a href="#/result/${x.homework_id}" class="card nres"><span class="rst">${t('chk')}</span><b>${esc(x.homeworks.title)}</b><div>${resLine(x.homeworks, x, E[x.id])}</div><i>${t('msOpen')} ›</i></a>`).join(''); } catch (e) { return ''; }
  }
  async function home() {
    $app.innerHTML = top(`${t('hello')}, ${me.full_name}`, me.student_code || '') + `<main>${t('loading')}</main>${tabs('home')}`;
    const start = new Date(); start.setHours(0, 0, 0, 0); const end = new Date(start.getTime() + 864e5);
    const [cl, hw, subs, nx, ex] = await Promise.all([
      sb.from('classes').select('*').gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString()).order('starts_at'),
      sb.from('homeworks').select('*').order('due_at').limit(20),
      sb.from('submissions').select('homework_id,status').eq('student_id', me.id),
      sb.from('classes').select('*').neq('status', 'cancelled').gte('starts_at', new Date().toISOString()).order('starts_at').limit(1),
      sb.from('classes').select('*').is('slot_id', null).neq('status', 'cancelled').gte('starts_at', new Date().toISOString()).lte('starts_at', new Date(Date.now() + 3 * 864e5).toISOString()).order('starts_at')]);
    const sm = Object.fromEntries((subs.data || []).map((s) => [s.homework_id, s]));
    const { data: myEn } = await sb.from('enrollments').select('batch_id,status').eq('student_id', me.id);
    const hasBatch = !!(myEn && myEn.some((e) => e.status === 'approved'));
    const rowsHtml = await homeRows(), nRes = me.role === 'student' ? await newRes() : '', fds = await openDues(me.id), fLate = fds.some(dLate);
    const pend = (hw.data || []).filter((h) => !sm[h.id] && new Date(h.due_at) > new Date()).slice(0, 3);
    $app.innerHTML = top(`${t('hello')}, ${me.full_name}`, me.role === 'teacher' ? (me.subject || '') : [me.student_code, me.class_level ? (me.class_level === 'admission' ? t('admissionOpt') : t('classWord') + ' ' + num(me.class_level)) : ''].filter(Boolean).join(' · '), null, avatar(me, 52, true)).replace(fLate ? esc(me.student_code || '') : '', (x) => (fLate ? idTag(me.student_code, true) : x)) + `<main>
      ${hasBatch ? '' : `<a href="#/findbatch" class="card" style="text-decoration:none;color:inherit;background:var(--soft);border-color:#D9D9DD"><b style="color:var(--blue)">${t('joinPrompt')} ›</b></a>`}${nRes}
      ${feeCard(fds)}
      ${(ex.data || []).length ? `<a href="#/batches" class="card" style="display:block;text-decoration:none;color:inherit;background:#FDF0DC;border-color:#F3D9A8;margin-bottom:10px"><b style="color:#7A3A06">${t('newExtra')} ›</b>${ex.data.slice(0, 2).map((c) => `<div class="muted">${esc(c.title)} · ${dayT(c.starts_at)} ${hm(c.starts_at)}</div>`).join('')}</a>` : ''}
      ${heroHtml(cl.data || [], (nx.data || [])[0])}
      <div class="quick"><a href="#/hw" class="card"><div class="qn">${num(pend.length)}</div><div class="muted">${t('pendHw')}</div></a><a href="#/progress" class="card"><div class="qn">📈</div><div class="muted">${t('pgT')}</div></a></div>
      <div class="card"><h3>${t('due')}</h3>${pend.length ? pend.map((h) => `<a href="#/submit/${h.id}" style="text-decoration:none;color:inherit;display:flex;justify-content:space-between;margin:8px 0"><div><b>${esc(h.title)}</b><div class="muted">${esc(h.subject || '')} · ${dueT(h.due_at)}</div></div><span class="pill p-warn">${t('pending')}</span></a>`).join('') : `<div class="muted">${t('noHw')}</div>`}</div>${rowsHtml}</main>${tabs('home')}`;
    autoScroll(['hmB', 'hmF']);
    const avin = document.getElementById('avin');
    if (avin) avin.onchange = async () => { if (!avin.files[0]) return; const ok = await uploadAvatar(me.id, avin.files[0]); if (ok) { await boot(); home(); } else alert(t('err')); };
  }

  async function classesScreen() {
    $app.innerHTML = top(t('classesT'), '') + `<main>${t('loading')}</main>${tabs('classes')}`;
    const { data } = await sb.from('classes').select('*').order('starts_at', { ascending: false }).limit(30);
    $app.innerHTML = top(t('classesT'), '') + `<main>${(data || []).map((c) => `<div class="card row"><div class="sp"><b>${esc(c.title)}</b><div class="muted">${fmt(c.starts_at)}</div></div>${c.status === 'cancelled' ? pill('p-bad', 'cancelledW') : c.record_url ? `<a class="pill p-ok" style="text-decoration:none" href="${esc(c.record_url)}" target="_blank" rel="noopener">${t('watch')}</a>` : c.meet_url && new Date(c.starts_at) > new Date(Date.now() - 36e5) ? `<a class="pill p-blue" style="text-decoration:none" href="${esc(c.meet_url)}" target="_blank" rel="noopener">${t('join')}</a>` : ''}</div>`).join('')}</main>${tabs('classes')}`;
  }

  let hwTab = 'do';
  async function hwList() {
    $app.innerHTML = top(t('hw'), '') + `<main>${t('loading')}</main>${tabs('hw')}`;
    const [hw, subs] = await Promise.all([sb.from('homeworks').select('*').order('due_at', { ascending: false }).limit(80), sb.from('submissions').select('*').eq('student_id', me.id)]);
    const sm = Object.fromEntries((subs.data || []).map((s) => [s.homework_id, s])), done = (hw.data || []).filter((h) => sm[h.id] && sm[h.id].status === 'published'), rest = (hw.data || []).filter((h) => !(sm[h.id] && sm[h.id].status === 'published'));
    const paint = () => { const l = hwTab === 'do' ? rest : done; $app.innerHTML = top(t('hw'), '') + `<main><div class="hqseg"><button class="${hwTab === 'do' ? 'on' : ''}" onclick="__hwt('do')">${t('hlDo')}</button><button class="${hwTab === 'ok' ? 'on' : ''}" onclick="__hwt('ok')">${t('hlOk')}${done.length ? ' (' + num(done.length) + ')' : ''}</button></div>${l.map((h) => { const s = sm[h.id]; if (hwTab === 'ok') { const f = s.feedback && s.feedback.v === 2 ? s.feedback : null, p = f ? f.pct : s.completion; return `<a href="#/result/${h.id}" class="card row" style="text-decoration:none;color:inherit"><div class="sp"><b>${esc(h.title)}</b><div class="muted">${esc(h.subject || '')} · ${fmt(s.checked_at || h.due_at)}</div>${f && f.wrong.length ? `<div style="color:#C62828;font-weight:600">${t('rvWrongN')}: ${f.wrong.map(esc).join(', ')}</div>` : ''}</div><div style="text-align:center"><span class="rst">${t('chk')}</span><div style="font-size:20px;font-weight:700">${h.kind === 'exam' && s.marks != null ? num(s.marks) + '/' + num(h.max_marks) : p == null ? '' : num(p) + '%'}</div></div></a>`; }
      return `<a href="#/submit/${h.id}" class="card row" style="text-decoration:none;color:inherit"><div class="sp"><b>${esc(h.title)}</b><div class="muted">${esc(h.subject || '')} · ${dueT(h.due_at)}</div></div>${h.res_at && s ? `<span class="pill p-warn">${t('exWait')}</span>` : statusPill(s, h.due_at)}</a>`; }).join('') || `<div class="muted">${t(hwTab === 'do' ? 'noHw' : 'hlNone')}</div>`}</main>${tabs('hw')}`; };
    window.__hwt = (k) => { hwTab = k; paint(); }; paint();
  }

  // Resize to max 1600px JPEG ~0.72
  function shrink(file, maxPx) {
    return new Promise((res, rej) => {
      const img = new Image(); const u = URL.createObjectURL(file);
      img.onload = () => { const m = maxPx || 1600, r = Math.min(1, m / Math.max(img.width, img.height)); const c = document.createElement('canvas');
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u); c.toBlob((b) => (b ? res(b) : rej(new Error('blob'))), 'image/jpeg', 0.72); };
      img.onerror = rej; img.src = u;
    });
  }

  async function submitScreen(id, rd) {
    drafts = [];
    const { data: h } = await sb.from('homeworks').select('*').eq('id', id).single();
    const { data: ex } = await sb.from('submissions').select('*').eq('homework_id', id).eq('student_id', me.id).maybeSingle();
    if (!h) { location.hash = '#/hw'; return; }
    let closed = new Date(h.due_at) < new Date();
    if (rd) { const f = ex && ex.status === 'published' && ex.feedback && ex.feedback.v === 2 ? ex.feedback : null, qs = f ? redoQs(f) : []; if (!qs.length || h.kind === 'exam') { location.hash = '#/result/' + id; return; } closed = false; h.only = qs; h.questions = (h.questions || []).filter((q) => qs.includes(q.n)); rd = { qs, sub: ex.id }; }
    // already checked: show the result, do not take pictures that cannot be saved
    if (!rd && ex && ex.status === 'published') { $app.innerHTML = top(t('submit'), h.title, 'hw') + `<main><div class="card"><b>✓ ${t('suDone')}</b><div class="muted" style="margin-top:4px">${t('suDoneH')}</div></div><a class="btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="#/result/${h.id}">${t('msOpen')}</a></main>`; return; }
    const paint = () => {
      $app.innerHTML = top(t(rd ? 'rdT' : 'submit'), h.title, 'hw') + `<main>
        <div class="card"><b>${esc(h.title)}</b><div class="muted">${esc(h.subject || '')} · ${t('due')}: ${dueT(h.due_at)}${h.max_marks && (h.kind === 'exam' || (h.questions || []).length) ? ` · ${t('hsMax')}: ${num(h.max_marks)}` : ''}</div></div>${qCard(h, 1)}
        ${rd ? `<div class="card"><b>${t('rdT')}</b><div class="muted">${t('rdH')}</div></div>` : ex ? `<div class="card">${h.res_at ? `<b>${t('exWait')}</b><div class="muted">${t('exWaitH')}</div>` : statusPill(ex, h.due_at)}</div>` : ''}
        <div class="card"><div class="muted" style="margin-bottom:10px">${(h.questions || []).length ? `<b style="color:var(--ink)">${t('hqWriteNo')}</b><br>` : ''}${t('tip')}</div><h3>${t('pages')} (${num(drafts.length)})</h3>
          <div class="thumbs">${drafts.map((d, i) => `<div style="background-image:url(${d.url})"><button onclick="__rm(${i})" aria-label="${t('remove')}">×</button></div>`).join('')}</div>
          <div style="height:10px"></div><input id="file" type="file" accept="image/*" capture="environment" style="display:none"><input id="fileg" type="file" accept="image/*,application/pdf,.pdf" multiple style="display:none">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button class="btn ghost" onclick="document.getElementById('file').click()" ${closed ? 'disabled' : ''}>${t('hqCam')}</button><button class="btn ghost" onclick="document.getElementById('fileg').click()" ${closed ? 'disabled' : ''}>${t('hqGal')}</button></div><div class="muted" style="margin-top:8px">${t('suMany')}</div></div>
        <div class="err" id="err"></div><button class="btn" id="send" ${closed ? 'disabled' : ''}>${t('send')}</button></main>`;
      qPics(h);
      const take = async (e) => {
        const fs = [...e.target.files]; e.target.value = ''; const er = document.getElementById('err'), sb2 = document.getElementById('send'); sb2.disabled = true; let bad = 0;
        const add = async (b) => { if (drafts.length >= 120) return; drafts.push({ blob: b, url: URL.createObjectURL(await shrink(b, 240)) }); };
        for (let i = 0; i < fs.length; i++) { er.textContent = `${t('suPrep')} ${num(i + 1)}/${num(fs.length)}`; try { if (fs[i].type === 'application/pdf' || /\.pdf$/i.test(fs[i].name)) await hqPdf(fs[i], (a, n) => { er.textContent = `PDF ${num(a)}/${num(n)}`; }, add, 120 - drafts.length); else await add(await shrink(fs[i], h.kind === 'exam' ? 1600 : 1400)); } catch (x) { bad++; } }
        const y = window.scrollY; paint(); window.scrollTo(0, y); if (bad) document.getElementById('err').textContent = t('hqBad'); else if (drafts.length >= 120) document.getElementById('err').textContent = t('suMax'); };
      document.getElementById('file').onchange = take; document.getElementById('fileg').onchange = take;
      document.getElementById('send').onclick = async () => {
        const err = document.getElementById('err'); if (!drafts.length) { err.textContent = t('needPhoto'); return; } err.textContent = '';
        const btn = document.getElementById('send'); btn.disabled = true; document.querySelectorAll('.thumbs button').forEach((b) => { b.style.display = 'none'; });
        // four at a time, each tried three times; pages already sent are not sent again
        const all = drafts.slice(), stamp = Date.now(); let done = all.filter((d) => d.path).length, next = 0, fail = null; const show = () => { btn.textContent = `${t('sending')} ${num(done)}/${num(all.length)}`; }; show();
        const work = async () => { while (next < all.length && !fail) { const i = next++, d = all[i]; if (d.path) continue; const p = `${me.id}/${id}/${stamp}_${String(i).padStart(3, '0')}.jpg`; let e = null; for (let k = 0; k < 3; k++) { try { e = (await sb.storage.from('scripts').upload(p, d.blob, { contentType: 'image/jpeg', upsert: false })).error; } catch (x) { e = x; } if (!e || /exist/i.test(e.message || '')) { e = null; break; } await new Promise((ok) => setTimeout(ok, 900 * (k + 1))); } if (e) { fail = e; return; } d.path = p; done++; show(); } };
        try {
          await Promise.all([work(), work(), work(), work()]); if (fail) throw fail;
          const { error } = rd ? await sb.from('redos').insert({ submission_id: rd.sub, homework_id: id, student_id: me.id, qs: rd.qs, pages: all.map((d) => d.path) }) : await sb.from('submissions').upsert({ homework_id: id, student_id: me.id, pages: all.map((d) => d.path), status: 'submitted' }, { onConflict: 'homework_id,student_id' });
          if (error) throw error;
          location.hash = rd ? '#/result/' + id : '#/hw';
        } catch (e) { console.warn(e); const all2 = done === all.length, m = String((e && e.message) || ''); err.textContent = !rd && new Date(h.due_at) < new Date() ? t('suLate') : all2 && !/fetch|network|load failed/i.test(m) ? `${t('suSave')} (${m})` : done ? t('suPart').replace('#', num(done)) : t('err'); btn.disabled = false; btn.textContent = t('send'); document.querySelectorAll('.thumbs button').forEach((b) => { b.style.display = ''; }); }
      };
    };
    window.__rm = (i) => { drafts.splice(i, 1); paint(); };
    paint();
  }

  async function result(id) {
    const [{ data: h }, { data: s }] = await Promise.all([sb.from('homeworks').select('*').eq('id', id).single(), sb.from('submissions').select('*').eq('homework_id', id).eq('student_id', me.id).maybeSingle()]);
    if (!h || !s || s.status !== 'published') { $app.innerHTML = top(t('hw'), '', 'hw') + `<main><div class="card">${t('noResult')}</div></main>${tabs('hw')}`; return; }
    if (!s.seen_at) sb.rpc('res_seen', { hw: id }).then(() => {}, () => {});
    if (s.feedback && s.feedback.v === 2) return resultV2(h, s);
    const fb = Array.isArray(s.feedback) ? s.feedback : [];
    $app.innerHTML = top(h.title, '', 'hw') + `<main>
      ${s.marks == null && s.completion != null ? `<div class="card" style="text-align:center"><div class="muted">${t('hsDone')}</div><div style="font-size:44px;font-weight:700;color:var(--navy)">${num(String(s.completion))}%</div><div style="height:12px;border-radius:99px;background:#E3E8F3;margin-top:10px;overflow:hidden"><div style="height:100%;width:${s.completion}%;background:${s.completion >= 80 ? '#0F7B55' : s.completion >= 50 ? '#E8A100' : '#E5484D'}"></div></div></div>` : `<div class="card" style="text-align:center"><div class="muted">${t('marks')}</div><div style="font-size:44px;font-weight:700;color:var(--navy)">${num(s.marks)} <span style="font-size:20px;color:var(--muted)">/ ${num(h.max_marks)}</span></div></div>`}
      ${fb.length ? `<div class="card"><h3>${t('whyCut')}</h3>${fb.map((r) => `<div class="row" style="margin:8px 0"><div class="sp"><b>${esc(r.part)}</b> <span class="muted">${esc(r.reason || '')}</span></div><b>${num(r.got)}/${num(r.max)}</b></div>`).join('')}</div>` : ''}
      <div class="muted">${s.ai_checked ? '✦ ' + t('aiNote') + '<br>' : ''}${t('imgDel')}</div></main>${tabs('hw')}`;
  }


  let signRole = 'student';
  function signup() {
    const chip = (r, k) => `<button onclick="__srole('${r}')" style="flex:1;border:0;border-radius:12px;padding:10px 0;font:700 14px inherit;font-family:inherit;cursor:pointer;${signRole === r ? 'background:var(--blue);color:#fff' : 'background:transparent;color:var(--muted)'}">${t(k)}</button>`;
    const keep = (id) => { const e = document.getElementById(id); return e ? esc(e.value) : ''; };
    const v = { nm: keep('nm'), ph: keep('ph'), em: keep('em'), sj: keep('sj'), sc: keep('sc'), sk: keep('sk'), gp: keep('gp') };
    const clsOpts = ['5','6','7','8','9','10','11','12','admission'].map((c) => `<option value="${c}">${c === 'admission' ? t('admissionOpt') : t('classWord') + ' ' + num(c)}</option>`).join('');
    $app.innerHTML = `${top(t('createAcc'), t('signupSub'))}<main><div class="card">
      <div style="display:flex;gap:4px;background:var(--soft);border-radius:14px;padding:4px;margin-bottom:6px">${chip('student', 'roleStudent')}${chip('teacher', 'roleTeacher')}</div>
      <label>${t('fullName')}</label><input id="nm" autocomplete="name" value="${v.nm}">
      <label>${t('phone')}</label><input id="ph" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}" autocomplete="tel" value="${v.ph}">
      ${signRole === 'student' ? `<label>${t('classLbl')}</label><select id="cl"><option value="">${t('classPick')}</option>${clsOpts}</select>
      <label>${t('schoolLbl')}</label><input id="sk" value="${v.sk}">
      <label>${t('guardianPh')}</label><input id="gp" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}" value="${v.gp}">` : ''}
      ${signRole === 'teacher' ? `<label>${t('subjectLbl')}</label><input id="sj" placeholder="${esc(t('subjectPh'))}" value="${v.sj}"><div class="muted" style="font-size:12px;margin-top:4px">${t('teacherNote')}</div>` : ''}
      ${signRole === 'parent' ? `<label>${t('childId')}</label><input id="sc" placeholder="AB-2026-015" autocapitalize="characters" value="${v.sc}"><div class="muted" style="font-size:12px;margin-top:4px">${t('childIdHint')}</div>` : ''}
      ${signRole === 'student' ? `<div class="muted" style="font-size:13px;margin-top:8px">${t('lgShare')}</div><input id="em" type="hidden" value="">` : `<label>${t('emailLbl')}</label><input id="em" type="email" autocomplete="email" value="${v.em}"><div class="muted" style="font-size:12px;margin-top:4px">${t('emailHint')}</div>`}
      <label>${t('photoOpt')}</label><input id="pic" type="file" accept="image/*">
      <label>${t('pw')}</label><input id="pw" type="password" autocomplete="new-password"><div class="err" id="err"></div><div style="height:12px"></div>
      <button class="btn" id="go">${t('signup')}</button></div>
      <div style="text-align:center"><a href="#/login" style="color:var(--blue);font-weight:600;text-decoration:none">${t('hasAcc')}</a></div></main>`;
    window.__srole = (r) => { signRole = r; signup(); };
    document.getElementById('go').onclick = async () => {
      const err = document.getElementById('err');
      const nm = document.getElementById('nm').value.trim();
      const ph = document.getElementById('ph').value.replace(/\D/g, '');
      const pw = document.getElementById('pw').value;
      const em = document.getElementById('em').value.trim().toLowerCase();
      const sj = signRole === 'teacher' ? document.getElementById('sj').value.trim() : '';
      const sc = signRole === 'parent' ? document.getElementById('sc').value.trim().toUpperCase() : '';
      const cl = signRole === 'student' ? document.getElementById('cl').value : '';
      const sk = signRole === 'student' ? document.getElementById('sk').value.trim() : '';
      const gp = signRole === 'student' ? document.getElementById('gp').value.replace(/\D/g, '') : '';
      const pic = document.getElementById('pic').files[0];
      if (!nm) { err.textContent = t('nameNeed'); return; }
      if (!/^01\d{9}$/.test(ph)) { err.textContent = t('phoneBad'); return; }
      if (signRole === 'teacher' && !sj) { err.textContent = t('subjectNeed'); return; }
      if (signRole === 'student' && !cl) { err.textContent = t('classNeed'); return; }
      if (signRole === 'student' && !/^01\d{9}$/.test(gp)) { err.textContent = t('guardianBad'); return; }
      if (pw.length < 6) { err.textContent = t('pwShort'); return; }
      const btn = document.getElementById('go'); btn.disabled = true;
      if (signRole === 'student') { const { data: ids } = await sb.rpc('login_ids', { ph }); if (ids && ids.length) { btn.disabled = false; err.textContent = t('lgDup'); return; } }
      if (signRole === 'parent') {
        if (!sc) { err.textContent = t('childIdNeed'); btn.disabled = false; return; }
        const { data: ok } = await sb.rpc('student_exists', { code: sc });
        if (!ok) { err.textContent = t('childIdBad'); btn.disabled = false; return; }
      }
      const { data, error } = await sb.auth.signUp({ email: em || `${ph}@${cfg.EMAIL_DOMAIN}`, password: pw, options: { data: { full_name: nm, phone: ph, lang, role: signRole, subject: sj, class_level: cl, school: sk, guardian_phone: gp } } });
      if (error) { btn.disabled = false; err.textContent = /registered|exists/i.test(error.message) ? t('exists') : error.message; return; }
      if (!data.session) { btn.disabled = false; err.textContent = t('err'); return; }
      if (signRole === 'parent') { const { data: linked } = await sb.rpc('link_parent', { code: sc }); if (!linked) { btn.disabled = false; err.textContent = t('childIdBad'); return; } }
      if (pic) { try { await uploadAvatar(data.session.user.id, pic); } catch (e) {} }
      btn.disabled = false;
      await boot();
      if (!me) { err.textContent = 'Profile error: ' + (window.__bootErr || 'unknown'); return; }
      location.hash = me.role === 'student' ? '#/findbatch' : '#/home';
    };
  }

  // ================= Office (admin / assistant): batches, routine, classes =================
  const DAYS = { bn: ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
  const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];
  const dayName = (d) => DAYS[lang][d];
  const fmtT = (st) => (st ? new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date('1970-01-01T' + String(st).slice(0, 5) + ':00')) : '');
  const toMin = (st) => { const p = String(st).split(':'); return (+p[0]) * 60 + (+p[1]); };
  const clsName = (c) => (c === 'ssc' ? t('sscOpt') : c === 'admission' ? t('admissionOpt') : t('classWord') + ' ' + num(c));
  const pill = (cls, k) => `<span class="pill ${cls}">${t(k)}</span>`;
  const ADM_KEYS = ['5', '6', '7', '8', '9', '10', '11', '12', 'admission', 'ssc'];
  let bvCls = null, bvSub = null, bvQ = '', bvOne = null, bvRt = false, dayOff = 0;
  let batchEdit = null, routineBatch = '', slotEdit = null, gridCls = '', gridTeacher = '';

  async function regen(slotId) {
    if (slotId) await sb.from('classes').delete().eq('slot_id', slotId).gt('starts_at', new Date().toISOString());
    await sb.rpc('generate_classes', { weeks: 4 });
  }

  function slotClash(slots, s, selfId) {
    if (!s.teacher_id) return [];
    const a0 = toMin(s.start_time), a1 = a0 + (+s.duration_min || 60);
    return slots.filter((o) => o.id !== selfId && o.teacher_id === s.teacher_id && +o.day === +s.day
      && (() => { const b0 = toMin(o.start_time), b1 = b0 + (+o.duration_min || 60); return a0 < b1 && b0 < a1; })());
  }

  // ---- Pending approvals block (admin only) ----
  function pendApprovals(c) {
    const { batches, slots, byId, bm } = c;
    const bName = (id) => { const b = bm[id]; return b ? (b.subject || b.name) : ''; };
    const slotTxt = (s) => `${dayName(s.day)} ${fmtT(s.start_time)} · ${num(s.duration_min)} ${t('minShort')}${s.topic ? ' · ' + esc(s.topic) : ''} · ${esc(byId[s.teacher_id] ? byId[s.teacher_id].full_name : '—')}`;
    const ob = (cls, act, id, label) => `<button class="pill ${cls}" style="border:0;cursor:pointer;font-family:inherit;margin:2px 0 2px 6px" onclick="__o('${act}','${id}')">${t(label)}</button>`;
    const card = (title, sub, actions) => `<div class="card" style="display:flex;gap:10px;align-items:center"><div class="sp" style="min-width:0"><b>${title}</b><div class="muted">${sub}</div></div><div style="flex:none;display:flex;flex-wrap:wrap;justify-content:flex-end;max-width:46%">${actions}</div></div>`;
    const bp = batches.filter((b) => b.status === 'pending');
    const bc = batches.filter((b) => b.status === 'active' && b.pending);
    const sp = slots.filter((s) => !s.approved && !(bm[s.batch_id] && bm[s.batch_id].status === 'pending'));
    const sc = slots.filter((s) => s.approved && s.pending);
    const none = !(bp.length || bc.length || sp.length || sc.length);
    let h = `<h3 style="margin:14px 0 8px">${t('batchReq')}</h3>`;
    if (none) return h + `<div class="muted">${t('nothingPending')}</div>`;
    h += bp.map((b) => card(esc(b.subject || b.name), `${esc(b.name)} · ${b.class_level ? clsName(b.class_level) : ''}${b.fee ? ' · ৳' + num(b.fee) : ''}${slotLines(slots, b).map((l) => '<br>🕒 ' + esc(l)).join('')}`, ob('p-ok', 'bAp', b.id, 'approve') + ob('p-bad', 'bRt', b.id, 'sendBack'))).join('');
    h += bc.map((b) => card(esc(b.subject || b.name) + ' ' + pill('p-warn', 'changeReq'), esc(Object.entries(b.pending).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.length : v}`).join(' · ')), ob('p-ok', 'bCa', b.id, 'approve') + ob('p-bad', 'bCr', b.id, 'reject'))).join('');
    h += `<h3 style="margin:14px 0 8px">${t('routineReq')}</h3>`;
    h += sp.map((s) => card(esc(bName(s.batch_id)), slotTxt(s), ob('p-ok', 'sAp', s.id, 'approve') + ob('p-bad', 'sRj', s.id, 'reject'))).join('');
    h += sc.map((s) => { const p = s.pending; const txt = p._delete ? t('delSlot') : slotTxt({ ...s, ...p });
      return card(esc(bName(s.batch_id)) + ' ' + pill('p-warn', 'changeReq'), txt, ob('p-ok', 'sCa', s.id, 'approve') + ob('p-bad', 'sCr', s.id, 'reject')); }).join('');
    if (!sp.length && !sc.length) h += `<div class="muted">${t('nothingPending')}</div>`;
    return h;
  }

  // ---- Teacher assignment helpers ----
  async function setClassTeacher(cid, tid, confirmed) {
    const v = { teacher_id: tid || null, sub_confirmed: confirmed };
    const r = await sb.from('class_staff').update(v).eq('class_id', cid).select('class_id');
    if (r.error) return r.error;
    if (!r.data || !r.data.length) return (await sb.from('class_staff').insert({ class_id: cid, ...v })).error;
    return null;
  }
  // Routine teacher changed: future classes follow, except days where someone else was set by hand
  async function followSlotTeacher(slotId, oldT, newT) {
    const { data: cl, error } = await sb.from('classes').select('id').eq('slot_id', slotId).gt('starts_at', new Date().toISOString());
    if (error) return error;
    const ids = (cl || []).map((x) => x.id); if (!ids.length) return null;
    const { data: cs, error: e2 } = await sb.from('class_staff').select('*').in('class_id', ids);
    if (e2) return e2;
    const m = Object.fromEntries((cs || []).map((x) => [x.class_id, x]));
    for (const id of ids) { const x = m[id] || {};
      if (!x.need_sub && (!x.teacher_id || x.teacher_id === oldT)) { const e = await setClassTeacher(id, newT, true); if (e) return e; } }
    return null;
  }
  const clEnd = (o) => new Date(o.ends_at || new Date(o.starts_at).getTime() + 36e5);
  async function teacherBusy(cl, tid) {
    const st = new Date(cl.starts_at);
    const { data } = await sb.from('classes').select('*').gte('starts_at', new Date(st.getTime() - 6 * 36e5).toISOString()).lt('starts_at', clEnd(cl).toISOString());
    const ov = (data || []).filter((o) => o.id !== cl.id && o.status !== 'cancelled' && clEnd(o) > st && new Date(o.starts_at) < clEnd(cl));
    if (!ov.length) return null;
    const { data: cs } = await sb.from('class_staff').select('*').in('class_id', ov.map((o) => o.id));
    const hit = (cs || []).find((x) => x.teacher_id === tid);
    return hit ? ov.find((o) => o.id === hit.class_id) : null;
  }
  const slotLines = (slots, b) => { const g = {}; slots.filter((x) => x.batch_id === b.id && (x.approved || b.status !== 'active')).forEach((x) => { const k = String(x.start_time).slice(0, 5); (g[k] = g[k] || []).push(+x.day); });
    const ks = Object.keys(g).sort(); return ks.length ? ks.map((k) => `${g[k].sort((p, q) => DAY_ORDER.indexOf(p) - DAY_ORDER.indexOf(q)).map(dayName).join(', ')} · ${fmtT(k)}`) : [t('noSlots')]; };

  function teacherOpts(people, byId, b, v) {
    const ids = (b && b.staff_ids) || [];
    const teachers = people.filter((p) => p.role === 'teacher' && p.approved);
    const own = teachers.filter((p) => ids.includes(p.id)), rest = teachers.filter((p) => !ids.includes(p.id));
    const o1 = (p) => `<option value="${p.id}" ${v === p.id ? 'selected' : ''}>${esc(p.full_name)}${p.subject ? ' (' + esc(p.subject) + ')' : ''}</option>`;
    return `<option value="">— ${t('btNone')} —</option>` + (v && !teachers.some((p) => p.id === v) && byId[v] ? o1(byId[v]) : '')
      + (own.length ? `<optgroup label="${esc(t('btOwn'))}">${own.map(o1).join('')}</optgroup>` : '')
      + (rest.length ? `<optgroup label="${esc(t('btOther'))}">${rest.map(o1).join('')}</optgroup>` : '');
  }
  // One day's teacher. Returns false if the user backed out of a clash.
  async function pickClassTeacher(cl, staff, v) {
    const hit = v ? await teacherBusy(cl, v) : null;
    if (hit && !confirm(t('clashConfirm') + '\n' + hit.title)) return false;
    const e = await setClassTeacher(cl.id, v, !(staff && staff.need_sub)); if (e) alert(e.message);
    return true;
  }

  // ---- One batch (admin / assistant) ----
  async function batchAdm(c, b) {
    const { head, bar, isAdmin, people, byId, enrolls, slots } = c;
    const ids = b.staff_ids || [];
    const teachers = people.filter((p) => p.role === 'teacher' && p.approved);
    const mineT = teachers.filter((p) => ids.includes(p.id));
    const asst = people.filter((p) => p.role === 'assistant' && ids.includes(p.id));
    const opts = (v) => teacherOpts(people, byId, b, v);
    const { data: cls, error: ce } = await sb.from('classes').select('*').eq('batch_id', b.id).gte('starts_at', new Date(Date.now() - 36e5).toISOString()).lte('starts_at', new Date(Date.now() + 28 * 864e5).toISOString()).order('starts_at');
    const cids = (cls || []).map((x) => x.id);
    const { data: cs } = cids.length ? await sb.from('class_staff').select('*').in('class_id', cids) : { data: [] };
    const sm = Object.fromEntries((cs || []).map((x) => [x.class_id, x]));
    const mySlots = slots.filter((x) => x.batch_id === b.id).sort((p, q) => DAY_ORDER.indexOf(+p.day) - DAY_ORDER.indexOf(+q.day) || toMin(p.start_time) - toMin(q.start_time));
    const n = enrolls.filter((e) => e.batch_id === b.id && e.status === 'approved').length;
    const taught = await taughtHtml(b.id, 15);
    const names = (l) => (l.length ? l.map((p) => esc(p.full_name)).join(', ') : '—');
    const dShort = (d) => new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Dhaka' }).format(new Date(d));
    const effT = (x) => (x.pending && !x.pending._delete && 'teacher_id' in x.pending ? x.pending.teacher_id : x.teacher_id) || '';
    const allT = mySlots.every((x) => effT(x) === effT(mySlots[0])) ? (mySlots[0] ? effT(mySlots[0]) : '') : null;
    const slotRow = (x) => { const pv = x.pending && !x.pending._delete && 'teacher_id' in x.pending; const v = pv ? x.pending.teacher_id : x.teacher_id;
      return `<div class="btr"><div class="btd"><b>${dayName(x.day)}</b><div class="muted">${fmtT(x.start_time)}</div></div><select class="${v ? '' : 'btx'}" onchange="__bt('slot','${x.id}',this)">${opts(v)}</select></div>${!x.approved || x.pending ? `<div class="muted" style="font-size:12px">${t(x.approved ? 'changeReq' : 'stPending')}</div>` : ''}`; };
    const clRow2 = (cl) => { const x = sm[cl.id] || {}; const can = cl.status === 'cancelled';
      return `<div class="btr" style="${can ? 'opacity:.55' : ''}"><div class="btd" style="width:128px"><b style="font-size:14px">${dShort(cl.starts_at)}</b>${!cl.slot_id ? `<div>${pill('p-warn', 'extraCls')}</div>` : ''}${x.need_sub ? `<div>${pill('p-warn', 'needSub')}</div>` : ''}${x.teacher_id && x.sub_confirmed === false ? `<div>${pill('p-warn', 'subUnconfirmed')}</div>` : ''}</div>${can ? pill('p-bad', 'cancelledW') : `<select class="${x.teacher_id ? '' : 'btx'}" onchange="__bt('cls','${cl.id}',this)">${opts(x.teacher_id)}</select>`}</div>`; };
    $app.innerHTML = head() + `<main>${bar}<div class="bvcr"><a onclick="__bv('one','')">‹ ${t('back')}</a></div>
      <div class="card"><div class="row"><div class="sp"><b style="font-size:18px">${esc(b.subject || b.name)} · ${b.class_level ? clsName(b.class_level) : t('commonCourse')}</b>${slotLines(slots, b).map((l) => `<div>🕒 ${esc(l)}</div>`).join('')}
        <div class="muted">${t('seats')}: ${num(n)}${b.capacity ? ' / ' + num(b.capacity) : ''}${b.fee ? ' · ৳' + num(b.fee) : ''}</div>
        <div class="muted" style="margin-top:6px">${t('btTeachers')}: <b style="color:var(--ink)">${names(mineT)}</b></div><div class="muted">${t('btAssts')}: <b style="color:var(--ink)">${names(asst)}</b></div></div>
        <button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit" onclick="__o('bEdit','${b.id}')">${t('fEdit')}</button></div>${n ? `<button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;margin-top:10px" onclick="__o('bStu','${b.id}')">${t('stSee')} ›</button>` : ''}</div>
      ${teachers.length ? '' : `<div class="card" style="border-color:#F3B4B4;background:#FFF5F5">${t('btNoTeacher')}</div>`}
      <div class="card"><b>${t('btRoutine')}</b><div class="muted" style="font-size:13px">${t('btRoutineH')}</div>${mySlots.length > 1 ? `<div class="btr"><div class="btd"><b>${t('btAll')}</b></div><select onchange="__bt('all','',this)">${allT === null ? `<option value="" selected>${t('btMixed')}</option>` + opts('').replace(/<option value="">.*?<\/option>/, '') : opts(allT)}</select></div>` : ''}${mySlots.map(slotRow).join('') || `<div class="muted">${t('noSlots')}</div>`}
        <button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;margin-top:10px" onclick="__o('rtB','${b.id}')">${t('bgEditSched')}</button></div>
      <div class="card"><b>${t('btDates')}</b><div class="muted" style="font-size:13px">${t('btDatesH')}</div>${ce ? esc(ce.message) : (cls || []).map(clRow2).join('') || `<div class="muted" style="margin-top:8px">${t('btNoDates')}</div>`}</div>${taught}${isAdmin ? `<button class="pill p-bad" style="border:0;cursor:pointer;font-family:inherit;padding:12px 18px;margin:4px 0 16px" onclick="__o('bDel','${b.id}')">${t('bdDel')}</button>` : ''}</main>${tabs('admin')}`;
    window.__bt = async (kind, id, el) => {
      const v = el.value || null; const y = window.scrollY; let e = null; el.disabled = true;
      if (kind === 'cls') { await pickClassTeacher(cls.find((x) => x.id === id), sm[id], v); }
      else {
        const todo = kind === 'all' ? mySlots.filter((x) => effT(x) !== (v || '')) : mySlots.filter((x) => x.id === id);
        const cl = v ? todo.flatMap((x) => slotClash(slots, { ...x, teacher_id: v }, x.id)) : [];
        const go = !cl.length || confirm(t('clashConfirm') + '\n' + cl.map((o) => dayName(o.day) + ' ' + fmtT(o.start_time)).join(', '));
        if (go) for (const x of todo) { const oldT = x.teacher_id, wasOk = x.approved;
          if (isAdmin || !wasOk) { const p = x.pending ? { ...x.pending } : null; if (p) delete p.teacher_id;
            e = (await sb.from('batch_slots').update({ teacher_id: v, pending: p && Object.keys(p).length ? p : null }).eq('id', x.id)).error;
            if (!e && wasOk) e = await followSlotTeacher(x.id, oldT, v); }
          else e = (await sb.from('batch_slots').update({ pending: { ...(x.pending || {}), teacher_id: v } }).eq('id', x.id)).error;
          if (e) break; }
      }
      if (e) alert(e.message);
      await adminScreen(); window.scrollTo(0, y);
    };
  }

  // ---- Batches tab ----
  function batchesTab(c) {
    const { head, bar, isAdmin, people, byId, batches, enrolls, csub, slots } = c;
    window.__bv = (k, v) => { bvRt = false; slotEdit = null; if (k === 'one') bvOne = v || null; else { bvOne = null; if (k === 'c') { bvCls = v || null; bvSub = null; } else bvSub = decodeURIComponent(v); bvQ = ''; } adminScreen(); };
    const one = bvOne && !batchEdit ? batches.find((b) => b.id === bvOne) : null;
    if (one) return bvRt ? routineTab(c) : batchAdm(c, one);
    const staffAll = people.filter((p) => (p.role === 'teacher' || p.role === 'assistant') && p.approved);
    const cur = batchEdit && batchEdit !== 'new' ? batches.find((b) => b.id === batchEdit) : null;
    const cnt = (id) => enrolls.filter((e) => e.batch_id === id && e.status === 'approved').length;
    const stPill = (b) => (b.status === 'active' ? pill('p-ok', 'stActive') : b.status === 'returned' ? pill('p-bad', 'stReturned') : pill('p-warn', 'stPending')) + (b.status === 'active' && b.pending ? ' ' + pill('p-warn', 'changeReq') : '');
    const bSub = (b) => b.subject || b.name;
    const bCls = (b) => b.class_level || 'common';
    const firstMin = (b) => { const m = slots.filter((x) => x.batch_id === b.id && x.approved).map((x) => toMin(x.start_time)); return m.length ? Math.min(...m) : 9999; };
    const isPend = (b) => b.status === 'pending' || (b.status === 'active' && b.pending);
    const schedLines = (b) => slotLines(slots, b);
    const noT = (b) => slots.filter((x) => x.batch_id === b.id && x.approved && !x.teacher_id).length;
    const bCard = (b, inSub) => { const n = cnt(b.id); const over = b.capacity && n > b.capacity;
      return `<div class="card bvc" onclick="__bv('one','${b.id}')"><div class="row"><div class="sp">${schedLines(b).map((l) => `<div style="font-weight:800;font-size:16px">🕒 ${esc(l)}</div>`).join('')}
        ${inSub ? '' : `<div class="muted">${esc(bSub(b))}${b.class_level ? ' · ' + clsName(b.class_level) : ''}</div>`}
        <div class="muted" style="${over ? 'color:#B42318;font-weight:700' : ''}">${t('seats')}: ${num(n)}${b.capacity ? ' / ' + num(b.capacity) : ''}${over ? ' ⚠' : ''}${b.fee ? ' · ৳' + num(b.fee) : ''}${b.is_open ? '' : ' · ' + t('admClosed')}</div>
        <div style="margin-top:4px">${stPill(b)}${noT(b) ? ' ' + pill('p-bad', 'btMissing') : ''}</div>
        ${b.status === 'returned' && b.admin_note ? `<div class="muted" style="color:#B42318">${t('note')}: ${esc(b.admin_note)}</div>` : ''}</div>
        <button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit" onclick="event.stopPropagation();__o('bEdit','${b.id}')">${t('fEdit')}</button></div></div>`; };
    const bvCard = (ico, title, sub, red, act) => `<div class="card bvc" onclick="${act}"><div class="row"><div class="sp"><b>${title}</b><div class="muted">${sub}</div></div>${red ? `<span class="bvr">${num(red)}</span>` : ''}<span class="muted" style="font-size:20px">›</span></div></div>`;
    const crumb = () => { const parts = [`<a onclick="__bv('c','')">${t('tabBatches')}</a>`];
      if (bvCls) parts.push(bvCls === 'pend' ? `<a onclick="__bv('c','pend')">${t('bvPend')}</a>` : `<a onclick="__bv('c','${bvCls}')">${bvCls === 'common' ? t('commonCourse') : clsName(bvCls)}</a>`);
      if (bvSub) parts.push(`<b>${esc(bvSub)}</b>`);
      return `<div class="bvcr">${parts.join(' › ')}</div>`; };
    const bGet = (b) => ({ text: [bSub(b), b.name, lvlName(bCls(b)), ...schedLines(b)].join(' '), cls: b.class_level });
    const drawList = () => {
      if (bvQ.trim()) { const r = smartFind(batches, bvQ, bGet); return r.length ? r.map((x) => bCard(x)).join('') : `<div class="muted">${t('noBatch')}</div>`; }
      if (!bvCls) {
        const pc = batches.filter(isPend).length;
        const keys = [...ADM_KEYS, 'common'];
        return (pc ? `<div class="card bvc" style="border-color:#F3B4B4;background:#FFF5F5" onclick="__bv('c','pend')"><div class="row"><div class="sp"><b style="color:#B42318">${t('bvPend')}</b></div><span class="bvr">${num(pc)}</span><span class="muted" style="font-size:20px">›</span></div></div>` : '')
          + `<div class="bvg">` + keys.map((k) => { const l = batches.filter((b) => bCls(b) === k); const p = l.filter(isPend).length; const st = l.reduce((a, b) => a + cnt(b.id), 0);
            return `<div class="bvt" onclick="__bv('c','${k}')">${p ? `<span class="bvr">${num(p)}</span>` : ''}<div class="bvn">${k === 'common' ? t('commonCourse') : k === 'ssc' ? t('sscOpt') : k === 'admission' ? t('admissionOpt') : num(k)}</div><div class="muted">${num(l.length)} ${t('bvBatch')} · ${num(st)} ${t('bvStd')}</div></div>`; }).join('') + `</div>`;
      }
      if (bvCls === 'pend') { const r = batches.filter(isPend); return r.length ? r.map((x) => bCard(x)).join('') : `<div class="muted">${t('nothingPending')}</div>`; }
      const inCls = batches.filter((b) => bCls(b) === bvCls);
      if (!bvSub) { const m = {}; const cs = csub.filter((x) => x.class_level === bvCls);
        cs.forEach((x) => { m[x.subject] = m[x.subject] || []; });
        inCls.forEach((b) => { (m[bSub(b)] = m[bSub(b)] || []).push(b); });
        const idOf = Object.fromEntries(cs.map((x) => [x.subject, x.id]));
        const ks = Object.keys(m).sort((x, y) => (cs.findIndex((z) => z.subject === x) + 1 || 999) - (cs.findIndex((z) => z.subject === y) + 1 || 999));
        return (ks.length ? ks.map((k) => `<div class="card bvc" onclick="__bv('s','${encodeURIComponent(k)}')"><div class="row"><div class="sp"><b>${esc(k)}</b><div class="muted">${num(m[k].length)} ${t('bvBatch')} · ${num(m[k].reduce((a, b) => a + cnt(b.id), 0))} ${t('bvStd')}</div></div>${m[k].filter(isPend).length ? `<span class="bvr">${num(m[k].filter(isPend).length)}</span>` : ''}${idOf[k] ? `<button class="pill p-bad" style="border:0;cursor:pointer;font-family:inherit;margin-right:6px" onclick="event.stopPropagation();__bvDel('${idOf[k]}')">✕</button>` : ''}<span class="muted" style="font-size:20px">›</span></div></div>`).join('') : `<div class="muted">${t('bvNoSub')}</div>`)
          + `<div class="card" style="margin-top:10px"><label style="margin-top:0">＋ ${t('bvAddSub')}</label><div style="display:flex;gap:6px"><input id="bvnew" style="flex:1" placeholder="${esc(t('facSubject'))}"><button class="btn" style="flex:none;width:80px" onclick="__bvAdd()">${t('fSave')}</button></div></div>`; }
      const r = inCls.filter((b) => bSub(b) === bvSub).sort((x, y) => (isPend(y) - isPend(x)) || firstMin(x) - firstMin(y));
      return r.length ? r.map((x) => bCard(x, true)).join('') : `<div class="muted">${t('noBatch')}</div>`;
    };
    const list = '';
    const sel = cur ? cur.staff_ids || [] : [];
    const staffPick = (role) => staffAll.filter((p) => p.role === role).map((p) => `<label style="display:flex;align-items:center;gap:8px;margin:4px 0;font-weight:600"><input type="checkbox" class="bst" value="${p.id}" ${sel.includes(p.id) ? 'checked' : ''} style="width:18px;height:18px">${esc(p.full_name)}${role === 'teacher' && p.subject ? ` <span class="muted">(${esc(p.subject)})</span>` : ''}</label>`).join('');
    const pre = !cur && bvCls && bvCls !== 'pend' ? bvCls : '';
    const val = (k) => (cur ? esc(cur[k] == null ? '' : cur[k]) : (k === 'subject' && bvSub && !cur ? esc(bvSub) : ''));
    const subOpts = (cl) => [...new Set(csub.filter((x) => !cl || x.class_level === cl).map((x) => x.subject))].map((x) => `<option value="${esc(x)}">`).join('');
    window.__bcCh = (v) => { const d = document.getElementById('subjList2'); if (d) d.innerHTML = subOpts(v); };
    const gHtml = () => `<div class="bg card" style="padding:10px;margin:6px 0"><div class="dchips">${DAY_ORDER.map((d) => `<button type="button" class="dchip" data-d="${d}" onclick="this.classList.toggle('on')">${dayName(d)}</button>`).join('')}</div><div style="display:flex;gap:8px;margin-top:8px"><div style="flex:1"><div class="muted" style="font-size:12px">${t('timeLbl')}</div><input type="time" class="bgt" value="20:00"></div><div style="width:90px"><div class="muted" style="font-size:12px">${t('durLbl')}</div><input type="number" inputmode="numeric" class="bgd" value="60"></div></div></div>`;
    window.__bgAdd = () => { const g = document.getElementById('bgrp'); if (g) g.insertAdjacentHTML('beforeend', gHtml()); };
    const schedBlock = batchEdit ? (!cur ? `<label>${t('bgSched')}</label><div id="bgrp">${gHtml()}</div><button type="button" class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;margin-top:4px" onclick="__bgAdd()">＋ ${t('bgMore')}</button>`
      : `<label>${t('bgSched')}</label>${schedLines(cur).map((l) => `<div style="font-weight:700">🕒 ${esc(l)}</div>`).join('')}<button type="button" class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;margin-top:6px" onclick="__o('rtB','${cur.id}')">${t('bgEditSched')}</button>`) : '';
    const form = batchEdit ? `<div class="card"><h3 style="margin-top:0">${cur ? t('fEdit') : t('newBatch')}</h3>
      <label style="margin-top:0">${t('facSubject')}</label><input id="bs" list="subjList2" value="${val('subject')}"><datalist id="subjList2">${subOpts(cur ? cur.class_level || 'common' : pre)}</datalist>
      <label>${t('classLbl')}</label><select id="bc" onchange="__bcCh(this.value)"><option value="">—</option>${[...ADM_KEYS, 'common'].map((k) => `<option value="${k}" ${(cur ? (cur.class_level || 'common') === k : pre === k) ? 'selected' : ''}>${k === 'common' ? t('commonCourse') : clsName(k)}</option>`).join('')}</select>
      ${schedBlock}
      <label>${t('feeLbl')}</label><input id="bf" type="number" inputmode="numeric" value="${val('fee')}">
      <label>${t('startDate')}</label><input id="bd" type="date" value="${val('start_date')}">
      <label>${t('capLbl')}</label><input id="bcap" type="number" inputmode="numeric" value="${val('capacity')}">
      <label>${t('descLbl')}</label><input id="bdesc" value="${val('description')}">
      <label>${t('meetLbl')}</label><input id="bmeet" value="${val('meet_url')}">
      <label style="display:flex;align-items:center;gap:8px;font-weight:600"><input type="checkbox" id="bopen" ${!cur || cur.is_open ? 'checked' : ''} style="width:18px;height:18px">${t('admOpen')}</label>
      <label>${t('btTeachers')}</label><div class="muted" style="font-size:12px">${t('btPickH')}</div><div>${staffPick('teacher') || `<div class="muted">${t('btNoTeacher')}</div>`}</div>
      <label>${t('btAssts')}</label><div>${staffPick('assistant') || `<div class="muted">—</div>`}</div>
      ${!isAdmin ? `<div class="muted" style="font-size:12px;margin-top:8px">${t('needsApproval')}</div>` : ''}
      <div class="err" id="berr"></div><div style="height:10px"></div>
      <div style="display:flex;gap:8px"><button class="btn" id="bsave" style="flex:1">${t('fSave')}</button><button class="btn" id="bcancel" style="flex:none;width:100px;background:#E3E8F3;color:var(--ink)">${t('fCancel')}</button></div></div>` : '';
    $app.innerHTML = head() + `<main>${bar}${batchEdit ? '' : `<button class="btn" id="badd" style="margin-bottom:12px">＋ ${t('newBatch')}</button>${sBox('bvq', t('sbBat'), bvQ)}${bvQ.trim() ? '' : (bvCls ? crumb() : '')}<div id="bvl">${drawList()}</div>`}${form}</main>${tabs('admin')}`;
    if (!batchEdit) wireBox('bvq', (v) => { bvQ = v; const el = document.getElementById('bvl'); if (el) el.innerHTML = drawList(); }, (q) => smartFind(batches, q, bGet).length);
    window.__bvAdd = async () => { const v = (document.getElementById('bvnew').value || '').trim(); if (!v || !bvCls || bvCls === 'pend') return;
      const pos = csub.filter((x) => x.class_level === bvCls).length + 1;
      const { error } = await sb.from('class_subjects').insert({ class_level: bvCls, subject: v, position: pos }); if (error) { alert(error.message); return; } adminScreen(); };
    window.__bvDel = async (id) => { if (!confirm(t('bvDelConfirm'))) return; const { error } = await sb.from('class_subjects').delete().eq('id', id); if (error) { alert(error.message); return; } adminScreen(); };
    const badd = document.getElementById('badd'); if (badd) badd.onclick = () => { batchEdit = 'new'; adminScreen(); };
    const bcancel = document.getElementById('bcancel'); if (bcancel) bcancel.onclick = () => { batchEdit = null; adminScreen(); };
    const bsave = document.getElementById('bsave');
    if (bsave) bsave.onclick = async () => {
      const err = document.getElementById('berr'); err.textContent = '';
      const g = (id) => document.getElementById(id).value.trim();
      const lvl = g('bc') === 'common' ? null : g('bc') || null;
      if (!g('bs') || !g('bc')) { err.textContent = t('batchNeed'); return; }
      const same = cur && cur.name && cur.subject === g('bs') && (cur.class_level || null) === lvl;
      const sens = { name: same ? cur.name : g('bs') + ' · ' + (lvl ? clsName(lvl) : t('commonCourse')), subject: g('bs'), class_level: lvl, fee: g('bf') ? +g('bf') : null,
        start_date: g('bd') || null, capacity: g('bcap') ? +g('bcap') : null, staff_ids: [...document.querySelectorAll('.bst:checked')].map((x) => x.value) };
      const minor = { description: g('bdesc') || null, meet_url: g('bmeet') || null, is_open: document.getElementById('bopen').checked };
      const grps = !cur ? [...document.querySelectorAll('.bg')].map((gx) => ({ days: [...gx.querySelectorAll('.dchip.on')].map((x) => +x.dataset.d), time: gx.querySelector('.bgt').value, dur: +gx.querySelector('.bgd').value || 60 })).filter((x) => x.days.length && x.time) : [];
      if (!cur && !grps.length) { err.textContent = t('bgNeed'); return; }
      bsave.disabled = true; let e1;
      if (!cur) {
        const r = await sb.from('batches').insert({ ...sens, ...minor, status: isAdmin ? 'active' : 'pending' }).select('id').single(); e1 = r.error;
        if (!e1 && r.data) { const rows = []; grps.forEach((x) => x.days.forEach((d) => rows.push({ batch_id: r.data.id, day: d, start_time: x.time, duration_min: x.dur, approved: isAdmin })));
          const se = (await sb.from('batch_slots').insert(rows)).error; if (se) alert(se.message); else if (isAdmin) await regen(null); bvOne = r.data.id; }
      }
      else if (isAdmin || cur.status !== 'active') e1 = (await sb.from('batches').update({ ...sens, ...minor }).eq('id', cur.id)).error;
      else {
        const diff = {}; Object.keys(sens).forEach((k) => { if (JSON.stringify(sens[k]) !== JSON.stringify(cur[k] == null ? (k === 'staff_ids' ? [] : null) : cur[k])) diff[k] = sens[k]; });
        e1 = (await sb.from('batches').update({ ...minor, pending: Object.keys(diff).length ? diff : cur.pending }).eq('id', cur.id)).error;
      }
      if (e1) { err.textContent = e1.message; bsave.disabled = false; return; }
      batchEdit = null; adminScreen();
    };
  }

  // ---- Routine tab ----
  function routineTab(c) {
    const { head, bar, isAdmin, people, byId, batches, slots, bm } = c;
    const teachers = people.filter((p) => p.role === 'teacher' && p.approved);
    const live = batches.filter((b) => b.status !== 'returned');
    if (!routineBatch && live[0]) routineBatch = live[0].id;
    const sName = (id) => { const b = bm[id]; return b ? (b.subject || b.name) + (b.class_level ? ' · ' + clsName(b.class_level) : '') : ''; };
    const sorted = (arr) => arr.slice().sort((a, b) => DAY_ORDER.indexOf(+a.day) - DAY_ORDER.indexOf(+b.day) || toMin(a.start_time) - toMin(b.start_time));
    const stPill = (s) => (!s.approved ? pill('p-warn', 'stPending') : s.pending ? pill('p-warn', 'changeReq') : pill('p-ok', 'stActive'));
    const toggle2 = `<div class="bvcr"><a onclick="__bv('one','${routineBatch}')">‹ ${t('back')}</a></div><h3 style="margin:0 0 10px">${esc(sName(routineBatch))}</h3>`;
    let body = '';
    {
      const mine = sorted(slots.filter((s) => s.batch_id === routineBatch));
      const cur = slotEdit && slotEdit !== 'new' ? slots.find((s) => s.id === slotEdit) : null;
      const val = (k, d) => (cur && cur[k] != null ? esc(cur[k]) : d);
      const form = slotEdit ? `<div class="card"><h3 style="margin-top:0">${cur ? t('fEdit') : t('addSlot')}</h3>
        <label style="margin-top:0">${t('dayLbl')}</label><select id="sd">${DAY_ORDER.map((d) => `<option value="${d}" ${cur && +cur.day === d ? 'selected' : ''}>${dayName(d)}</option>`).join('')}</select>
        <label>${t('timeLbl')}</label><input id="st" type="time" value="${cur ? String(cur.start_time).slice(0, 5) : '20:00'}">
        <label>${t('durLbl')}</label><input id="sdu" type="number" inputmode="numeric" value="${val('duration_min', '60')}">
        <label>${t('topicLbl')}</label><input id="stp" value="${val('topic', '')}">
        <label>${t('teacherLbl')}</label><select id="stc"><option value="">—</option>${teachers.map((p) => `<option value="${p.id}" ${cur && cur.teacher_id === p.id ? 'selected' : ''}>${esc(p.full_name)} (${esc(p.subject || '')})</option>`).join('')}</select>
        <label>${t('meetLbl')}</label><input id="smt" value="${val('meet_url', '')}">
        ${!isAdmin ? `<div class="muted" style="font-size:12px;margin-top:8px">${t('needsApproval')}</div>` : ''}
        <div class="err" id="serr"></div><div style="height:10px"></div>
        <div style="display:flex;gap:8px"><button class="btn" id="ssave" style="flex:1">${t('fSave')}</button><button class="btn" id="scancel" style="flex:none;width:100px;background:#E3E8F3;color:var(--ink)">${t('fCancel')}</button></div></div>` : '';
      body = (slotEdit ? '' : `<button class="btn" id="sadd" style="margin-bottom:12px">＋ ${t('addSlot')}</button>`) + form
        + (slotEdit ? '' : (mine.length ? mine.map((s) => `<div class="card"><div class="row"><div class="sp"><b>${dayName(s.day)} ${fmtT(s.start_time)}</b> · ${num(s.duration_min)} ${t('minShort')} ${stPill(s)}<div class="muted">${esc(byId[s.teacher_id] ? byId[s.teacher_id].full_name : '—')}${s.topic ? ' · ' + esc(s.topic) : ''}</div></div>
          <div style="flex:none"><button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;margin-right:4px" onclick="__o('sEdit','${s.id}')">${t('fEdit')}</button><button class="pill p-bad" style="border:0;cursor:pointer;font-family:inherit" onclick="__o('sDel','${s.id}')">${t('del')}</button></div></div></div>`).join('') : `<div class="muted">${t('noSlots')}</div>`));
    }
    $app.innerHTML = head() + `<main>${bar}${toggle2}${body}</main>${tabs('admin')}`;
    const sadd = document.getElementById('sadd'); if (sadd) sadd.onclick = () => { slotEdit = 'new'; adminScreen(); };
    const scancel = document.getElementById('scancel'); if (scancel) scancel.onclick = () => { slotEdit = null; adminScreen(); };
    const ssave = document.getElementById('ssave');
    if (ssave) ssave.onclick = async () => {
      const err = document.getElementById('serr'); err.textContent = '';
      const cur = slotEdit && slotEdit !== 'new' ? slots.find((s) => s.id === slotEdit) : null;
      const g = (id) => document.getElementById(id).value.trim();
      const sens = { day: +g('sd'), start_time: g('st'), duration_min: +g('sdu') || 60, teacher_id: g('stc') || null };
      const minor = { topic: g('stp') || null, meet_url: g('smt') || null };
      if (!sens.start_time) { err.textContent = t('timeNeed'); return; }
      const cl = slotClash(slots, { ...sens }, cur ? cur.id : null);
      if (cl.length && !confirm(t('clashConfirm') + '\n' + cl.map((o) => sName(o.batch_id) + ' ' + fmtT(o.start_time)).join(', '))) return;
      ssave.disabled = true; let e1;
      if (!cur) e1 = (await sb.from('batch_slots').insert({ batch_id: routineBatch, ...sens, ...minor, approved: isAdmin })).error;
      else if (isAdmin || !cur.approved) e1 = (await sb.from('batch_slots').update({ ...sens, ...minor }).eq('id', cur.id)).error;
      else {
        const diff = {}; Object.keys(sens).forEach((k) => { if (String(sens[k] == null ? '' : sens[k]).slice(0, 5) !== String(cur[k] == null ? '' : cur[k]).slice(0, 5)) diff[k] = sens[k]; });
        e1 = (await sb.from('batch_slots').update({ ...minor, pending: Object.keys(diff).length ? diff : cur.pending }).eq('id', cur.id)).error;
      }
      if (e1) { err.textContent = e1.message; ssave.disabled = false; return; }
      if (isAdmin) { const eq = (a, b) => String(a == null ? '' : a) === String(b == null ? '' : b);
        const onlyT = cur && cur.approved && +cur.day === sens.day && String(cur.start_time).slice(0, 5) === sens.start_time.slice(0, 5) && +cur.duration_min === sens.duration_min && eq(cur.topic, minor.topic) && eq(cur.meet_url, minor.meet_url);
        if (onlyT) { const e2 = eq(cur.teacher_id, sens.teacher_id) ? null : await followSlotTeacher(cur.id, cur.teacher_id, sens.teacher_id); if (e2) alert(e2.message); } else await regen(cur ? cur.id : null); }
      slotEdit = null; adminScreen();
    };
  }

  // ---- Classes tab (upcoming 14 days; substitution / cancel) ----
  async function dayTab(c) {
    const { head, bar, people, byId, bm } = c;
    const teachers = people.filter((p) => p.role === 'teacher' && p.approved);
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const dayAt = (n) => { const d = new Date(d0); d.setDate(d.getDate() + n); return d; };
    const chips = Array.from({ length: 14 }, (_, n) => { const d = dayAt(n);
      return `<button class="dayc ${dayOff === n ? 'on' : ''}" onclick="__day(${n})"><span>${n === 0 ? t('dToday') : dayName(d.getDay())}</span><b>${num(d.getDate())}</b></button>`; }).join('');
    window.__day = (n) => { dayOff = n; dayTab(c); };
    window.__df = (k, v) => { if (k === 'c') gridCls = v; else gridTeacher = v; window.__day(dayOff); };
    const shell = (body) => head() + `<main>${bar}<div class="dayst" id="dayst">${chips}</div>
      <div style="display:flex;gap:6px;margin-bottom:12px"><select onchange="__df('c',this.value)"><option value="">${t('allClasses')}</option>${[...ADM_KEYS, 'common'].map((k) => `<option value="${k}" ${gridCls === k ? 'selected' : ''}>${k === 'common' ? t('commonCourse') : clsName(k)}</option>`).join('')}</select>${teachers.length ? `<select onchange="__df('t',this.value)"><option value="">${t('allTeachers')}</option>${teachers.map((p) => `<option value="${p.id}" ${gridTeacher === p.id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select>` : ''}</div>
      <div id="dayl">${body}</div><a href="#/extra" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700">＋ ${t('extraT')} ›</a></main>${tabs('admin')}`;
    const my = dayOff; $app.innerHTML = shell(`<div class="muted" style="margin-bottom:12px">${t('loading')}</div>`);
    const { data: cls, error } = await sb.from('classes').select('*').gte('starts_at', dayAt(my).toISOString()).lt('starts_at', dayAt(my + 1).toISOString()).order('starts_at');
    const ids = (cls || []).map((x) => x.id);
    const { data: cs } = ids.length ? await sb.from('class_staff').select('*').in('class_id', ids) : { data: [] };
    if (my !== dayOff || adminTab !== 'routine') return;
    const sm = Object.fromEntries((cs || []).map((x) => [x.class_id, x]));
    const tm = (d) => new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(d));
    const b2 = (cls1, act, id, k) => `<button class="pill ${cls1}" style="border:0;cursor:pointer;font-family:inherit" onclick="event.stopPropagation();__o('${act}','${id}')">${t(k)}</button>`;
    const list = (cls || []).filter((cl) => { const b = bm[cl.batch_id]; return (!gridCls || (b && (b.class_level || 'common') === gridCls)) && (!gridTeacher || (sm[cl.id] && sm[cl.id].teacher_id === gridTeacher)); }).map((cl) => {
      const x = sm[cl.id] || {}, b = bm[cl.batch_id], can = cl.status === 'cancelled', tc = byId[x.teacher_id];
      return `<div class="card bvc" style="${can ? 'opacity:.6' : ''}" onclick="__o('openB','${cl.batch_id}')"><div class="row"><div class="sp"><b style="font-size:17px">${tm(cl.starts_at)}</b> · ${esc(b ? b.subject || b.name : cl.title)}${b ? ' · ' + (b.class_level ? clsName(b.class_level) : t('commonCourse')) : ''}
        <div style="margin-top:4px">${can ? pill('p-bad', 'cancelledW') : ''}${!cl.slot_id ? ' ' + pill('p-warn', 'extraCls') : ''}${x.need_sub ? ' ' + pill('p-warn', 'needSub') : ''}${tc && x.sub_confirmed === false ? ' ' + pill('p-warn', 'subUnconfirmed') : ''}</div>
        ${x.need_sub && x.leave_reason ? `<div class="muted">${t('leaveWhy')}: ${esc(x.leave_reason)}</div>` : ''}</div><span class="muted" style="font-size:20px">›</span></div>
        ${can ? '' : `<select class="${x.teacher_id ? '' : 'btx'}" style="margin-top:10px" onclick="event.stopPropagation()" onchange="__dt('${cl.id}',this)">${teacherOpts(people, byId, b, x.teacher_id)}</select>`}
        <div style="display:flex;gap:8px;margin-top:10px">${can ? b2('p-blue', 'rx', cl.id, 'restore') : `<a class="pill p-ok" style="text-decoration:none" onclick="event.stopPropagation()" href="#/live/${cl.id}">${t('lvOpen')}</a><a class="pill p-blue" style="text-decoration:none" onclick="event.stopPropagation()" target="_blank" href="board.html?c=${cl.id}">${t('bdOpen')}</a>` + b2('p-bad', 'cx', cl.id, 'cancelClass')}</div></div>`; }).join('');
    window.__dt = async (id, sel) => { sel.disabled = true; const y = window.scrollY; await pickClassTeacher(cls.find((x) => x.id === id), sm[id], sel.value || null); const x = document.getElementById('dayst'), l = x ? x.scrollLeft : 0; await dayTab(c); if (document.getElementById('dayst')) document.getElementById('dayst').scrollLeft = l; window.scrollTo(0, y); };
    const el = document.getElementById('dayl'); if (el) el.innerHTML = error ? esc(error.message) : list || `<div class="muted" style="margin-bottom:12px">${t('dNone')}</div>`;
  }

  // ---- Chapters (class -> subject -> chapter list) ----
  let chClass = null, chSubj = null, chReload = () => adminScreen();
  const lvlName = (k) => (k === 'common' ? t('commonCourse') : clsName(k));
  const subjCard = (k, n, act) => `<div class="card bvc" onclick="${act}"><div class="row"><div class="sp"><b>${esc(k)}</b><div>${n ? `<span class="muted">${num(n)} ${t('ixN')}</span>` : `<span style="color:#B42318;font-size:14px">${t('ixNone')}</span>`}</div></div><span class="muted" style="font-size:20px">›</span></div></div>`;
  // chapter list of one class + subject (office and teachers)
  function chapListHtml(rows) {
    return `<div class="card"><b>${t('ixList')}</b>${rows.length ? `<div class="muted" style="font-size:13px;margin-bottom:6px">${t('ixHint')}</div><div class="chb">${rows.map((r) => `<div class="row chr" data-id="${r.id}" style="padding:6px 0;border-top:1px solid #EEF1F7;background:#fff"><span class="chh" style="touch-action:none;cursor:grab;font-size:22px;padding:4px 10px 4px 2px;color:#8A8E95;user-select:none">☰</span><div class="sp" onclick="__ch('ren','${r.id}')">${esc(r.name)}</div><button class="pill p-bad" style="border:0;cursor:pointer;font-family:inherit" onclick="__ch('del','${r.id}')">✕</button></div>`).join('')}</div>` : `<div class="muted" style="margin-top:6px">${t('ixNone')}</div>`}</div>
      <div class="card"><b>＋ ${t('chapAdd')}</b><label>${t('chapLines')}</label><textarea id="chLines" rows="4" style="width:100%;border:1px solid #D5DBE8;border-radius:12px;padding:10px;font:inherit"></textarea>
        <button class="btn" style="margin-top:10px" onclick="__ch('add')">${t('chapAddBtn')}</button></div>`;
  }
  const chSort = (a) => (a || []).slice().sort((x, y) => (x.position || 0) - (y.position || 0) || chKey(x) - chKey(y));
  const boardLink = () => `<a href="board.html" target="_blank" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700;margin-bottom:10px">✎ ${t('bdPrep')} ›</a>`;
  async function chaptersTab(c) {
    const { head, bar, batches, csub } = c;
    chReload = () => adminScreen();
    const crumb = chClass ? `<div class="bvcr"><a onclick="__ch('cls','')">${t('tabChapters')}</a> › ${chSubj ? `<a onclick="__ch('cls','${chClass}')">${lvlName(chClass)}</a> › <b>${esc(chSubj)}</b>` : `<b>${lvlName(chClass)}</b>`}</div>` : `<div class="muted" style="margin-bottom:12px">${t('ixIntro')}</div>`;
    const show = (body) => { $app.innerHTML = head() + `<main>${bar}${boardLink()}${crumb}${body}</main>${tabs('admin')}`; };
    const subsOf = (k) => [...new Set([...csub.filter((x) => x.class_level === k).map((x) => x.subject), ...batches.filter((b) => (b.class_level || 'common') === k && b.subject).map((b) => b.subject)])];
    if (!chClass) return show(`<div class="bvg">${[...ADM_KEYS, 'common'].map((k) => `<div class="bvt" onclick="__ch('cls','${k}')"><div class="bvn">${/^\d+$/.test(k) ? num(k) : lvlName(k)}</div><div class="muted">${num(subsOf(k).length)} ${t('ixSub')}</div></div>`).join('')}</div>`);
    show(t('loading'));
    let q = sb.from('chapters').select('*').eq('class_level', chClass); if (chSubj) q = q.eq('subject', chSubj);
    const { data, error } = await q.order('position');
    if (error) return show(`<div class="card">${esc(error.message)}</div>`);
    if (!chSubj) {
      const n = {}; (data || []).forEach((r) => { n[r.subject] = (n[r.subject] || 0) + 1; });
      const subs = [...new Set([...subsOf(chClass), ...Object.keys(n)])];
      return show((subs.map((k) => subjCard(k, n[k], `__ch('sub','${encodeURIComponent(k)}')`)).join('') || `<div class="muted">${t('bvNoSub')}</div>`)
        + `<div class="card" style="margin-top:10px"><label style="margin-top:0">＋ ${t('bvAddSub')}</label><div style="display:flex;gap:6px"><input id="ixnew" style="flex:1" placeholder="${esc(t('facSubject'))}"><button class="btn" style="flex:none;width:80px" onclick="__ch('addSub')">${t('fSave')}</button></div></div>`);
    }
    chRows = chSort(data); show(chapListHtml(chRows)); chDrag();
  }
  // Teacher: index of the subjects they teach
  async function indexScreen() {
    if (me.role !== 'teacher') { location.hash = '#/home'; return; }
    chReload = () => indexScreen();
    const show = (body, sub) => { $app.innerHTML = top(t('tabChapters'), sub || '', 'mine') + `<main>${body}</main>${tabs('mine')}`; };
    show(t('loading'));
    const [bt, cs] = await Promise.all([sb.from('batches').select('*').eq('status', 'active'), sb.from('class_staff').select('class_id').eq('teacher_id', me.id).limit(200)]);
    const ids = (cs.data || []).map((x) => x.class_id);
    const { data: cl } = ids.length ? await sb.from('classes').select('id,batch_id').in('id', ids) : { data: [] };
    const taught = new Set((cl || []).map((x) => x.batch_id));
    const pairs = {}; (bt.data || []).filter((b) => b.subject && ((b.staff_ids || []).includes(me.id) || taught.has(b.id))).forEach((b) => { pairs[(b.class_level || 'common') + '|' + b.subject] = [b.class_level || 'common', b.subject]; });
    const list = Object.values(pairs);
    if (chSubj && !pairs[chClass + '|' + chSubj]) { chClass = null; chSubj = null; }
    if (!chSubj) {
      const ns = await Promise.all(list.map((p) => sb.from('chapters').select('id').eq('class_level', p[0]).eq('subject', p[1])));
      return show(`<div class="muted" style="margin-bottom:12px">${t('ixIntroT')}</div>` + (list.map((p, i) => subjCard(p[1] + ' · ' + lvlName(p[0]), (ns[i].data || []).length, `__ch('pair','${p[0]}|${encodeURIComponent(p[1])}')`)).join('') || `<div class="card muted">${t('ixNoBatch')}</div>`));
    }
    const { data, error } = await sb.from('chapters').select('*').eq('class_level', chClass).eq('subject', chSubj).order('position');
    if (error) return show(`<div class="card">${esc(error.message)}</div>`);
    chRows = chSort(data); show(`<div class="bvcr"><a onclick="__ch('pair','')">‹ ${t('back')}</a></div>` + chapListHtml(chRows), chSubj + ' · ' + lvlName(chClass)); chDrag();
  }
  // Add chapters at the end; returns an error or null
  async function addChapters(level, subject, names) {
    const { data: last, error } = await sb.from('chapters').select('position').eq('class_level', level).eq('subject', subject).order('position', { ascending: false }).limit(1);
    if (error) return error;
    let pos = last && last[0] ? last[0].position : 0;
    return (await sb.from('chapters').upsert(names.map((n) => ({ class_level: level, subject, name: n, position: ++pos })), { onConflict: 'class_level,subject,name', ignoreDuplicates: true })).error;
  }
  function chDrag() {
    document.querySelectorAll('.chh').forEach((h) => {
      h.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const row = h.closest('.chr'), box = row.parentNode; let startY = e.clientY, moved = false;
        try { h.setPointerCapture(e.pointerId); } catch (x) {}
        row.style.position = 'relative'; row.style.zIndex = '5'; row.style.boxShadow = '0 6px 18px rgba(0,0,0,.18)'; row.style.borderRadius = '12px';
        const mv = (ev) => {
          moved = true;
          if (ev.clientY < 130) window.scrollBy(0, -12); else if (ev.clientY > window.innerHeight - 150) window.scrollBy(0, 12);
          row.style.transform = `translateY(${ev.clientY - startY}px)`;
          const r = row.getBoundingClientRect(), cy = r.top + r.height / 2;
          const prev = row.previousElementSibling, next = row.nextElementSibling;
          if (prev && cy < prev.getBoundingClientRect().top + prev.getBoundingClientRect().height / 2) { const ph = prev.getBoundingClientRect().height; box.insertBefore(row, prev); startY -= ph; row.style.transform = `translateY(${ev.clientY - startY}px)`; }
          else if (next && cy > next.getBoundingClientRect().top + next.getBoundingClientRect().height / 2) { const nh = next.getBoundingClientRect().height; box.insertBefore(next, row); startY += nh; row.style.transform = `translateY(${ev.clientY - startY}px)`; }
        };
        const up = async () => {
          h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
          row.style.transform = ''; row.style.boxShadow = ''; row.style.zIndex = '';
          if (!moved) return;
          const ids = [...box.querySelectorAll('.chr')].map((x) => x.dataset.id);
          const ups = ids.map((id, k) => ({ id, pos: k + 1 })).filter((x) => { const c = chRows.find((r) => r.id === x.id); return c && c.position !== x.pos; });
          const res = await Promise.all(ups.map((x) => sb.from('chapters').update({ position: x.pos }).eq('id', x.id)));
          const er = res.find((x) => x.error); if (er) { alert(er.error.message || t('err')); }
          chReload();
        };
        h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
      });
    });
  }
  let chRows = [];
  window.__ch = async (act, id) => {
    const fail = (e) => { if (e) alert(e.code === '23505' ? t('ixDup') : e.message || t('err')); return !!e; };
    if (act === 'cls') { chClass = id || null; chSubj = null; return chReload(); }
    if (act === 'sub') { chSubj = decodeURIComponent(id); return chReload(); }
    if (act === 'pair') { const p = id.split('|'); chClass = p[0] || null; chSubj = p[1] ? decodeURIComponent(p[1]) : null; return chReload(); }
    if (act === 'addSub') { const v = document.getElementById('ixnew').value.trim(); if (!v) return;
      if (fail((await sb.from('class_subjects').insert({ class_level: chClass, subject: v, position: 99 })).error)) return; return chReload(); }
    if (act === 'ren') { const r = chRows.find((x) => x.id === id); if (!r) return; const v = prompt(t('ixRen'), r.name); if (v === null || !v.trim() || v.trim() === r.name) return;
      if (fail((await sb.from('chapters').update({ name: v.trim() }).eq('id', id)).error)) return; return chReload(); }
    if (act === 'del') {
      const u = await sb.rpc('chapter_unused', { cid: id }); if (fail(u.error)) return;
      if (!u.data) { alert(t('ixUsed')); return; }
      if (!confirm(t('chapDelConfirm'))) return;
      const d = await sb.from('chapters').delete().eq('id', id).select('id'); if (fail(d.error)) return;
      if (!d.data.length) { alert(t('err')); return; } return chReload(); }
    if (act === 'add') {
      const names = [...new Set(document.getElementById('chLines').value.split('\n').map((x) => x.trim()).filter(Boolean))];
      if (!names.length) { alert(t('chapNeed')); return; }
      if (fail(await addChapters(chClass, chSubj, names))) return; chReload();
    }
  };

  async function officeTab(c) {
    if (adminTab === 'batches') return batchesTab(c);
    if (adminTab === 'routine') return dayTab(c);
    if (adminTab === 'chapters') return chaptersTab(c);
    return dayTab(c);
  }

  // ---- Handler for office actions ----
  window.__o = async (act, id) => {
    let err = null;
    const reload = () => adminScreen();
    if (act === 'bEdit') { batchEdit = id; return reload(); }
    if (act === 'rtB') { adminTab = 'batches'; bvOne = id; bvRt = true; routineBatch = id; batchEdit = null; slotEdit = null; return reload(); }
    if (act === 'bStu') { const { data: b } = await sb.from('batches').select('class_level').eq('id', id).single(); adminTab = 'student'; adminQ = ''; stCls = (b && b.class_level) || 'common'; stBatch = id; stOne = null; window.scrollTo(0, 0); return reload(); }
    if (act === 'openB') { adminTab = 'batches'; bvOne = id; bvRt = false; batchEdit = null; window.scrollTo(0, 0); return reload(); }
    if (act === 'sEdit') { slotEdit = id; return reload(); }
    if (act === 'bDel') {
      const [en, hw] = await Promise.all([sb.from('enrollments').select('*').eq('batch_id', id), sb.from('homeworks').select('id').eq('batch_id', id)]);
      if (en.error || hw.error) { alert((en.error || hw.error).message); return; }
      if (en.data.some((x) => x.status !== 'rejected') || hw.data.length) { alert(t('bdBlocked')); return; }
      if (!confirm(t('bdConfirm'))) return;
      let r = await sb.from('batches').delete().eq('id', id).select('id');
      if (r.error && r.error.code === '23503') {
        const e0 = (await sb.from('classes').delete().eq('batch_id', id)).error || (await sb.from('batch_slots').delete().eq('batch_id', id)).error;
        r = e0 ? { error: e0 } : await sb.from('batches').delete().eq('id', id).select('id'); }
      if (r.error || !r.data.length) { alert(r.error ? r.error.message : t('bdFail')); return; }
      bvOne = null; bvRt = false; return reload();
    }
    if (act === 'bAp') { err = (await sb.from('batches').update({ status: 'active', admin_note: null }).eq('id', id)).error;
      if (!err) err = (await sb.from('batch_slots').update({ approved: true }).eq('batch_id', id).eq('approved', false)).error;
      if (!err) await regen(null); }
    else if (act === 'bRt') { const n = prompt(t('noteAsk')); if (n === null) return; err = (await sb.from('batches').update({ status: 'returned', admin_note: n || null }).eq('id', id)).error; }
    else if (act === 'bCa') { const { data: b } = await sb.from('batches').select('pending').eq('id', id).single(); err = (await sb.from('batches').update({ ...(b && b.pending), pending: null }).eq('id', id)).error; }
    else if (act === 'bCr') err = (await sb.from('batches').update({ pending: null }).eq('id', id)).error;
    else if (act === 'sAp') { err = (await sb.from('batch_slots').update({ approved: true }).eq('id', id)).error; if (!err) await regen(id); }
    else if (act === 'sRj') err = (await sb.from('batch_slots').delete().eq('id', id)).error;
    else if (act === 'sCa') {
      const { data: s } = await sb.from('batch_slots').select('*').eq('id', id).single();
      if (s && s.pending && s.pending._delete) { await sb.from('classes').delete().eq('slot_id', id).gt('starts_at', new Date().toISOString()); err = (await sb.from('batch_slots').delete().eq('id', id)).error; }
      else { err = (await sb.from('batch_slots').update({ ...(s && s.pending), pending: null }).eq('id', id)).error; const onlyT = s && s.pending && Object.keys(s.pending).join() === 'teacher_id'; if (!err) { if (onlyT) err = await followSlotTeacher(id, s.teacher_id, s.pending.teacher_id); else await regen(id); } }
    }
    else if (act === 'sCr') err = (await sb.from('batch_slots').update({ pending: null }).eq('id', id)).error;
    else if (act === 'sDel') {
      if (!confirm(t('delSlotConfirm'))) return;
      const { data: s } = await sb.from('batch_slots').select('approved').eq('id', id).single();
      if (me.role === 'admin') { await sb.from('classes').delete().eq('slot_id', id).gt('starts_at', new Date().toISOString()); err = (await sb.from('batch_slots').delete().eq('id', id)).error; }
      else if (s && s.approved) err = (await sb.from('batch_slots').update({ pending: { _delete: true } }).eq('id', id)).error;
      else err = (await sb.from('batch_slots').delete().eq('id', id)).error;
    }
    else if (act === 'cx') { if (!confirm(t('cancelConfirm'))) return; err = (await sb.from('classes').update({ status: 'cancelled' }).eq('id', id)).error; }
    else if (act === 'rx') err = (await sb.from('classes').update({ status: 'scheduled' }).eq('id', id)).error;
    if (err) { alert(err.message || t('err')); return; }
    reload();
  };

  // ================= Teacher: my classes =================
  async function mineScreen() {
    $app.innerHTML = top(t('mineT'), me.full_name, null, avatar(me, 44, true)) + `<main>${t('loading')}</main>${tabs('mine')}`;
    const { data: cs } = await sb.from('class_staff').select('*').eq('teacher_id', me.id);
    const ids = (cs || []).map((x) => x.class_id);
    const { data: cls } = ids.length ? await sb.from('classes').select('*').in('id', ids).gte('starts_at', new Date(Date.now() - 3600e3).toISOString()).order('starts_at') : { data: [] };
    const sm = Object.fromEntries((cs || []).map((x) => [x.class_id, x]));
    const list = (cls || []).map((cl) => { const s = sm[cl.id]; const cancelled = cl.status === 'cancelled';
      return `<div class="card"><b>${esc(cl.title)}</b> ${cancelled ? pill('p-bad', 'cancelledW') : ''}${s.need_sub ? ' ' + pill('p-warn', 'needSub') : ''}<div class="muted">${fmt(cl.starts_at)}</div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${!cancelled ? `<a class="pill p-ok" style="text-decoration:none" href="#/live/${cl.id}">${t('lvOpen')}</a><a class="pill p-blue" style="text-decoration:none" href="board.html?c=${cl.id}" target="_blank">${t('bdOpen')}</a>` : ''}${cl.meet_url && !cancelled ? `<a class="pill p-blue" style="text-decoration:none" href="${esc(cl.meet_url)}" target="_blank" rel="noopener">${t('join')}</a>` : ''}
        ${!s.sub_confirmed ? `<button class="pill p-ok" style="border:0;cursor:pointer;font-family:inherit" onclick="__t('take','${cl.id}')">${t('takeIt')}</button>` : (!s.need_sub && !cancelled ? `<button class="pill p-warn" style="border:0;cursor:pointer;font-family:inherit" onclick="__t('leave','${cl.id}')">${t('cantTake')}</button>` : '')}</div></div>`; }).join('');
    $app.innerHTML = top(t('mineT'), me.full_name, null, avatar(me, 44, true)) + `<main><a href="board.html" target="_blank" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700;margin-bottom:10px">✎ ${t('bdPrep')} ›</a><a href="#/extra" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700;margin-bottom:10px">＋ ${t('extraT')} ›</a><a href="#/index" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700;margin-bottom:10px">☰ ${t('ixMine')} ›</a><a href="#/card" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700;margin-bottom:10px">${t('tcMine')} ›</a>${list || `<div class="card muted">${t('noMine')}</div>`}</main>${tabs('mine')}`;
    const avin = document.getElementById('avin');
    if (avin) avin.onchange = async () => { if (!avin.files[0]) return; const ok = await uploadAvatar(me.id, avin.files[0]); if (ok) { await boot(); mineScreen(); } else alert(t('err')); };
    window.__t = async (act, id) => {
      let e;
      if (act === 'leave') { const r = prompt(t('leaveAsk')); if (r === null) return; e = (await sb.from('class_staff').update({ need_sub: true, leave_reason: r || null }).eq('class_id', id)).error; }
      else if (act === 'take') e = (await sb.from('class_staff').update({ sub_confirmed: true, need_sub: false, leave_reason: null }).eq('class_id', id)).error;
      if (e) { alert(e.message || t('err')); return; }
      mineScreen();
    };
  }

  // ================= Live class room (Meet-style): attendance + recitation =================
  const REC = { full: 1, half: 0.5, none: -1 };
  let recChap = '', liveSel = null, liveTopic = '', topicList = [];
  async function liveScreen(id) {
    if (!me || !['teacher', 'admin', 'assistant'].includes(me.role)) { location.hash = '#/home'; return; }
    const back = me.role === 'teacher' ? 'mine' : 'admin';
    $app.innerHTML = `<div class="lv"><div class="lv-bar"><a href="#/${back}" class="lv-back">‹ ${t('back')}</a></div><div style="padding:24px;color:#9AA0A6">${t('loading')}</div></div>`;
    const { data: cl } = await sb.from('classes').select('*').eq('id', id).maybeSingle();
    if (!cl) { location.hash = '#/' + back; return; }
    const [bq, cq, eq] = await Promise.all([sb.from('batches').select('*').eq('id', cl.batch_id).maybeSingle(), sb.from('class_staff').select('*').eq('class_id', id).maybeSingle(), sb.from('enrollments').select('student_id').eq('batch_id', cl.batch_id).eq('status', 'approved')]);
    const b = bq.data, cs = cq.data || {};
    const sids = (eq.data || []).map((e) => e.student_id);
    const lvl = b ? b.class_level || 'common' : '', subj = b ? b.subject || '' : '';
    const [pr, at, rc, ch, lg] = await Promise.all([
      sids.length ? sb.from('profiles').select('*').in('id', sids) : { data: [] },
      sb.from('attendance').select('*').eq('class_id', id),
      sb.from('recitations').select('*').eq('class_id', id).order('created_at'),
      sb.from('chapters').select('*').eq('class_level', lvl).eq('subject', subj).order('position'),
      sb.from('class_logs').select('*').eq('batch_id', cl.batch_id).lte('taught_at', cl.starts_at).order('taught_at', { ascending: false }).limit(10)]);
    const studs = (pr.data || []).filter((x) => !x.suspended).sort((x, y) => (x.full_name || '').localeCompare(y.full_name || '', 'bn'));
    const att = Object.fromEntries((at.data || []).map((a) => [a.student_id, a.status]));
    let recs = rc.data || [];
    let chaps = chSort(ch.data);
    const logs = lg.data || [], prevLog = logs.find((x) => x.class_id !== id && x.chapter_id);
    let log = logs.find((x) => x.class_id === id) || null;
    const has = (x) => (chaps.some((c) => c.id === x) ? x : '');
    let dayChap = log ? has(log.chapter_id) : has(prevLog && prevLog.chapter_id), dayTopic = (log && log.topic) || '';
    recChap = has(prevLog && prevLog.chapter_id) || dayChap; liveTopic = ''; topicList = [];
    const saveLog = async () => { const row = { class_id: id, batch_id: cl.batch_id, chapter_id: dayChap || null, topic: dayTopic.trim() || null, taught_at: cl.starts_at, updated_at: new Date().toISOString() };
      const { error } = await sb.from('class_logs').upsert(row, { onConflict: 'class_id' }); if (!error) log = row; return error; };
    const loadTopics = async () => { topicList = []; if (!recChap) return; const tq = await sb.from('recitations').select('topic').eq('chapter_id', recChap).not('topic', 'is', null).limit(300);
      topicList = [...new Set([...logs.filter((x) => x.chapter_id === recChap).map((x) => x.topic), ...(tq.data || []).map((x) => x.topic)].filter(Boolean))]; };
    const chOpts = (v) => `<option value="">${t('lvNoChap')}</option>${chaps.map((c) => `<option value="${c.id}" ${v === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}`;
    let done = !!cs.attendance_done;
    liveSel = null;
    const sc = (sid) => recs.filter((r) => r.student_id === sid).reduce((s, r) => s + Number(r.score || 0), 0);
    const fmtS = (n) => (n > 0 ? '+' : '') + num(String(n));
    const ringC = { present: '#34A853', late: '#FBBC04', absent: '#EA4335' };
    const ico = (r) => (r.result === 'full' ? '✅' : r.result === 'half' ? '◐' : '❌');
    const draw = () => {
      const y = window.scrollY || 0;
      const marked = studs.filter((s) => att[s.id]).length;
      const tiles = studs.map((s) => { const n = sc(s.id); const mine = recs.filter((r) => r.student_id === s.id);
        return `<button class="lv-tile" onclick="__lv('sel','${s.id}')" style="box-shadow:inset 0 0 0 3px ${ringC[att[s.id]] || 'transparent'}">
          ${mine.length ? `<span class="lv-sc" style="background:${n < 0 ? '#EA4335' : n > 0 ? '#34A853' : '#5F6368'}">${fmtS(n)}</span>` : ''}
          ${avatar(s, 54)}<div class="lv-nm">${esc(s.full_name)}</div><div class="lv-rc">${mine.slice(-4).map(ico).join(' ') || '&nbsp;'}</div></button>`; }).join('');
      const sel = studs.find((s) => s.id === liveSel);
      const mineSel = sel ? recs.filter((r) => r.student_id === sel.id) : [];
      const sheet = sel ? `<div class="lv-sheet"><div class="row" style="align-items:center;gap:10px">${avatar(sel, 44)}<div class="sp"><b style="font-size:17px">${esc(sel.full_name)}</b><div style="color:#9AA0A6;font-size:12px">${esc(sel.student_code || '')}${mineSel.length ? ' · ' + t('lvScore') + ' ' + fmtS(sc(sel.id)) : ''}</div></div><button class="lv-x" onclick="__lv('sel','')">✕</button></div>
        <a href="#/progress/${sel.id}" style="display:inline-block;margin-top:10px;color:#8AB4F8;font-weight:700;text-decoration:none">📊 ${t('pgOpen')}</a>
        <div class="lv-h">${t('lvAtt')}</div>
        <div class="lv-row">${['present', 'late', 'absent'].map((k) => `<button class="lv-b ${att[sel.id] === k ? 'on' : ''}" style="--c:${ringC[k]}" onclick="__lv('att','${sel.id}','${k}')">${t({ present: 'lvPresent', late: 'lvLate', absent: 'lvAbsent' }[k])}</button>`).join('')}</div>
        <div class="lv-h">${t('lvRec')}</div>
        <div class="lv-chap" style="padding:0"><select onchange="__lv('chap',this.value)">${chOpts(recChap)}</select></div>
        <input id="lvtp" list="lvtl" value="${esc(liveTopic)}" oninput="__lvt(this.value)" placeholder="${t('topicPh')}" style="margin:6px 0 8px;background:#303134;color:#E8EAED;border:1px solid #5F6368;height:44px"><datalist id="lvtl">${topicList.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        <div class="lv-row"><button class="lv-b big" style="--c:#34A853" onclick="__lv('rec','${sel.id}','full')">✅ ${t('lvFull')}</button><button class="lv-b big" style="--c:#FBBC04" onclick="__lv('rec','${sel.id}','half')">◐ ৫০%</button><button class="lv-b big" style="--c:#EA4335" onclick="__lv('rec','${sel.id}','none')">❌ ${t('lvNone')}</button></div>
        ${mineSel.length ? `<div class="row" style="margin-top:10px;align-items:center"><div class="sp" style="font-size:18px">${mineSel.map(ico).join(' ')}</div><button class="lv-b" style="flex:none;padding:0 16px" onclick="__lv('undo','${sel.id}')">↩ ${t('lvUndo')}</button></div>` : ''}</div>` : '';
      $app.innerHTML = `<div class="lv"><div class="lv-bar"><a href="#/${back}" class="lv-back">‹ ${t('back')}</a><div class="sp" style="min-width:0"><div class="lv-t">${esc(cl.title)}</div><div class="lv-s">${fmt(cl.starts_at)}${b ? ' · ' + esc(b.name) : ''}</div></div><a class="lv-meet" style="background:#E8EAED;color:#202124" href="board.html?c=${cl.id}" target="_blank">${t('bdOpen')}</a>${cl.meet_url ? `<a class="lv-meet" href="${esc(cl.meet_url)}" target="_blank" rel="noopener">📹 ${t('lvMeet')}</a>` : ''}</div>
        <div class="lv-chap"><div class="lv-h" style="margin:0 0 6px">${t('dyT')}${log ? ` <span style="color:#34A853">✓ ${t('dySaved')}</span>` : ''}</div><select id="lvch" onchange="__lv('day',this.value)">${chOpts(dayChap)}<option value="+new">＋ ${t('ixNew')}</option></select>
          <input id="dytp" value="${esc(dayTopic)}" onchange="__lv('dayT',this.value)" placeholder="${esc(t('dyPh'))}" style="margin-top:8px;background:#303134;color:#E8EAED;border:1px solid #5F6368;height:44px">${log ? '' : `<button class="lv-b" style="--c:#8AB4F8;margin-top:8px;width:100%" onclick="__lv('daySave')">${t('fSave')}</button>`}</div>
        ${studs.length ? `<div class="lv-grid">${tiles}</div>` : `<div style="padding:24px;color:#9AA0A6">${t('lvNoStud')}</div>`}
        <div style="height:${sel ? 330 : 90}px"></div>
        ${sel ? '' : `<div class="lv-ctl"><div class="lv-cnt">${t('lvAtt')} ${num(String(marked))}/${num(String(studs.length))}${done ? ' ✓' : ''}</div><button class="lv-b" onclick="__lv('all')">${t('lvAll')}</button><button class="lv-b" style="--c:#8AB4F8" onclick="__lv('submit')">${t('lvSubmit')}</button></div>`}${sheet}</div>`;
      window.scrollTo(0, y);
    };
    window.__lvt = (v) => { liveTopic = v; };
    window.__lv = async (act, sid, val) => {
      let e = null;
      if (act === 'chap') { recChap = sid; liveTopic = ''; await loadTopics(); draw(); return; }
      if (act === 'day' && sid === '+new') {
        const nm = (prompt(t('ixNewAsk')) || '').trim(); if (!nm) return draw();
        const er = await addChapters(lvl, subj, [nm]); if (er) { alert(er.message); return draw(); }
        const r = await sb.from('chapters').select('*').eq('class_level', lvl).eq('subject', subj).order('position'); chaps = chSort(r.data);
        const hit = chaps.find((c) => c.name === nm); if (!hit) return draw(); sid = hit.id;
      }
      if (act === 'day' || act === 'dayT' || act === 'daySave') {
        if (act === 'day') dayChap = sid; else if (act === 'dayT') dayTopic = sid; else dayTopic = document.getElementById('dytp').value;
        if (!prevLog && act === 'day') { recChap = dayChap; await loadTopics(); }
        const er = await saveLog(); if (er) alert(er.message); return draw();
      }
      if (act === 'sel') { liveSel = sid || null; return draw(); }
      if (act === 'att') { e = (await sb.from('attendance').upsert({ class_id: id, student_id: sid, status: val, marked_by: me.id }, { onConflict: 'class_id,student_id' })).error; if (!e) att[sid] = val; }
      else if (act === 'all') { const rows = studs.filter((s) => !att[s.id]).map((s) => ({ class_id: id, student_id: s.id, status: 'present', marked_by: me.id })); if (rows.length) { e = (await sb.from('attendance').upsert(rows, { onConflict: 'class_id,student_id' })).error; if (!e) rows.forEach((r) => { att[r.student_id] = 'present'; }); } }
      else if (act === 'rec') { const row = { class_id: id, student_id: sid, chapter_id: recChap || null, result: val, score: REC[val], asked_by: me.id, topic: (recChap && liveTopic.trim()) || null }; const r = await sb.from('recitations').insert(row).select().single(); e = r.error; if (!e && r.data) recs.push(r.data); }
      else if (act === 'undo') { const last = recs.filter((r) => r.student_id === sid).pop(); if (last) { e = (await sb.from('recitations').delete().eq('id', last.id)).error; if (!e) recs = recs.filter((r) => r.id !== last.id); } }
      else if (act === 'submit') {
        const miss = studs.filter((s) => !att[s.id]);
        if (miss.length) { if (!confirm(t('lvMissAsk'))) return; const rows = miss.map((s) => ({ class_id: id, student_id: s.id, status: 'absent', marked_by: me.id })); e = (await sb.from('attendance').upsert(rows, { onConflict: 'class_id,student_id' })).error; if (!e) rows.forEach((r) => { att[r.student_id] = 'absent'; }); }
        if (!e) { e = (await sb.from('class_staff').update({ attendance_done: true }).eq('class_id', id)).error; if (!e) done = true; }
        if (!e && !log && (dayChap || dayTopic.trim())) e = await saveLog();
      }
      if (e) { alert(e.message || t('err')); return; }
      draw();
    };
    draw();
    loadTopics();
  }

  // ================= Staff: homework (create + review) =================
  let hsView = '';
  async function hwStaffScreen() {
    if (!me || !['teacher', 'admin', 'assistant'].includes(me.role)) { location.hash = '#/home'; return; }
    $app.innerHTML = top(t('hsT'), '') + `<main>${t('loading')}</main>${tabs('hws')}`;
    if (hsView === 'new') return hsNew(); if (hsView === 'rules') return rulesScreen();
    if (hsView) return hsDetail(hsView);
    return hwBrowse();
  }
  // ----- homework is kept by class → subject → running / finished -----
  let hsF = { cls: '', sub: '' }, hsFrom = 'hws', hsSt = { seg: 'run', kind: '', bat: '', q: '' };
  const hsGo = (p) => { const h = '#/' + p; if (location.hash === h) render(); else location.hash = h; };
  const lvOf = (b) => b.class_level || 'common', lvName = (c) => (c === 'common' ? t('forAll') : clsName(c)), lvPos = (c) => { const i = [...CLASS_KEYS, 'ssc', 'common'].indexOf(c); return i < 0 ? 50 : i; };
  const hsPath = (c, u) => ['hws', c, u].filter(Boolean).map(encodeURIComponent).join('/');
  async function hwBase() {
    const now = new Date().toISOString(), [bt, sl, en, run, un, hd, ak, rq] = await Promise.all([fetchAll(() => sb.from('batches').select('id,name,subject,class_level,staff_ids,status').order('id')), fetchAll(() => sb.from('batch_slots').select('*').order('id')), fetchAll(() => sb.from('enrollments').select('batch_id').eq('status', 'approved').order('id')), fetchAll(() => sb.from('homeworks').select('id,batch_id').gte('due_at', now).order('id')), fetchAll(() => sb.from('submissions').select('id,homework_id').neq('status', 'published').order('id')), fetchAll(() => sb.from('exam_holds').select('submission_id').order('submission_id')), fetchAll(() => sb.from('recheck_asks').select('homework_id').eq('status', 'open').order('id')), fetchAll(() => sb.from('redos').select('homework_id').eq('status', 'review').order('submission_id'))]);
    let bs = bt.data || []; const slots = sl.data || []; if (me.role === 'teacher') { const mine = bs.filter((b) => (b.staff_ids || []).includes(me.id) || slots.some((z) => z.batch_id === b.id && z.teacher_id === me.id)); if (mine.length) bs = mine; }
    const B = Object.fromEntries(bs.map((b) => [b.id, b])), total = {}; (en.data || []).forEach((e) => { total[e.batch_id] = (total[e.batch_id] || 0) + 1; });
    const cnt = (d, not) => { const o = {}; ((d && d.data) || []).forEach((x) => { if (!not || !not.has(x.id)) o[x.homework_id] = (o[x.homework_id] || 0) + 1; }); return o; }, held = new Set((hd.data || []).map((x) => x.submission_id)), left = cnt(un, held), asks = cnt(ak), redo = cnt(rq);
    // what waits for the teacher: scripts after the deadline, "check again", done again
    const ids = [...new Set([...Object.keys(left), ...Object.keys(asks), ...Object.keys(redo)])], todo = []; for (let i = 0; i < ids.length; i += 80) { const q = await sb.from('homeworks').select('*').in('id', ids.slice(i, i + 80)); todo.push(...(q.data || [])); }
    return { bs, B, slots, total, left, asks, redo, run: (run.data || []).filter((h) => B[h.batch_id]), todo: todo.filter((h) => B[h.batch_id] && (asks[h.id] || redo[h.id] || new Date(h.due_at) < new Date())).sort((x, y) => new Date(y.due_at) - new Date(x.due_at)) };
  }
  async function hwCards(D, l, full) {
    const ids = l.map((h) => h.id), got = {}, ok = {}; if (ids.length) { const [q, hd] = await Promise.all([fetchAll(() => sb.from('submissions').select('id,homework_id,status,completion').in('homework_id', ids).order('id')), sb.from('exam_holds').select('homework_id').in('homework_id', ids)]); (q.data || []).forEach((x) => { got[x.homework_id] = (got[x.homework_id] || 0) + 1; if (x.completion != null || x.status === 'published') ok[x.homework_id] = (ok[x.homework_id] || 0) + 1; }); (hd.data || []).forEach((x) => { ok[x.homework_id] = (ok[x.homework_id] || 0) + 1; }); }
    return l.map((h) => { const b = D.B[h.batch_id], g = got[h.id] || 0, c = ok[h.id] || 0, many = D.bs.filter((z) => lvOf(z) === lvOf(b) && z.subject === b.subject).length > 1, tm = many ? slotLines(D.slots.filter((z) => z.batch_id === b.id), b)[0] : '';
      return `<div class="card" role="button" tabindex="0" onclick="__hs('open','${h.id}')" style="cursor:pointer"><div class="row"><div class="sp" style="min-width:0"><b>${esc(h.title)}</b><div class="muted">${[full ? esc(hsB(b)) : '', tm ? esc(tm) : '', dueT(h.due_at)].filter(Boolean).join(' · ')}</div></div><span class="pill ${h.kind === 'exam' ? 'p-warn' : 'p-blue'}">${t(h.kind === 'exam' ? 'hsExam' : 'hsHw')}</span></div>
      <div class="muted" style="margin-top:6px">${t('hsSub')}: <b style="color:var(--ink)">${num(g)}/${num(D.total[b.id] || 0)}</b> · ${t('hsChecked')}: <b style="color:var(--ink)">${num(c)}</b></div>${g > c && new Date(h.due_at) < new Date() ? `<span class="pill p-bad">${num(g - c)} ${t('hwLeft')}</span> ` : ''}${D.asks[h.id] ? `<span class="pill p-bad">↻ ${num(D.asks[h.id])} ${t('akN')}</span> ` : ''}${D.redo[h.id] ? `<span class="pill p-warn">↻ ${num(D.redo[h.id])} ${t('rdN')}</span>` : ''}</div>`; });
  }
  // question bank: only for the admin and the people the admin allows
  let bkOk = null; const bankLink = async () => { if (bkOk === null) { bkOk = me.role === 'admin'; if (!bkOk) { const q = await sb.from('bank_access').select('can_make,can_add,can_ok').eq('user_id', me.id).maybeSingle(); bkOk = !!(q.data && (q.data.can_make || q.data.can_add || q.data.can_ok)); } } return bkOk ? `<a href="bank.html" class="card row hwc"><div class="sp"><b>${t('bkT')}</b><div class="muted">${t('bkH')}</div></div><i>›</i></a>` : ''; };
  async function hwBrowse() {
    const { cls, sub } = hsF, here = hsPath(cls, sub); hsFrom = here; const D = await hwBase(); if (location.hash.slice(2) !== here) return;
    const put = (ti, su, back, body) => { $app.innerHTML = top(ti, su, back) + `<main>${body}</main>${tabs('hws')}`; }, add = `<button class="btn" style="margin-bottom:12px" onclick="__hs('new')">+ ${t('hsNew')}</button>`;
    const tag = (bs) => { const s0 = new Set(bs.map((b) => b.id)), a = D.todo.filter((h) => s0.has(h.batch_id)).length, c = D.run.filter((h) => s0.has(h.batch_id)).length; return `<div class="hwt">${a ? `<span class="pill p-bad">${num(a)} ${t('hwLeft')}</span>` : ''}${c ? `<span class="pill p-blue">${num(c)} ${t('hwRun1')}</span>` : ''}</div>`; };
    const tile = (path, ti, su, bs) => `<a class="card row hwc" href="#/${path}"><div class="sp" style="min-width:0"><b>${esc(ti)}</b>${su ? `<div class="muted">${esc(su)}</div>` : ''}${tag(bs)}</div><i>›</i></a>`;
    if (cls === 'todo') { const l = D.todo.slice().sort((a, b) => lvPos(lvOf(D.B[a.batch_id])) - lvPos(lvOf(D.B[b.batch_id])) || String(D.B[a.batch_id].subject).localeCompare(String(D.B[b.batch_id].subject), 'bn')), cs = await hwCards(D, l); let was = ''; return put(t('hwTodo'), '', 'hws', l.map((h, i) => { const k = hsB(D.B[h.batch_id]), hd = k !== was ? `<h3 class="hwm">${esc(k)}</h3>` : ''; was = k; return hd + cs[i]; }).join('') || `<div class="card muted">${t('hwTodo0')}</div>`); }
    if (!cls) { const ks = [...new Set(D.bs.map(lvOf))].sort((a, b) => lvPos(a) - lvPos(b)); const bk = await bankLink(); if (location.hash.slice(2) !== here) return; return put(t('hsT'), '', null, `${add}${bk}${D.todo.length ? `<a class="card row hwc hwr" href="#/hws/todo"><div class="sp"><b>${t('hwTodo')}</b><div class="muted">${t('hwTodoH')}</div></div><span class="pill p-bad">${num(D.todo.length)}</span><i>›</i></a>` : ''}${ks.map((c) => { const bs = D.bs.filter((b) => lvOf(b) === c); return tile(hsPath(c), lvName(c), [...new Set(bs.map((b) => b.subject).filter(Boolean))].join(', '), bs); }).join('') || `<div class="muted">${t('hsNone')}</div>`}`); }
    const cb = D.bs.filter((b) => lvOf(b) === cls);
    if (!sub) { const ss = [...new Set(cb.map((b) => b.subject || '-'))].sort((a, b) => a.localeCompare(b, 'bn')); return put(lvName(cls), t('hsT'), 'hws', add + ss.map((u) => tile(hsPath(cls, u), u, '', cb.filter((b) => (b.subject || '-') === u))).join('')); }
    const sbs = cb.filter((b) => (b.subject || '-') === sub); if (!sbs.some((b) => b.id === hsSt.bat)) hsSt.bat = '';
    const chip = (k, v, l) => `<button class="${hsSt[k] === v ? 'on' : ''}" aria-pressed="${hsSt[k] === v}" onclick="__hwf('${k}','${v}')">${esc(l)}</button>`;
    let n = 0, seq = 0, mon = '';
    const load = async (more) => { const my = ++seq, box = document.getElementById('hwl'), now = new Date().toISOString(), P = 20; if (!more) { n = 0; mon = ''; box.innerHTML = `<div class="muted">${t('loading')}</div>`; }
      let q = sb.from('homeworks').select('*').in('batch_id', hsSt.bat ? [hsSt.bat] : sbs.map((b) => b.id)); q = hsSt.seg === 'run' ? q.gte('due_at', now).order('due_at') : q.lt('due_at', now).order('due_at', { ascending: false }); if (hsSt.kind) q = q.eq('kind', hsSt.kind); const s1 = hsSt.q.replace(/[%_\\,]/g, ' ').trim(); if (s1) q = q.ilike('title', `%${s1}%`);
      const x = await q.order('id').range(n, n + P), l = (x.data || []).slice(0, P), cs = await hwCards(D, l); if (my !== seq || !document.getElementById('hwl')) return; n += l.length;
      const h = l.map((z, i) => { const m = hsSt.seg === 'run' ? '' : fmt(z.due_at, { month: 'long', year: 'numeric' }), o = m !== mon ? `<h3 class="hwm">${m}</h3>` : ''; mon = m; return o + cs[i]; }).join(''), mb = document.getElementById('hwmore'); if (mb) mb.remove();
      const tail = (x.data || []).length > P ? `<button class="btn ghost" id="hwmore" onclick="__hwf('more')">${t('hwMore')}</button>` : ''; if (more) box.insertAdjacentHTML('beforeend', h + tail); else box.innerHTML = (h || `<div class="card muted">${x.error ? esc(x.error.message) : t(hsSt.seg === 'run' ? 'hwRun0' : 'hwEnd0')}</div>`) + tail; };
    const paint = () => { put(sub, lvName(cls), hsPath(cls), `${add}<div class="hqseg">${[['run', 'hwRun'], ['end', 'hwEnd']].map(([k, v]) => `<button class="${hsSt.seg === k ? 'on' : ''}" aria-pressed="${hsSt.seg === k}" onclick="__hwf('seg','${k}')">${t(v)}</button>`).join('')}</div>${sbs.length > 1 ? `<div class="hqchips hwf">${chip('bat', '', t('hwAllB'))}${sbs.map((b) => chip('bat', b.id, slotLines(D.slots.filter((z) => z.batch_id === b.id), b)[0] || b.name)).join('')}</div>` : ''}<div class="hqchips hwf">${chip('kind', '', t('pgAll'))}${chip('kind', 'hw', t('hsHw'))}${chip('kind', 'exam', t('hsExam'))}</div><input id="hwq" type="search" placeholder="${t('hwQ')}" value="${esc(hsSt.q)}"><div id="hwl"></div>`); const i = document.getElementById('hwq'); let tm = 0; i.oninput = () => { hsSt.q = i.value; clearTimeout(tm); tm = setTimeout(() => load(), 350); }; load(); };
    window.__hwf = (k, v) => { if (k === 'more') { const b = document.getElementById('hwmore'); b.disabled = true; return load(true); } hsSt[k] = v; paint(); };
    paint();
  }
  // ----- questions: book photo with circled questions, numbers, PDF or a board page -----
  const hsB = (b, slots) => (b ? [b.subject || b.name, b.class_level ? clsName(b.class_level) : t('forAll'), slots ? slotLines(slots, b)[0] : ''].filter(Boolean).join(' · ') : '');
  const CR = [['ক', 2], ['খ', 4], ['গ', 4]];
  const bnNum = (x) => String(x).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const qTot = (q) => (q || []).reduce((n, x) => n + (+x.m || 0), 0);
  let HQ = null;
  const hsLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const hqId = () => Math.random().toString(36).slice(2, 9);
  const hqIdb = (f, mode) => new Promise((ok) => { try { const o = indexedDB.open('amb_board', 1); o.onupgradeneeded = () => { o.transaction.abort(); }; o.onerror = () => ok(null); o.onsuccess = () => { const db = o.result; try { const tx = db.transaction('files', mode || 'readonly'), q = f(tx.objectStore('files')); tx.oncomplete = () => { ok(q && q.result); db.close(); }; tx.onerror = () => { ok(null); db.close(); }; } catch (e) { ok(null); db.close(); } }; } catch (e) { ok(null); } });
  async function hsNew() {
    const now = new Date();
    const [bt, ch, lg, sl, cl, bd] = await Promise.all([sb.from('batches').select('*').eq('status', 'active').order('name'), sb.from('chapters').select('*').order('position'), sb.from('class_logs').select('*').order('taught_at', { ascending: false }).limit(300), sb.from('batch_slots').select('*'), sb.from('classes').select('id,batch_id,starts_at,status').gte('starts_at', now.toISOString()).order('starts_at').limit(300), hqIdb((o) => o.get('__hw'))]);
    let batches = bt.data || []; const slots = sl.data || [];
    if (me.role === 'teacher') { const mine = batches.filter((b) => (b.staff_ids || []).includes(me.id)); if (mine.length) batches = mine; }
    batches = batches.slice().sort((a, b) => (+a.class_level || 99) - (+b.class_level || 99) || String(a.subject).localeCompare(String(b.subject), 'bn'));
    const chaps = ch.data || [];
    const copts = (bid) => { const b = batches.find((x) => x.id === bid); const l = chaps.filter((c) => b && c.class_level === (b.class_level || 'common') && c.subject === b.subject); const lx = (lg.data || []).find((x) => x.batch_id === bid && x.chapter_id); return `<option value="">${t('lvNoChap')}</option>${l.map((c) => `<option value="${c.id}" ${lx && lx.chapter_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}`; };
    const nextCls = (bid) => (cl.data || []).find((c) => c.batch_id === bid && c.status !== 'cancelled');
    HQ = { whole: true, imgs: [], ans: [], rows: [], def: 5, batches, copts, nextCls, busy: false }; const nr = batches.filter((b) => hsF.cls && lvOf(b) === hsF.cls), nr2 = nr.find((b) => b.subject === hsF.sub); let bid = (nr2 || nr[0] || batches[0] || {}).id; if (hsSt.bat && batches.some((b) => b.id === hsSt.bat)) bid = hsSt.bat;
    if (bd && bd.pages && bd.pages.length && Date.now() - bd.at < 864e5) { for (const b of bd.pages) await hqAdd(b); for (const b of bd.ans || []) HQ.ans.push({ blob: b, url: URL.createObjectURL(b) }); HQ.max = bd.max || 0; if (bd.batch && batches.some((x) => x.id === bd.batch)) bid = bd.batch; hqIdb((o) => o.delete('__hw'), 'readwrite'); }
    const due = new Date(now); due.setDate(due.getDate() + 1); due.setHours(21, 0, 0, 0);
    $app.innerHTML = top(t('hsNew'), '', hsFrom) + `<main><div class="card">
      <div class="hqseg" id="hqk"><button class="on" onclick="__hq('kind','hw')">${t('hsHw')}</button><button onclick="__hq('kind','exam')">${t('hsExam')}</button></div>
      <label for="hsb">${t('hsBatch')}</label><select id="hsb" onchange="__hs('bchg')">${batches.map((b) => `<option value="${b.id}" ${b.id === bid ? 'selected' : ''}>${esc(hsB(b, slots))}</option>`).join('')}</select>
      <label for="hsc">${t('lvChap')}</label><select id="hsc">${bid ? copts(bid) : ''}</select></div>
      <div class="card"><h3 style="margin:0 0 4px">${t('hqQ')}</h3><div class="muted">${t('hqHelp')}</div>
        <div class="hqadd"><button onclick="document.getElementById('hqcam').click()"><b>📷</b>${t('hqCam')}</button><button onclick="document.getElementById('hqgal').click()"><b>🖼</b>${t('hqGal')}</button><button onclick="__hq('numbox')"><b>${num('123')}</b>${t('hqNum')}</button></div>
        <input id="hqcam" type="file" accept="image/*" capture="environment" style="display:none" onchange="__hq('files',this)"><input id="hqgal" type="file" accept="image/*,application/pdf,.pdf" multiple style="display:none" onchange="__hq('files',this)">
        <div id="hqnum" style="display:none"><label for="hqref">${t('hqRef')}</label><input id="hqref" placeholder="${t('hqRefPh')}"><label for="hqns">${t('hqNs')}</label><div style="display:flex;gap:8px"><input id="hqns" placeholder="${t('hqNsPh')}" style="flex:1;min-width:0"><button class="btn" style="width:auto;padding:0 18px;margin:0;flex:none" onclick="__hq('nums')">${t('hqAddB')}</button></div></div>
        <div class="err" id="hqerr" role="status"></div><div id="hqmode"></div><div id="hqimgs"></div><div id="hqrows"></div></div>
      <div class="card"><h3 style="margin:0 0 4px">${t('haT')}</h3><div class="muted">${t('haHelp')}</div><div class="hqadd" style="grid-template-columns:1fr 1fr"><button onclick="document.getElementById('hacam').click()"><b>📷</b>${t('hqCam')}</button><button onclick="document.getElementById('hagal').click()"><b>🖼</b>${t('hqGal')}</button></div><input id="hacam" type="file" accept="image/*" capture="environment" style="display:none" onchange="__hq('ans',this)"><input id="hagal" type="file" accept="image/*,application/pdf,.pdf" multiple style="display:none" onchange="__hq('ans',this)"><div class="err" id="haerr" role="status"></div><div class="thumbs" id="haimgs"></div></div>
      <div class="card"><label for="hsd" style="margin-top:0">${t('hsDue')}</label><div class="hqchips">${[[1, 'hqTomW'], [2, 'hqDay2W']].map(([n, k]) => `<button onclick="__hq('due',${n})">${t(k).replace('#', fmt(new Date(Date.now() + n * 864e5).toISOString(), { weekday: 'short', timeZone: 'Asia/Dhaka' }))}</button>`).join('')}<button onclick="__hq('due','n')">${t('hqNextC')}</button></div><div class="hqdue"><b id="hsdt"></b><small id="hsdr"></small><i>📅</i><input id="hsd" type="datetime-local" value="${hsLocal(due)}" oninput="__hq('dueL')" onclick="try{this.showPicker()}catch(e){}"></div>
      <label for="hst">${t('hqTitle')}</label><input id="hst" placeholder="${t('hqTitlePh')}" value="${esc(bd && bd.title && HQ.imgs.length ? bd.title : '')}">
      <div class="err" id="hserr" role="alert"></div><button class="btn" id="hssave" style="margin-top:14px" onclick="__hs('save')">${t('hsSave')}</button></div></main>${tabs('hws')}`;
    HQ.kind = 'hw'; hqDraw(); hqDue();
  }
  function hqDue() { const v = document.getElementById('hsd').value, d = new Date(v), a = document.getElementById('hsdt'), b = document.getElementById('hsdr'); if (!v || isNaN(d)) { a.textContent = t('hqDueNo'); b.textContent = ''; return; } a.textContent = dueT(d.toISOString(), 1); const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((day(d) - day(new Date())) / 864e5); b.textContent = d < new Date() ? t('hqPast') : n === 0 ? t('hqD0') : n === 1 ? t('hqD1') : t('hqDn').replace('#', num(n)); b.className = d < new Date() || n > 14 ? 'bad' : ''; }
  async function hqAdd(blob) { const url = URL.createObjectURL(blob); const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; }); HQ.imgs.push({ id: hqId(), blob, url, im, w: im.naturalWidth, h: im.naturalHeight, marks: [] }); }
  const hqNext = () => { const l = HQ.rows.map((r) => parseInt(bnNum(r.n), 10)).filter((x) => x > 0); return num(l.length ? Math.max(...l) + 1 : 1); };
  const hqRow = (o) => { const r = { id: hqId(), n: hqNext(), m: HQ.def, cr: false, ...o }; HQ.rows.push(r); return r; };
  function hqBadge(g, im, k) { // teacher's red circles with the question number beside them
    g.lineCap = g.lineJoin = 'round'; im.marks.forEach((m) => { const row = HQ.rows.find((r) => r.id === m.row); g.strokeStyle = '#E11D1D'; g.lineWidth = 4 * k; m.st.forEach((p) => { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0] * im.w, q[1] * im.h) : g.moveTo(q[0] * im.w, q[1] * im.h))); g.stroke(); }); if (!row) return; const b = hqBox(m), R = 21 * k; g.font = `700 ${25 * k}px "Hind Siliguri",sans-serif`; const tx = String(row.n), w = Math.max(R * 2, g.measureText(tx).width + 16 * k), x = Math.max(2, Math.min(im.w - w - 2, b[0] * im.w - w / 2)), y = Math.max(2, b[1] * im.h - R * 1.5); g.fillStyle = '#E11D1D'; g.beginPath(); g.roundRect(x, y, w, R * 2, R); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tx, x + w / 2, y + R + k); g.textAlign = 'left'; });
  }
  const hqBox = (m) => { let a = 9, b = 9, c = -9, d = -9; m.st.forEach((p) => p.forEach((q) => { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); })); return [a, b, c, d]; };
  const hqFlat = (im, w) => { const c = document.createElement('canvas'), f = Math.min(1, (w || 1600) / Math.max(im.w, im.h)); c.width = Math.round(im.w * f); c.height = Math.round(im.h * f); const g = c.getContext('2d'); g.scale(f, f); g.drawImage(im.im, 0, 0, im.w, im.h); hqBadge(g, im, Math.max(im.w, im.h) / 1100); return c; };
  function hqDraw() {
    const a = document.getElementById('hqimgs'), b = document.getElementById('hqrows'); if (!a) return;
    document.getElementById('hqmode').innerHTML = HQ.imgs.length ? `<div class="hqseg" style="margin-top:14px"><button class="${HQ.whole ? 'on' : ''}" aria-pressed="${HQ.whole}" onclick="__hq('whole',1)">${t('hqWhole')}</button><button class="${HQ.whole ? '' : 'on'}" aria-pressed="${!HQ.whole}" onclick="__hq('whole',0)">${t('hqPick')}</button></div><div class="muted" style="margin-top:8px">${t(HQ.whole ? 'hqWholeH' : 'hqPickH')}</div>` : '';
    a.innerHTML = HQ.imgs.map((m) => `<div class="hqim" onclick="__hq('mark','${m.id}')"><span></span><div class="hqcap"><b>${HQ.whole ? '✓ ' + t('hqWholeC') : m.marks.length ? num(m.marks.length) + t('hqMarked') : t('hqTapMark')}</b><button aria-label="${t('remove')}" onclick="event.stopPropagation();__hq('rmimg','${m.id}')">✕</button></div></div>`).join(''); a.querySelectorAll('.hqim span').forEach((e, i) => e.appendChild(hqFlat(HQ.imgs[i], 720)));
    const se = document.getElementById('hserr'); if (se) se.textContent = ''; const ha = document.getElementById('haimgs'); if (ha) ha.innerHTML = HQ.ans.map((d, i) => `<div style="background-image:url(${d.url})"><button onclick="__hq('rmans',${i})" aria-label="${t('remove')}">×</button></div>`).join('');
    const tot = qTot(HQ.rows);
    b.innerHTML = HQ.rows.length ? `<div class="hqh"><b>${num(HQ.rows.length)}${t('hqCount')}</b><span>${t('hsMax')}: <b>${num(tot)}</b></span></div>${HQ.rows.filter((r) => !r.cr).length > 1 ? `<div class="hqr" style="background:var(--soft);border-radius:14px;padding:8px 10px;border:0"><b class="sp">${t('hqEach')}</b><button class="hqs" aria-label="−" onclick="__hq('mall',-1)">−</button><b class="hqm">${num(HQ.def)}</b><button class="hqs" aria-label="+" onclick="__hq('mall',1)">+</button></div>` : ''}${HQ.rows.map((r) => `<div class="hqr"><input aria-label="${t('hqNo')}" value="${esc(r.n)}" onchange="__hq('n','${r.id}',this.value)"><button class="hqc ${r.cr ? 'on' : ''}" aria-pressed="${r.cr}" onclick="__hq('cr','${r.id}')">${t('hqCr')}</button>${r.cr ? `<span class="hqp">${CR.map(([k, m]) => k + ' ' + num(m)).join(' · ')}</span>` : `<button class="hqs" aria-label="−" onclick="__hq('m','${r.id}',-1)">−</button><b class="hqm">${num(r.m)}</b><button class="hqs" aria-label="+" onclick="__hq('m','${r.id}',1)">+</button>`}<button class="hqx" aria-label="${t('remove')}" onclick="__hq('rm','${r.id}')">✕</button></div>`).join('')}<div class="muted" style="margin-top:8px">${t('hqRowTip')}</div>` : HQ.imgs.length && HQ.kind === 'exam' ? `<label for="hsm">${t('hsMax')}</label><input id="hsm" type="number" inputmode="numeric" min="1" value="${HQ.max || ''}" placeholder="${t('hqMaxPh')}" oninput="__hq('max',this.value)">` : '';
  }
  function hqEditor(im) {
    const d = document.createElement('div'); d.className = 'hqed'; d.innerHTML = `<div class="hqt"><button data-e="undo">↶ ${t('hqUndo')}</button><b></b><button class="ok" data-e="ok">${t('hqOk')}</button></div><canvas></canvas><div class="hqf">${t('hqEdTip')}</div>`; document.body.appendChild(d); document.body.style.overflow = 'hidden';
    const c = d.querySelector('canvas'), g = c.getContext('2d'), P = new Map(); let z = 1, x = 0, y = 0, cw = 0, chh = 0, cur = null, pin = null; const k = Math.min(2.5, window.devicePixelRatio || 1);
    const fit = () => { const q = c.getBoundingClientRect(); cw = q.width; chh = q.height; c.width = cw * k; c.height = chh * k; z = Math.min(cw / im.w, chh / im.h); x = (cw - im.w * z) / 2; y = (chh - im.h * z) / 2; draw(); };
    const draw = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(k * z, 0, 0, k * z, k * x, k * y); g.drawImage(im.im, 0, 0, im.w, im.h); hqBadge(g, im, Math.max(0.8 / z, Math.max(im.w, im.h) / 1100)); if (cur) { g.strokeStyle = '#E11D1D'; g.lineWidth = 3.2 / z; g.beginPath(); cur.forEach((q, i) => (i ? g.lineTo(q[0] * im.w, q[1] * im.h) : g.moveTo(q[0] * im.w, q[1] * im.h))); g.stroke(); } d.querySelector('.hqt b').textContent = num(im.marks.length) + t('hqMarked'); };
    const at = (e) => { const q = c.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - q.left - x) / z / im.w)), Math.max(0, Math.min(1, (e.clientY - q.top - y) / z / im.h))]; };
    const two = () => { const q = [...P.values()]; return { x: (q[0][0] + q[1][0]) / 2, y: (q[0][1] + q[1][1]) / 2, d: Math.max(20, Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1])) }; };
    c.onpointerdown = (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); const q = c.getBoundingClientRect(); P.set(e.pointerId, [e.clientX - q.left, e.clientY - q.top]); if (P.size > 1) { cur = null; pin = two(); return draw(); } cur = [at(e)]; };
    c.onpointermove = (e) => { if (!P.has(e.pointerId)) return; const q = c.getBoundingClientRect(); P.set(e.pointerId, [e.clientX - q.left, e.clientY - q.top]); if (pin && P.size > 1) { const n = two(), mn = Math.min(cw / im.w, chh / im.h), nz = Math.max(mn, Math.min(mn * 8, z * n.d / pin.d)), f = nz / z; x = n.x - (pin.x - x) * f; y = n.y - (pin.y - y) * f; z = nz; const W = im.w * z, H = im.h * z; x = W < cw ? (cw - W) / 2 : Math.min(0, Math.max(cw - W, x)); y = H < chh ? (chh - H) / 2 : Math.min(0, Math.max(chh - H, y)); pin = n; return draw(); } if (cur) { cur.push(at(e)); draw(); } };
    c.onpointerup = c.onpointercancel = (e) => { P.delete(e.pointerId); if (pin) { if (!P.size) pin = null; return; } const s = cur; cur = null; if (s && e.type === 'pointerup') { const b = hqBox({ st: [s] }); if (Math.hypot((b[2] - b[0]) * im.w, (b[3] - b[1]) * im.h) * z > 22) { const hit = im.marks.find((m) => { const q = hqBox(m), ox = Math.min(q[2], b[2]) - Math.max(q[0], b[0]), oy = Math.min(q[3], b[3]) - Math.max(q[1], b[1]); return ox > 0 && oy > 0 && ox * oy > 0.4 * Math.min((q[2] - q[0]) * (q[3] - q[1]), (b[2] - b[0]) * (b[3] - b[1]) || 1); }); if (hit) hit.st.push(s); else im.marks.push({ st: [s], row: hqRow({ img: im.id }).id }); } } draw(); };
    const shut = () => { window.removeEventListener('resize', fit); window.removeEventListener('hashchange', shut); d.remove(); document.body.style.overflow = ''; hqDraw(); };
    d.onclick = (e) => { const b = e.target.closest('[data-e]'); if (!b) return; if (b.dataset.e === 'ok') return shut(); const m = im.marks[im.marks.length - 1]; if (!m) return; m.st.pop(); if (!m.st.length) { im.marks.pop(); HQ.rows = HQ.rows.filter((r) => r.id !== m.row); } draw(); };
    window.addEventListener('resize', fit); window.addEventListener('hashchange', shut); fit();
  }
  async function hqPdf(file, say, add, most) {
    const B = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/'; if (!window.pdfjsLib) await new Promise((ok, no) => { const e = document.createElement('script'); e.src = B + 'build/pdf.min.js'; e.onload = ok; e.onerror = () => no(new Error('net')); document.head.appendChild(e); });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = B + 'build/pdf.worker.min.js'; const pd = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: B + 'cmaps/', cMapPacked: true, standardFontDataUrl: B + 'standard_fonts/' }).promise; let a = 1, z = pd.numPages;
    if (most) z = Math.min(z, most); else if (z > 1) { const v = prompt(t('hqPages').replace('#', num(z)), num(1)); if (v == null) return; const m = bnNum(v).match(/(\d+)(?:\s*[-–]\s*(\d+))?/); if (!m) return; a = Math.max(1, Math.min(z, +m[1])); z = Math.max(a, Math.min(z, +(m[2] || m[1]), a + 7)); }
    for (let n = a; n <= z; n++) { say(n - a + 1, z - a + 1); const pg = await pd.getPage(n), v1 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 1600 / Math.max(v1.width, v1.height) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: g, viewport: v }).promise; await (add || hqAdd)(await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8))); }
  }
  window.__hq = async (a, b, v) => {
    const E = (x) => { const e = document.getElementById('hqerr'); if (e) e.textContent = x || ''; }, row = HQ.rows.find((r) => r.id === b);
    if (a === 'kind') { HQ.kind = b; document.querySelectorAll('#hqk button').forEach((e, i) => e.classList.toggle('on', (i === 1) === (b === 'exam'))); return hqDraw(); }
    if (a === 'max') { HQ.max = Math.max(0, Number(bnNum(b)) || 0); return; }
    if (a === 'mall') { HQ.def = Math.max(1, Math.min(100, HQ.def + b)); HQ.rows.forEach((q) => { if (!q.cr) q.m = HQ.def; }); return hqDraw(); }
    if (a === 'whole') { if (!b) { HQ.whole = false; hqDraw(); if (!HQ.rows.length) hqEditor(HQ.imgs[0]); return; } if (HQ.rows.length && !confirm(t('hqWholeQ'))) return; HQ.whole = true; HQ.rows = []; HQ.imgs.forEach((m) => { m.marks = []; }); return hqDraw(); }
    if (a === 'dueL') return hqDue();
    if (a === 'numbox') { const e = document.getElementById('hqnum'); e.style.display = e.style.display === 'none' ? '' : 'none'; if (!e.style.display) document.getElementById('hqref').focus(); return; }
    if (a === 'due') { const d = new Date(), i = document.getElementById('hsd'); if (b === 'n') { const c = HQ.nextCls(document.getElementById('hsb').value); if (!c) { alert(t('hqNoNext')); return; } i.value = hsLocal(new Date(c.starts_at)); } else { d.setDate(d.getDate() + b); d.setHours(21, 0, 0, 0); i.value = hsLocal(d); } return hqDue(); }
    if (a === 'files') { const fs = [...b.files]; b.value = ''; if (!fs.length) return; const first = HQ.imgs.length; E(t('loading')); try { for (const f of fs) { if (HQ.imgs.length >= 12) { alert(t('hqMaxImg')); break; } if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) await hqPdf(f, (i, n) => E(`PDF ${num(i)}/${num(n)}`)); else await hqAdd(await shrink(f, 1600)); } E(''); } catch (e) { console.warn(e); E(t('hqBad')); } hqDraw(); if (!HQ.whole && HQ.imgs.length === first + 1) hqEditor(HQ.imgs[first]); return; }
    if (a === 'ans') { const fs = [...b.files], e2 = document.getElementById('haerr'); b.value = ''; e2.textContent = t('loading'); const add = async (bl) => { if (HQ.ans.length < 8) HQ.ans.push({ blob: bl, url: URL.createObjectURL(bl) }); }; try { for (const f of fs) { if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) await hqPdf(f, () => {}, add); else await add(await shrink(f, 1600)); } e2.textContent = ''; } catch (x) { e2.textContent = t('hqBad'); } return hqDraw(); }
    if (a === 'rmans') { HQ.ans.splice(+b, 1); return hqDraw(); }
    if (a === 'mark' && HQ.whole) return;
    if (a === 'mark') return hqEditor(HQ.imgs.find((m) => m.id === b));
    if (a === 'rmimg') { const m = HQ.imgs.find((q) => q.id === b); if (m.marks.length && !confirm(t('hqRmImg'))) return; const ids = m.marks.map((q) => q.row); HQ.rows = HQ.rows.filter((r) => !ids.includes(r.id)); HQ.imgs = HQ.imgs.filter((q) => q !== m); URL.revokeObjectURL(m.url); return hqDraw(); }
    if (a === 'nums') { const i = document.getElementById('hqns'), out = []; bnNum(i.value).replace(/\s*[-–]\s*/g, '-').split(/[,;।\s]+/).map((x) => x.trim()).filter(Boolean).forEach((x) => { const m = x.match(/^(\d+)\s*[-–]\s*(\d+)$/); if (m && +m[2] >= +m[1] && +m[2] - +m[1] < 60) for (let n = +m[1]; n <= +m[2]; n++) out.push(num(n)); else out.push(x.replace(/\d/g, (d) => num(d))); }); const have = new Set(HQ.rows.map((r) => String(r.n))); out.filter((n) => !have.has(n) && have.add(n)).slice(0, 80).forEach((n) => hqRow({ n })); if (out.length) HQ.whole = false; if (!out.length) return E(t('hqNsPh')); E(''); i.value = ''; return hqDraw(); }
    if (!row) return;
    if (a === 'n') { row.n = v.trim().slice(0, 12) || row.n; return hqDraw(); }
    if (a === 'm') { const was = HQ.def; row.m = Math.max(1, Math.min(100, row.m + v)); if (HQ.rows.length === 1) HQ.def = row.m; return hqDraw(); }
    if (a === 'cr') { row.cr = !row.cr; row.m = row.cr ? 10 : HQ.def; return hqDraw(); }
    if (a === 'rm') { HQ.rows = HQ.rows.filter((r) => r !== row); HQ.imgs.forEach((m) => { m.marks = m.marks.filter((q) => q.row !== row.id); }); return hqDraw(); }
  };
  async function hsSave() {
    const g = (i) => { const e = document.getElementById(i); return e ? e.value : ''; }, er = (x) => { document.getElementById('hserr').textContent = x; }, bid = g('hsb'), due = g('hsd'); if (HQ.busy) return;
    if (!bid || !due) return er(t('hqNeedB')); if (!HQ.imgs.length && !HQ.rows.length) return er(t('hqNeedQ')); if (!HQ.whole && !HQ.rows.length) return er(t('hqNeedM')); if (HQ.kind === 'exam' && !HQ.rows.length && !(HQ.max > 0)) return er(t('hqNeedX')); if (new Date(due) < new Date()) return er(t('hqPast')); const dup = HQ.rows.map((r) => r.n).find((n, i, a) => a.indexOf(n) !== i); if (dup) return er(t('hqDup').replace('#', dup));
    const bb = HQ.batches.find((x) => x.id === bid), cs = document.getElementById('hsc'), chn = cs.value ? cs.options[cs.selectedIndex].text : '', ref = g('hqref').trim(), btn = document.getElementById('hssave'); HQ.busy = true; btn.disabled = true; er('');
    const id = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)), paths = [];
    try {
      for (let i = 0; i < HQ.imgs.length; i++) { btn.textContent = `${t('hqUp')} ${num(i + 1)}/${num(HQ.imgs.length)}`; const bl = await new Promise((ok) => hqFlat(HQ.imgs[i], 1600).toBlob(ok, 'image/jpeg', 0.8)), p = `${id}/${i + 1}.jpg`; const u = await sb.storage.from('questions').upload(p, bl, { upsert: true, contentType: 'image/jpeg' }); if (u.error) throw u.error; paths.push(p); }
      const whole = HQ.imgs.length && !HQ.rows.length, qs = HQ.rows.map((r) => ({ n: r.n, m: r.m, ...(r.cr ? { parts: CR.map(([k, m]) => ({ k, m })) } : {}), ...(r.img ? { img: HQ.imgs.findIndex((m) => m.id === r.img) + 1 } : {}) }));
      const title = g('hst').trim() || [ref || chn || (bb ? bb.subject : ''), qs.length ? num(qs.length) + t('hqTi') : whole ? t('hqWhole') : ''].filter(Boolean).join(' · ');
      const { error } = await sb.from('homeworks').insert({ id, batch_id: bid, title, subject: bb ? bb.subject : null, due_at: new Date(due).toISOString(), max_marks: qs.length ? qTot(qs) : Math.max(1, HQ.max || 10), kind: HQ.kind, chapter_id: cs.value || null, q_files: paths, questions: qs, q_ref: ref || null }); if (error) throw error;
      // the answers are worked out first; the teacher confirms them on the next page
      const kf = []; for (let i = 0; i < HQ.ans.length; i++) { const p = `keys/${id}/${Date.now()}_${i + 1}.jpg`, u = await sb.storage.from('questions').upload(p, HQ.ans[i].blob, { contentType: 'image/jpeg' }); if (!u.error) kf.push(p); }
      if (paths.length || kf.length) { const k = await sb.from('hw_keys').insert({ homework_id: id, files: kf, status: 'making' }); if (!k.error) ai({ do: 'key', hw: id }).catch(async () => { await sb.from('hw_keys').update({ status: 'none' }).eq('homework_id', id).eq('status', 'making'); }); }
      HQ.imgs.concat(HQ.ans).forEach((m) => URL.revokeObjectURL(m.url)); HQ = null; history.replaceState(null, '', '#/hws/o/' + id); return render();
    } catch (e) { console.warn(e); if (paths.length) sb.storage.from('questions').remove(paths); HQ.busy = false; btn.disabled = false; btn.textContent = t('hsSave'); er(/q_files|questions|bucket/i.test(e.message || '') ? t('hqSql') : (e.message || t('err'))); }
  }
  // the same question card for student and teacher
  const qCard = (h, open) => { const q = h.questions || [], f = h.q_files || []; if (!q.length && !f.length && !h.question_url) return ''; return `<div class="card"><h3 style="margin:0 0 6px">${t('hqQ')}</h3>${h.q_ref ? `<div style="font-weight:700">${esc(h.q_ref)}</div>` : ''}${!q.length && f.length ? `<div class="hqall"><b>${h.only ? `${t('hqOnly')}: ${h.only.map(esc).join(', ')}` : t('hqAll')}</b>${h.only ? '' : `<small>${t('hqAllS').replace('#', num(f.length))}</small>`}</div>` : ''}${q.length ? `<div class="hqtags">${q.map((x) => `<span><b>${esc(x.n)}</b>${x.parts ? x.parts.map((p) => p.k).join('') + ' ' : ''}<i>${num(x.m)}</i></span>`).join('')}</div>` : ''}${f.length ? `<div id="qpics" data-open="${open ? 1 : ''}">${f.map(() => '<div class="hqph"></div>').join('')}</div>` : ''}${h.question_url ? `<div style="margin-top:8px"><a href="${esc(h.question_url)}" target="_blank" rel="noopener">PDF</a></div>` : ''}</div>`; };
  const qUrls = {}; async function qPics(h) { const f = h.q_files || []; if (!f.length) return; if (!qUrls[h.id] || Date.now() - qUrls[h.id].at > 3e6) { const r = await sb.storage.from('questions').createSignedUrls(f, 3600); const u = ((r && r.data) || []).map((o) => o.signedUrl).filter(Boolean); if (!u.length) { const e0 = document.getElementById('qpics'); if (e0) e0.textContent = t('err'); return; } qUrls[h.id] = { at: Date.now(), u }; } const e = document.getElementById('qpics'); if (e) e.innerHTML = qUrls[h.id].u.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="${t('hqQ')}"></a>`).join(''); }
  // ================= AI checks the scripts, the teacher has the last word =================
  async function ai(body) {
    const { data: { session } } = await sb.auth.getSession(); let j = {}, st = 0;
    try { const r0 = await fetch(window.AMB.SUPABASE_URL + '/functions/v1/khata', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: window.AMB.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + (session ? session.access_token : '') }, body: JSON.stringify(body) }); st = r0.status; j = await r0.json().catch(() => ({})); } catch (e) { throw new Error(t('aiE_net')); }
    if (st >= 400 || j.error) throw new Error(aiErr(st === 404 && !j.error ? 'nofn' : j.error || j.message || st)); return j;
  }
  const aiErr = (e) => { const k = 'aiE_' + e; const v = t(k); return v === k || v === undefined ? `${t('err')} (${String(e).slice(0, 140)})` : v; };
  const ST = { ok: ['rvOk', '#12805C'], small: ['rvSmall', '#B45309'], wrong: ['rvWrong', '#C62828'], formula: ['rvForm', '#C62828'], none: ['rvNone', '#6B7280'], part: ['rvPart', '#B45309'], unclear: ['rvUnc', '#7C3AED'] };
  const redoQs = (f) => (f.q || []).filter((z) => z.p.some((p) => ['wrong', 'formula', 'none'].includes(p.st))).map((z) => z.n);
  // homework: % of the work that was done. exam: % of the marks
  function rvTotal(x, exam) { const q = x.q || [], did = q.map((z) => z.p.filter((p) => p.st !== 'none').length / (z.p.length || 1)), N = q.filter((z) => z.p.every((p) => p.st === 'none')), W = q.filter((z) => z.p.some((p) => p.st === 'wrong' || p.st === 'formula')), R = q.filter((z) => z.p.every((p) => ['ok', 'small', 'part'].includes(p.st))); x.max = q.reduce((a, z) => a + +z.m, 0); x.got = q.reduce((a, z) => a + z.p.reduce((m, p) => m + +p.got, 0), 0); x.pct = Math.round(exam ? (x.got * 100) / (x.max || 1) : (did.reduce((a, b) => a + b, 0) * 100) / (did.length || 1)); x.n = q.length; x.done = q.length - N.length; x.right = R.length; x.wrong = W.map((z) => z.n); x.none = N.map((z) => z.n); x.half = q.filter((z) => !N.includes(z) && !W.includes(z) && !R.includes(z)).map((z) => z.n); x.need = q.some((z) => z.p.some((p) => p.st === 'unclear')); return x; }
  // where the red note goes: under a line, beside a circle
  const mkPos = (m) => { const b = m.box && m.box.length === 4 ? m.box : null; if (!b) return null; if (m.k === 'circle' && b[2] < 700) return [b[2] + 12, (b[1] + b[3]) / 2 - 14]; return [Math.min(b[0], 720), b[3] + 6]; };
  const pgMarks = (ms, edit) => `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none">${ms.map((m) => { const b = m.box; if (!b || b.length !== 4) return ''; return m.k === 'circle' ? `<ellipse cx="${(b[0] + b[2]) / 2}" cy="${(b[1] + b[3]) / 2}" rx="${(b[2] - b[0]) / 2 + 8}" ry="${(b[3] - b[1]) / 2 + 6}"/>` : m.k === 'text' ? '' : `<path d="M${b[0]} ${b[3]}H${b[2]}"/>`; }).join('')}</svg>${ms.map((m) => { const p = mkPos(m); return p && m.t ? `<span class="kt" style="left:${p[0] / 10}%;top:${p[1] / 10}%;max-width:${(1000 - p[0]) / 10}%">${esc(m.t)}</span>` : ''; }).join('')}${edit ? ms.map((m) => { const b = m.box; return b && b.length === 4 ? `<b class="kh ${edit.sel === m ? 'on' : ''}" data-i="${edit.all.indexOf(m)}" style="left:${b[0] / 10 - 1}%;top:${b[1] / 10 - 1}%;width:${(b[2] - b[0]) / 10 + 2}%;height:${Math.max(3.4, (b[3] - b[1]) / 10 + 2)}%"></b>` : ''; }).join('') : ''}`;
  const loose = (ms) => { const l = ms.filter((m) => !(m.box && m.box.length === 4) && m.t); return l.length ? `<div class="kl">${l.map((m) => `${esc(m.n || '')}: ${esc(m.t)}`).join('<br>')}</div>` : ''; };
  async function signed(bucket, paths) { const o = []; for (let i = 0; i < paths.length; i += 50) { const x = await sb.storage.from(bucket).createSignedUrls(paths.slice(i, i + 50), 3600); ((x && x.data) || []).forEach((q) => o.push(q.signedUrl || '')); } return o; }
  let hsT = 0;
  async function hsDetail(id, quiet) {
    clearTimeout(hsT); const { data: h } = await sb.from('homeworks').select('*').eq('id', id).maybeSingle(); if (!h) return hsGo(hsFrom); const exam = h.kind === 'exam';
    const load = () => Promise.all([sb.from('submissions').select('*').eq('homework_id', id), sb.from('hw_keys').select('*').eq('homework_id', id).maybeSingle(), sb.from('ai_checks').select('*').eq('homework_id', id).order('created_at', { ascending: false }).limit(500), sb.from('exam_holds').select('*').eq('homework_id', id), sb.from('recheck_asks').select('*').eq('homework_id', id), sb.from('redos').select('*').eq('homework_id', id), sb.from('homeworks').select('mode,res_at').eq('id', id).maybeSingle(), sb.from('ai_settings').select('auto_publish').eq('id', 1).maybeSingle()]);
    const [bq, eq, got0] = await Promise.all([sb.from('batches').select('name,subject,class_level').eq('id', h.batch_id).maybeSingle(), sb.from('enrollments').select('student_id').eq('batch_id', h.batch_id).eq('status', 'approved'), load()]);
    const sids = (eq.data || []).map((e) => e.student_id), { data: pr } = sids.length ? await sb.from('profiles').select('id,full_name,student_code,photo_url').in('id', sids) : { data: [] };
    const studs = (pr || []).slice().sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '', 'bn')), late = new Date(h.due_at) < new Date(), B = bq.data || {}; let subs = {}, key = null, chk = {}, noSql = false, msg = '', rev = null, asks = {}, redo = {}, dflt = false;
    const take = ([a, k, c, hd, ak, rd, hx, st]) => { const H = Object.fromEntries((hd.data || []).map((x) => [x.submission_id, x])); subs = Object.fromEntries((a.data || []).map((x) => [x.student_id, { ...x, hold: H[x.id] || null }])); asks = {}; (ak.data || []).filter((x) => x.status === 'open').forEach((x) => { (asks[x.submission_id] = asks[x.submission_id] || []).push(x); }); redo = Object.fromEntries((rd.data || []).map((x) => [x.submission_id, x])); if (hx.data) { h.mode = hx.data.mode; h.res_at = hx.data.res_at; } dflt = !!(st.data && st.data.auto_publish); noSql = !!(k.error || c.error || hd.error); key = k.data; chk = {}; (c.data || []).forEach((x) => { (chk[x.submission_id] = chk[x.submission_id] || []).push(x); }); }; take(got0);
    const mainChk = (x) => (x ? (chk[x.id] || []).find((c) => !c.trial && !c.redo && JSON.stringify(c.pages) === JSON.stringify(x.pages.length ? x.pages : c.pages)) : null);
    const busy = () => (key && key.status === 'making') || Object.values(chk).some((l) => l.some((c) => c.status === 'queued')); let nt = 0;
    const poll = () => { clearTimeout(hsT); if (!busy()) return; hsT = setTimeout(async () => { if (hsView !== id || !location.hash.startsWith('#/hws')) return; if (++nt % 4 === 1) ai({ do: 'tick' }).catch(() => {}); take(await load()); if (!rev && !document.querySelector('.rvw')) draw(); poll(); }, 5000); };
    const isAuto = () => (h.mode ? h.mode === 'auto' : dflt), isOk = (x) => x.status === 'published' || !!x.hold, mk = (x) => (x.hold ? +x.hold.got : x.status === 'published' && x.marks != null ? +x.marks : null);
    const modeBar = () => `<div class="mseg"><small>${t('mdT')}</small><div class="hqseg"><button class="${isAuto() ? '' : 'on'}" aria-pressed="${!isAuto()}" onclick="__hsd('mode','teacher')">${t('mdTeach')}</button><button class="${isAuto() ? 'on' : ''}" aria-pressed="${isAuto()}" onclick="__hsd('mode','auto')">${t('mdAuto')}</button></div><div class="muted">${t(isAuto() ? (exam ? 'mdAutoHx' : 'mdAutoH') : exam ? 'mdTeachHx' : 'mdTeachH')}</div></div>`;
    // exam: how many are ready, who is left, the full list with positions
    const exCard = () => { if (!exam || noSql) return ''; const l = Object.values(subs), ok = l.filter(isOk), left = l.filter((x) => !isOk(x)), ms = ok.map(mk).filter((v) => v != null), nm = (x) => esc((studs.find((s) => s.id === x.student_id) || { full_name: '?' }).full_name); if (!l.length) return '';
      const st = ms.length ? `<div class="exs"><div><b>${num(Math.max(...ms))}</b>${t('exTop')}</div><div><b>${num((Math.round((ms.reduce((a, b) => a + b, 0) * 10) / ms.length) / 10))}</b>${t('exAvg')}</div><div><b>${num(l.length)}</b>${t('exGave')}</div><div><b>${num(studs.filter((s) => !subs[s.id]).length)}</b>${t('exAbs')}</div></div>` : '';
      const who = left.length ? `<div>${t('exLeft').replace('#', num(left.length))}: <b>${left.slice(0, 4).map(nm).join(', ')}${left.length > 4 ? ' …' : ''}</b></div>` : '';
      return `<div class="card"><h3 style="margin:0 0 6px">${t('exT')}</h3>${h.res_at ? `<div style="color:#12805C;font-weight:700">✓ ${t('exSent')} · ${fmt(h.res_at)}</div>` : `<div><b>${t('exDone').replace('#', num(l.length)).replace('@', num(ok.length))}</b></div>`}${who}${st}${h.res_at ? `<div class="muted">${t('exFinal')}</div>` : !late ? `<div class="muted">${t('exDue')}</div>` : ok.length ? (left.length ? `<button class="btn ghost" style="margin-top:10px" onclick="__hsd('rel')">${t('exRel').replace('#', num(ok.length))}</button>` : `<button class="btn" style="margin-top:10px" onclick="__hsd('rel')">${t('exRelAll')}</button>`) : ''}</div>`; };
    const keyCard = () => { if (noSql) return `<div class="card"><b>${t('aiT')}</b><div class="muted">${t('aiE_sql')}</div></div>`; const k = key || { status: 'none', items: [], files: [] }; let b = ''; const edit = `<button class="btn ghost" onclick="__hsd('key')">${t(k.status === 'approved' ? 'kyView' : 'kyCheck')} (${num((k.items || []).length)})</button>`;
      if (k.status === 'making') b = `<div class="muted">⏳ ${t('kyMaking')}</div>`; else if (k.status === 'ready') b = `<div style="margin-bottom:8px">${t('kyReady')}</div>${edit}`; else if (k.status === 'approved') b = edit; else b = `${k.error ? `<div class="err">${esc(k.error === 'noq' ? t('kyNoq') : aiErr(k.error))}</div>` : ''}<button class="btn ghost" onclick="__hsd('mk')">${t('kyMake')}</button>`;
      const l = Object.values(subs), todo = l.filter((x) => !isOk(x) && !(mainChk(x) && ['queued', 'done'].includes(mainChk(x).status))), run = l.filter((x) => mainChk(x) && mainChk(x).status === 'queued'), rd = l.filter((x) => !isOk(x) && mainChk(x) && mainChk(x).status === 'done'), good = rd.filter((x) => !mainChk(x).need);
      const c = k.status !== 'approved' ? '' : `<div class="aic">${run.length ? `<div>⏳ ${num(run.length)} ${t('aiRun')}${run.some((x) => mainChk(x).batch) ? ' · ' + t('aiBatchW') : ''}</div>` : ''}${todo.length ? `<button class="btn" onclick="__hsd('go')">✦ ${t('aiGo').replace('#', num(todo.length))}</button>` : ''}${good.length > 1 ? `<button class="btn ghost" onclick="__hsd('pubAll')">${t(exam ? 'aiOkAll' : 'aiPubAll').replace('#', num(good.length))}</button>` : ''}${!todo.length && !run.length && !rd.length && !l.length ? `<div class="muted">${t('aiWait')}</div>` : ''}</div>`;
      return `<div class="card"><div class="row"><h3 class="sp" style="margin:0">${t('aiT')}</h3><button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit" onclick="__hs('rules')">${t('ruT')}</button></div><div class="muted" style="margin:4px 0 10px">${k.status === 'approved' ? (late ? '' : t('aiAuto')) : t('kyWhy')}</div>${b}${c}${modeBar()}<div class="err" role="status">${esc(msg)}</div></div>`; };
    const draw = () => {
      const pos = (v) => 1 + Object.values(subs).filter((z) => mk(z) != null && mk(z) > v).length, order = exam && Object.values(subs).some((z) => mk(z) != null) ? studs.slice().sort((a, b) => { const f = (q) => (!subs[q.id] ? -2 : mk(subs[q.id]) == null ? -1 : mk(subs[q.id])); return f(b) - f(a); }) : studs;
      const rows = order.map((s) => { const x = subs[s.id], c = mainChk(x), v = x && exam ? mk(x) : null, ak = x ? asks[x.id] || [] : [], rd = x ? redo[x.id] : null; let p = ''; if (!x) p = late ? pill('p-bad', exam ? 'exAbs' : 'hsNotSub') : pill('p-warn', 'hsNotSub'); else if (x.hold) p = `<span class="pill p-ok" style="opacity:.75">✓ ${num(x.hold.got)}/${num(x.hold.result.max)}</span>`; else if (x.status === 'published') p = `<span class="pill p-ok">✓ ${exam && x.marks != null ? num(x.marks) + '/' + num(h.max_marks) : num(String(x.completion == null ? '' : x.completion)) + '%'}</span>`; else if (c && c.status === 'queued') p = `<span class="pill p-blue">⏳ ${t('aiNow')}</span>`; else if (c && c.status === 'done') p = `<span class="pill ${c.need ? 'p-bad' : 'p-warn'}">${c.need ? t('rvLook') : t('rvReady') + ' ' + (exam ? num(c.result.got) : num(c.result.pct) + '%')}</span>`; else if (c && c.status === 'failed') p = pill('p-bad', 'aiFail'); else p = pill('p-blue', 'hsSubmitted');
        return `<div class="card row" ${x ? `role="button" tabindex="0" onclick="__hsd('rev','${s.id}')" style="cursor:pointer"` : ''}>${v != null ? `<b class="ppos">${posT(pos(v))}</b>` : ''}${avatar(s, 40)}<div class="sp" style="margin-left:10px;min-width:0"><b>${esc(s.full_name)}</b><div class="muted">${esc(s.student_code || '')}${x ? ' · ' + num((x.pages.length || (c && c.pages.length) || 0)) + ' ' + t('pgW') : ''}</div>${ak.length ? `<span class="pill p-bad">↻ ${t('akN')}: ${ak.map((q) => esc(q.n)).join(', ')}</span>` : ''}${rd ? `<button class="pill ${rd.status === 'done' ? 'p-ok' : 'p-warn'} rdb" onclick="event.stopPropagation();__hsd('redo','${s.id}')">↻ ${t('rdN')}${rd.result ? ' ' + num(rd.result.right) + '/' + num(rd.result.n) : ''}${rd.status === 'done' ? ' ✓' : ''}</button>` : ''}</div>${p}</div>`; }).join('');
      $app.innerHTML = top(h.title, `${esc(hsB(B))} · ${dueT(h.due_at)}`, hsFrom) + `<main>${keyCard()}${exCard()}${qCard(h)}${rows || `<div class="muted">${t('lvNoStud')}</div>`}<button class="btn ghost" style="margin-top:14px;color:#B42318" onclick="__hs('del','${id}')">${t('hsDelConfirm')}</button></main>${tabs('hws')}`; qPics(h);
    };
    const again = async () => { take(await load()); draw(); poll(); };
    const pubRow = async (x, rs, c) => { const clean = JSON.parse(JSON.stringify(rs)); const o = clean.o; delete clean.o; const flat = clean.q.flatMap((z) => z.p.map((p) => p.st)), agree = o && o.length === flat.length ? flat.filter((v, i) => v === o[i]).length / (flat.length || 1) : 1; const { error } = exam ? await sb.rpc('exam_put', { sid: x.id, res: clean, is_ai: !!c }) : await sb.from('submissions').update({ feedback: clean, completion: clean.pct, marks: clean.got, status: 'published', ai_checked: !!c, checked_at: new Date().toISOString(), checked_by: me.id }).eq('id', x.id); if (error) throw error; if ((asks[x.id] || []).length) await sb.from('recheck_asks').update({ status: 'done', done_at: new Date().toISOString() }).eq('submission_id', x.id).eq('status', 'open'); if (c) await sb.from('ai_checks').update({ agree, result: rs }).eq('id', c.id); };
    window.__hsd = async (a, b) => {
      msg = ''; try {
        if (a === 'mk') { const r0 = await sb.from('hw_keys').upsert({ homework_id: id, files: (key && key.files) || [], status: 'making', error: null }); if (r0.error) throw r0.error; key = { ...(key || { items: [], files: [] }), status: 'making', error: null }; draw(); try { await ai({ do: 'key', hw: id }); } catch (e) { await sb.from('hw_keys').update({ status: 'failed', error: null }).eq('homework_id', id); await again(); throw e; } return poll(); }
        if (a === 'key') return keyEditor(h, key, again);
        if (a === 'go') { const r0 = await ai({ do: 'check', hw: id }); if (!r0.n) msg = t('aiNone'); return again(); }
        if (a === 'mode') { if ((b === 'auto') === isAuto() && h.mode) return; if (b === 'auto' && !confirm(t(exam ? 'mdAskX' : 'mdAsk'))) return; const r0 = await sb.from('homeworks').update({ mode: b }).eq('id', id); if (r0.error) throw r0.error; h.mode = b; if (b !== 'auto') return draw(); for (const x of Object.values(subs).filter((z) => !isOk(z) && mainChk(z) && mainChk(z).status === 'done' && !mainChk(z).need)) await pubRow(x, mainChk(x).result, mainChk(x)); if (exam && late) await sb.rpc('exam_release', { hw: id, forced: false }); return again(); }
        if (a === 'rel') { const left = Object.values(subs).filter((x) => !isOk(x)).length; if (!confirm(left ? t('exRelAsk').replace('#', num(left)) : t('exRelAsk2'))) return; const r0 = await sb.rpc('exam_release', { hw: id, forced: true }); if (r0.error) throw r0.error; return again(); }
        if (a === 'redo') { const x = subs[b], rd = redo[x.id], hh = { ...h, questions: (h.questions || []).filter((q) => rd.qs.includes(q.n)) }, cs = () => (chk[x.id] || []).filter((c) => c.redo); rev = b; await reviewer({ h: hh, exam: false, B, redo: true, stu: studs.find((s) => s.id === b), sub: { id: x.id, pages: rd.pages, status: rd.status === 'done' ? 'published' : 'submitted', feedback: rd.result }, list: () => [], main: () => cs()[0] || null, reload: async () => { take(await load()); }, pub: async (_, rs) => { const cl = JSON.parse(JSON.stringify(rs)); delete cl.o; const r0 = await sb.from('redos').update({ result: cl, status: 'done', done_at: new Date().toISOString() }).eq('submission_id', x.id); if (r0.error) throw r0.error; }, shut: () => { rev = null; draw(); poll(); } }); return; }
        if (a === 'pubAll') { const l = Object.values(subs).filter((x) => !isOk(x) && mainChk(x) && mainChk(x).status === 'done' && !mainChk(x).need); if (!confirm(t(exam ? 'aiOkAsk' : 'aiPubAsk').replace('#', num(l.length)))) return; for (const x of l) await pubRow(x, mainChk(x).result, mainChk(x)); return again(); }
        if (a === 'rev') { rev = b; await reviewer({ h, exam, B, stu: studs.find((s) => s.id === b), sub: subs[b], asks: () => asks[subs[b].id] || [], list: () => (chk[subs[b].id] || []).filter((q) => !q.redo), main: () => mainChk(subs[b]), reload: async () => { take(await load()); }, pub: pubRow, shut: () => { rev = null; draw(); poll(); } }); }
      } catch (e) { msg = e.message || t('err'); draw(); }
    };
    draw(); poll();
  }
  const sheet = (html, cls) => { const d = document.createElement('div'); d.className = 'rvw ' + (cls || ''); d.innerHTML = html; document.body.appendChild(d); document.body.style.overflow = 'hidden'; d.shut = () => { window.removeEventListener('hashchange', d.shut); d.remove(); if (!document.querySelector('.rvw')) document.body.style.overflow = ''; }; window.addEventListener('hashchange', d.shut); return d; };
  const grow = (d) => d.querySelectorAll('textarea').forEach((e) => { const f = () => { e.style.height = 'auto'; e.style.height = e.scrollHeight + 2 + 'px'; }; e.oninput = f; f(); });
  function keyEditor(h, key, done) {
    let l = JSON.parse(JSON.stringify(key.items || [])); const same = (a, b) => bnNum(a).trim() === bnNum(b).trim(); (h.questions || []).forEach((q) => (q.parts || [{ k: '' }]).forEach((p) => { if (!l.some((z) => same(z.n, q.n) && (!p.k || z.part === p.k))) l.push({ n: q.n, part: p.k || '', q: '', ans: '', f: '', fig: '', sure: false }); })); const d = sheet(''); const val = () => d.querySelectorAll('[data-k]').forEach((e) => { l[+e.dataset.i][e.dataset.k] = e.value; });
    const paint = () => { d.innerHTML = `<div class="rvt"><b>${t('kyT')}</b><button data-x="x" aria-label="${t('remove')}">✕</button></div><div class="rvb"><p class="muted">${t('kyHelp')}</p>${l.map((q, i) => `<div class="card ${q.sure === false ? 'kyu' : ''}"><div class="row"><b class="sp">${esc(q.n)}${q.part ? ' ' + esc(q.part) : ''}</b>${q.sure === false ? `<span class="pill p-warn">${t('kyUnsure')}</span>` : ''}<button class="hqx" data-x="rm" data-i="${i}" aria-label="${t('remove')}">✕</button></div>${[['q', 'hqQ'], ['ans', 'kyAns'], ['f', 'kyForm'], ['fig', 'kyFig']].map(([k, n]) => (k === 'fig' && !q.fig && !/জ্যামিতি|প্রমাণ|ত্রিভুজ|বৃত্ত|কোণ|আঁক/.test(q.q) ? '' : `<label>${t(n)}</label><textarea rows="1" data-k="${k}" data-i="${i}">${esc(q[k] || '')}</textarea>`)).join('')}</div>`).join('')}<button class="btn ghost" data-x="add">+ ${t('hqNo')}</button><button class="btn ghost" data-x="re" style="margin-top:8px">${t('kyRe')}</button></div><div class="rvf"><div class="err" role="alert"></div><button class="btn" data-x="ok">${t('kyOk')}</button></div>`; grow(d); }; paint();
    d.onclick = async (e) => { const b = e.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x; val(); if (x === 'x') return d.shut(); if (x === 'rm') { l.splice(+b.dataset.i, 1); return paint(); } if (x === 'add') { const n = prompt(t('hqNo')); if (n) { l.push({ n: num(bnNum(n)), part: '', q: '', ans: '', f: '', fig: '', sure: true }); paint(); } return; } if (x === 're') { if (!confirm(t('kyReAsk'))) return; d.shut(); return window.__hsd('mk'); }
      const er = d.querySelector('.err'); if (!l.length || l.some((q) => !String(q.ans || '').trim())) { er.textContent = t('kyNeed'); return; } b.disabled = true; const { error } = await sb.from('hw_keys').update({ items: l.map((q) => ({ ...q, sure: true })), status: 'approved', error: null, approved_by: me.id, updated_at: new Date().toISOString() }).eq('homework_id', h.id); if (error) { er.textContent = error.message; b.disabled = false; return; } d.shut(); done(); };
  }
  async function reviewer(c) {
    const d = sheet(`<div class="rvb"><p>${t('loading')}</p></div>`), blank = () => rvTotal({ v: 2, marks: [], q: (c.h.questions || []).map((q) => ({ n: q.n, m: q.m, p: (q.parts || [{ k: '', m: q.m }]).map((p) => ({ k: p.k, m: p.m, st: 'none', got: 0, w: '' })) })) }, c.exam);
    let cur = c.main(), x = null, sel = null, tool = '', show = 'm', urls = [], dirty = false; const pick = () => { const r0 = c.sub.hold && !(cur && cur.trial) ? c.sub.hold.result : c.sub.status === 'published' && c.sub.feedback && c.sub.feedback.v === 2 && !(cur && cur.trial) ? c.sub.feedback : cur && cur.status === 'done' ? cur.result : null; x = r0 ? JSON.parse(JSON.stringify(r0)) : blank(); if (!x.o) x.o = x.q.flatMap((z) => z.p.map((p) => p.st)); show = x.marks.length && c.sub.pages.length > 6 ? 'm' : 'all'; sel = null; dirty = false; }; pick();
    if (c.sub.pages.length) urls = await signed('scripts', c.sub.pages); const exitW = () => { if (dirty && !confirm(t('rvLose'))) return false; return true; };
    const stOpts = (v) => Object.keys(ST).filter((k) => c.exam || !['small', 'part'].includes(k) || v === k).map((k) => `<option value="${k}" ${v === k ? 'selected' : ''}>${t(ST[k][0])}</option>`).join('');
    const head = () => `<div class="rvsum"><div><b>${c.exam ? num(x.got) + '/' + num(x.max) : num(x.pct) + '%'}</b><small>${c.exam ? num(x.pct) + '%' : t('rsDid')}</small></div><div>${c.exam || !x.n ? '' : `<span>${t('rsCount').replace('#', num(x.n)).replace('@', num(x.done)).replace('~', num(x.right))}</span>`}<span>${t('rvWrongN')}: <b>${x.wrong.map(esc).join(', ') || '–'}</b></span><span>${t('rvNoneN')}: <b>${x.none.map(esc).join(', ') || '–'}</b></span></div></div>`;
    const qrow = (z, i) => z.p.map((p, k) => `<div class="rvq"><b>${esc(z.n)}${p.k ? ' ' + esc(p.k) : ''}</b><select data-s="${i},${k}" aria-label="${esc(z.n)}" style="color:${ST[p.st][1]}">${stOpts(p.st)}</select>${c.exam ? `<button class="hqs" data-g="${i},${k},-1" aria-label="−">−</button><b class="hqm">${num(p.got)}</b><button class="hqs" data-g="${i},${k},1" aria-label="+">+</button>` : `<i>${esc(p.w || '')}</i>`}</div>${c.exam && p.w ? `<div class="rvw2">${esc(p.w)}</div>` : ''}`).join('');
    const page = (u, i) => { const ms = x.marks.filter((m) => m.page === i + 1); if (show === 'm' && !ms.length) return ''; return `<div class="kpn">${t('pgW1')} ${num(i + 1)}</div><div class="kp" data-p="${i + 1}"><img src="${esc(u)}" loading="lazy" alt="${t('pgW1')} ${i + 1}">${pgMarks(ms, { sel, all: x.marks })}</div>${loose(ms)}`; };
    const paint = () => { const y = d.querySelector('.rvb') ? d.querySelector('.rvb').scrollTop : 0, l = c.list(), m = c.main(); d.innerHTML = `<div class="rvt"><b>${esc(c.stu.full_name)}</b><button data-x="x" aria-label="✕">✕</button></div><div class="rvb">
      ${l.length > 1 ? `<div class="hqchips">${l.filter((q) => q.status !== 'queued').map((q) => `<button data-c="${q.id}" class="${cur && cur.id === q.id ? 'on' : ''}">${esc(String(q.model).split('/').pop())}${q.result ? ' ' + num(q.result.pct) + '%' : ' ✕'} · ${num((q.cost * 123 * 100).toFixed(1))} ${t('poisa')}</button>`).join('')}</div>` : ''}
      ${c.asks && c.asks().length ? `<div class="card" style="border-color:#E11D1D;margin:0 0 10px"><b>↻ ${t('akAsk')}: ${c.asks().map((q) => esc(q.n)).join(', ')}</b><div class="muted">${t('akHelp')}</div></div>` : ''}${c.redo ? `<div class="muted" style="margin-bottom:8px">${t('rdStaff')}</div>` : ''}${m && m.status === 'failed' ? `<div class="err">${t('aiFail')}: ${esc(aiErr(m.error))}</div>` : ''}${m && m.status === 'queued' ? `<div class="muted">⏳ ${t('aiNow')}</div>` : ''}
      ${x.q.length ? head() + `<div class="card" style="padding:6px 12px">${x.q.map(qrow).join('')}</div>` : `<div class="muted">${t(c.exam ? 'rvNoQx' : 'rvNoQ')}</div>${c.exam ? `<div style="display:flex;gap:8px;margin-top:8px"><input id="rvm" type="number" inputmode="decimal" min="0" max="${c.h.max_marks}" value="${x.got || ''}" aria-label="${t('marks')}" style="flex:1;min-width:0"><span style="align-self:center;font-weight:700">/ ${num(c.h.max_marks)}</span><button class="btn" data-v="x" style="width:auto;margin:0;padding:0 18px">${t('rvOkX')}</button></div>` : ''}<div class="rvp">${(c.exam ? [] : [100, 80, 50, 0]).map((v) => `<button class="btn ghost" data-v="${v}">${num(v)}%</button>`).join('')}</div>`}
      <div class="rvbtn">${cur && cur.status === 'done' && !c.redo ? `<button class="btn ghost" data-x="rule">💬 ${t('ruGive')}</button>` : ''}<button class="btn ghost" data-x="again">✦ ${t(m ? 'rvAgain' : 'rvAi')}</button>${me.role === 'admin' && !c.redo ? `<button class="btn ghost" data-x="trial">⚖ ${t('rvOther')}</button>` : ''}${c.redo || (c.exam && c.h.res_at) ? '' : `<button class="btn ghost" data-x="back">↩ ${t('rvBack')}</button>`}</div>
      ${urls.length ? `<div class="row" style="margin:14px 0 4px"><b class="sp">${t('pages')}</b>${c.sub.pages.length > 1 && x.marks.length ? `<button class="pill p-blue" style="border:0;font-family:inherit;cursor:pointer" data-x="show">${show === 'm' ? t('rvAll').replace('#', num(urls.length)) : t('rvMk')}</button>` : ''}</div>${urls.map(page).join('') || ''}` : `<div class="muted" style="margin-top:14px">${t('rvGone')}</div>`}<div style="height:20px"></div></div>
      <div class="rvf">${urls.length ? `<div class="rvtool">${(sel ? [] : [['circle', '◯', 'rvCir'], ['line', '＿', 'rvLin'], ['text', 'অ', 'rvTxt']]).map(([k, i, n]) => `<button data-t="${k}" class="${tool === k ? 'on' : ''}" aria-pressed="${tool === k}"><b>${i}</b>${t(n)}</button>`).join('')}${sel ? `<button data-x="edit">✎ ${t('rvEd')}</button><button data-x="del" style="color:#B42318">🗑 ${t('remove')}</button>` : ''}</div>` : ''}<div class="err" role="alert"></div>${x.q.length ? `<button class="btn" data-x="pub">${t(c.sub.status === 'published' ? 'rvPub2' : c.exam ? 'rvOkX' : 'rvPub')}</button>` : ''}</div>`; d.querySelector('.rvb').scrollTop = y; drag(); };
    const er = (m) => { const e = d.querySelector('.rvf .err'); if (e) e.textContent = m || ''; };
    const drag = () => d.querySelectorAll('.kp').forEach((el) => { const pn = +el.dataset.p, at = (e) => { const r0 = el.getBoundingClientRect(); return [((e.clientX - r0.left) / r0.width) * 1000, ((e.clientY - r0.top) / r0.height) * 1000]; }; let g = null; el.style.touchAction = tool ? 'none' : '';
      const draw2 = () => { const im = el.querySelector('img'); el.querySelectorAll('svg,span,b').forEach((q) => q.remove()); im.insertAdjacentHTML('afterend', pgMarks(x.marks.filter((m) => m.page === pn), { sel, all: x.marks })); };
      el.onpointerdown = (e) => { const q = at(e), hit = e.target.closest('.kh'); if (tool) { e.preventDefault(); el.setPointerCapture(e.pointerId); const m = { page: pn, k: tool, box: tool === 'text' ? [q[0], q[1], q[0] + 60, q[1] + 2] : [q[0], q[1], q[0], q[1]], t: '', n: '' }; x.marks.push(m); g = { m, q, mk: 1 }; return; } if (hit) { const m = x.marks[+hit.dataset.i]; if (sel === m) { e.preventDefault(); el.setPointerCapture(e.pointerId); g = { m, q, b: m.box.slice() }; } else { sel = m; paint(); } return; } if (sel) { sel = null; paint(); } };
      el.onpointermove = (e) => { if (!g) return; const q = at(e); if (g.mk) { if (tool !== 'text') g.m.box = [Math.min(g.q[0], q[0]), Math.min(g.q[1], q[1]), Math.max(g.q[0], q[0]), Math.max(g.q[1], q[1])]; } else { const dx = q[0] - g.q[0], dy = q[1] - g.q[1]; g.m.box = [g.b[0] + dx, g.b[1] + dy, g.b[2] + dx, g.b[3] + dy]; } dirty = true; draw2(); };
      el.onpointerup = () => { if (!g) return; const m = g.m, mk = g.mk; g = null; if (mk) { if (tool === 'circle' && m.box[2] - m.box[0] < 20) m.box = [m.box[0] - 60, m.box[1] - 25, m.box[0] + 60, m.box[1] + 25]; if (tool === 'line' && m.box[2] - m.box[0] < 20) m.box[2] = m.box[0] + 160; m.box = m.box.map((v) => Math.round(Math.max(0, Math.min(1000, v)))); const v = prompt(t('rvWhat'), ''); m.t = (v || '').trim().slice(0, 60); if (m.k === 'text' && !m.t) x.marks.pop(); else sel = m; tool = ''; dirty = true; } else m.box = m.box.map((v) => Math.round(v)); paint(); }; el.onpointercancel = () => { g = null; }; });
    d.onchange = (e) => { const q = e.target.dataset.s; if (!q) return; const [i, k] = q.split(',').map(Number), p = x.q[i].p[k]; p.st = e.target.value; p.got = p.st === 'ok' ? +p.m : p.st === 'small' ? Math.max(0, +p.m - 1) : p.st === 'part' ? +p.m / 2 : 0; p.w = { wrong: t('rvW1'), formula: t('rvForm') }[p.st] || ''; rvTotal(x, c.exam); dirty = true; paint(); };
    d.onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; const q = b.dataset; try {
      if (q.g) { const [i, k, v] = q.g.split(',').map(Number), p = x.q[i].p[k]; p.got = Math.max(0, Math.min(+p.m, +p.got + v)); if (p.got === +p.m) p.st = 'ok'; else if (p.got > 0 && (p.st === 'ok' || p.st === 'none' || p.st === 'wrong' || p.st === 'unclear')) p.st = 'small'; else if (!p.got && ['small', 'ok', 'part'].includes(p.st)) p.st = 'wrong'; rvTotal(x, c.exam); dirty = true; return paint(); }
      if (q.v === 'x') { const v = Number(bnNum(d.querySelector('#rvm').value)); if (!d.querySelector('#rvm').value || !(v >= 0 && v <= +c.h.max_marks)) return er(t('rvBadM')); b.disabled = true; await c.pub(c.sub, { v: 2, q: [], marks: [], got: v, max: +c.h.max_marks, pct: Math.round((v * 100) / (+c.h.max_marks || 1)), n: 0, done: 0, right: 0, wrong: [], none: [], half: [], need: false }, null); await c.reload(); d.shut(); return c.shut(); }
      if (q.v) { b.disabled = true; const { error } = await sb.from('submissions').update({ completion: +q.v, status: 'published', checked_at: new Date().toISOString(), checked_by: me.id }).eq('id', c.sub.id); if (error) throw error; await c.reload(); d.shut(); return c.shut(); }
      if (q.t) { tool = tool === q.t ? '' : q.t; sel = null; if (show === 'm') show = 'all'; paint(); return er(tool ? t('rvTap') : ''); }
      if (q.c) { if (!exitW()) return; cur = c.list().find((z) => z.id === q.c); pick(); return paint(); }
      if (q.x === 'x') { if (!exitW()) return; d.shut(); return c.shut(); }
      if (q.x === 'show') { show = show === 'm' ? 'all' : 'm'; return paint(); } if (q.x === 'del') { x.marks = x.marks.filter((m) => m !== sel); sel = null; dirty = true; return paint(); } if (q.x === 'edit') { const v = prompt(t('rvWhat'), sel.t || ''); if (v != null) { sel.t = v.trim().slice(0, 60); dirty = true; paint(); } return; }
      if (q.x === 'pub') { if (x.need && !confirm(t('rvNeedAsk'))) return; b.disabled = true; if (!c.sub.pages.length && !urls.length && c.sub.status !== 'published') { /* pictures already gone */ } await c.pub(c.sub, x, cur && !cur.trial ? cur : null); await c.reload(); d.shut(); return c.shut(); }
      if (q.x === 'back') { if (new Date(c.h.due_at) < new Date()) return er(t('rvBackL')); if (!confirm(t('rvBackQ'))) return; b.disabled = true; const { data, error } = await sb.from('submissions').delete().eq('id', c.sub.id).select('id'); if (error || !data.length) { b.disabled = false; return er(error ? error.message : t('err')); } if (c.sub.pages.length) sb.storage.from('scripts').remove(c.sub.pages).then(() => {}, () => {}); await c.reload(); d.shut(); return c.shut(); }
      if (q.x === 'again') { if (!exitW()) return; b.disabled = true; await ai({ do: 'check', hw: c.h.id, subs: [c.sub.id], again: true, now: true, ...(c.redo ? { redo: true } : {}) }); await c.reload(); d.shut(); return c.shut(); }
      if (q.x === 'trial') return modelPick(async (m) => { await ai({ do: 'check', hw: c.h.id, subs: [c.sub.id], trial: true, model: m.id, meta: m }); er(t('rvTrial')); });
      if (q.x === 'rule') return ruleSheet(c, x, async () => { await ai({ do: 'check', hw: c.h.id, subs: [c.sub.id], again: true, now: true }); await c.reload(); d.shut(); c.shut(); });
    } catch (z) { b.disabled = false; er(z.message || t('err')); } };
    paint();
  }
  // what the teacher says once is kept and used for every later script
  function ruleSheet(c, x, recheck) {
    const d = sheet(`<div class="rvt"><b>${t('ruGive')}</b><button data-x="x" aria-label="✕">✕</button></div><div class="rvb"><p class="muted">${t('ruHelp')}</p><div style="display:flex;gap:8px;align-items:flex-start"><textarea id="rut" rows="3" placeholder="${t('ruPh')}" style="flex:1"></textarea><button class="btn ghost" data-x="mic" style="width:52px;flex:none;margin:0;padding:0" aria-label="${t('ruMic')}">🎤</button></div><button class="btn" data-x="ask" style="margin-top:10px">${t('ruAsk')}</button><div id="ru2"></div></div><div class="rvf"><div class="err" role="alert"></div></div>`, 'mini'); const er = (m) => { d.querySelector('.err').textContent = m || ''; };
    d.onclick = async (e) => { const b = e.target.closest('[data-x]'); if (!b) return; const k = b.dataset.x, T = d.querySelector('#rut'); try {
      if (k === 'x') return d.shut(); if (k === 'mic') { const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return er(t('noVoice')); const s0 = new SR(); s0.lang = lang === 'bn' ? 'bn-BD' : 'en-US'; b.textContent = '🔴'; s0.onresult = (v) => { T.value = (T.value + ' ' + v.results[0][0].transcript).trim(); }; s0.onend = () => { b.textContent = '🎤'; }; s0.onerror = () => { b.textContent = '🎤'; er(t('noVoice')); }; return s0.start(); }
      if (k === 'ask') { if (T.value.trim().length < 3) return er(t('ruPh')); er(''); b.disabled = true; b.textContent = t('loading'); const r0 = await ai({ do: 'rule', text: T.value, ctx: `${c.exam ? 'exam' : 'homework'}, ${c.B.subject || ''}` }); b.disabled = false; b.textContent = t('ruAsk'); d.querySelector('#ru2').innerHTML = `<div class="card" style="margin-top:14px"><b>${t('ruGot')}</b><textarea id="rub" rows="2" style="margin-top:8px">${esc(r0.rule)}</textarea><label>${t('ruWhere')}</label><select id="rus"><option value="cls">${esc(hsB(c.B))}</option><option value="hw">${t('ruHw')}</option>${me.role === 'admin' ? `<option value="all">${t('ruAll')}</option>` : ''}</select><label class="row" style="gap:10px;margin-top:12px"><input type="checkbox" id="rur" checked style="width:22px;height:22px;flex:none"><span>${t('ruRe')}</span></label><button class="btn" data-x="save" style="margin-top:12px">${t('ruSave')}</button></div>`; grow(d); return; }
      if (k === 'save') { b.disabled = true; const sc = d.querySelector('#rus').value, re = d.querySelector('#rur').checked; const { error } = await sb.from('ai_rules').insert({ scope: sc, homework_id: sc === 'hw' ? c.h.id : null, class_level: sc === 'cls' ? c.B.class_level || null : null, subject: sc === 'cls' ? c.B.subject || null : null, kind: c.h.kind, body: d.querySelector('#rub').value.trim().slice(0, 400) }); if (error) throw error; d.shut(); if (re) await recheck(); }
    } catch (z) { b.disabled = false; if (k === 'ask') b.textContent = t('ruAsk'); er(z.message || t('err')); } };
  }
  async function rulesScreen() {
    $app.innerHTML = top(t('ruT'), '', hsFrom) + `<main>${t('loading')}</main>${tabs('hws')}`; const { data, error } = await sb.from('ai_rules').select('*').order('created_at', { ascending: false }).limit(300);
    $app.innerHTML = top(t('ruT'), '', hsFrom) + `<main><div class="muted">${t('ruList')}</div>${error ? `<div class="err">${t('aiE_sql')}</div>` : (data || []).map((q) => `<div class="card row"><div class="sp"><b>${esc(q.body)}</b><div class="muted">${[q.scope === 'all' ? t('ruAll') : q.scope === 'hw' ? t('ruHw') : [q.subject, q.class_level ? clsName(q.class_level) : t('forAll')].filter(Boolean).map(esc).join(' · '), q.kind ? t(q.kind === 'exam' ? 'hsExam' : 'hsHw') : ''].filter(Boolean).join(' · ')}</div></div>${q.created_by === me.id || me.role !== 'teacher' ? `<button class="hqx" aria-label="${t('remove')}" onclick="__hs('rudel','${q.id}')">✕</button>` : ''}</div>`).join('') || `<div class="card muted">${t('ruNone')}</div>`}</main>${tabs('hws')}`;
  }
  // ----- models & settings (admin) -----
  let aiModels = null; const per100 = (m, bt) => (215000 * (bt ? m.bin || m.pin / 2 : m.pin) + 12000 * (bt ? m.bout || m.pout / 2 : m.pout)) / 1e6;
  const tka = (usd) => { const v = usd * 123; return num(v < 10 ? v.toFixed(1) : Math.round(v)) + ' ' + t('taka'); };
  async function modelPick(done) {
    const d = sheet(`<div class="rvt"><b>${t('moT')}</b><button data-x="x" aria-label="✕">✕</button></div><div class="rvb"><input id="moq" placeholder="${t('moQ')}"><div class="hqchips" style="margin-top:8px"><button data-f="1">${t('moBatch')}</button></div><p class="muted">${t('moHelp')}</p><div id="mol">${t('loading')}</div></div>`); let only = false;
    const draw = () => { const q = d.querySelector('#moq').value.toLowerCase().trim(), l = aiModels.filter((m) => (!only || m.batch) && (!q || (m.id + ' ' + m.name).toLowerCase().includes(q))).sort((a, b) => per100(a, only) - per100(b, only) || a.name.localeCompare(b.name)); d.querySelector('#mol').innerHTML = `<div class="muted" style="margin-top:4px">${t('moCount').replace('#', num(l.length))}</div>` + l.map((m) => `<button class="mo" data-m="${esc(m.id)}"><span><b>${esc(m.name)}</b><small>${esc(m.id)}</small></span><span><b>${only ? 'Batch ' : ''}${tka(per100(m, only))}</b>${m.batch ? `<small>${only ? t('moNorm') : 'Batch'} ${tka(per100(m, !only))}</small>` : ''}</span></button>`).join('') || `<div class="muted">–</div>`; };
    d.oninput = () => aiModels && draw(); d.onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x) return d.shut(); if (b.dataset.f) { only = !only; b.classList.toggle('on', only); return aiModels && draw(); } const m = aiModels.find((z) => z.id === b.dataset.m); d.shut(); try { await done(m); } catch (z) { alert(z.message); } };
    try { if (!aiModels) aiModels = (await ai({ do: 'models' })).models; draw(); } catch (e) { d.querySelector('#mol').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  }
  async function aiTab({ head, bar }) {
    const from = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(), [sq, cq, gq, rq] = await Promise.all([sb.from('ai_settings').select('*').eq('id', 1).maybeSingle(), fetchAll(() => sb.from('ai_calls').select('id,cost').gte('created_at', from).order('id')), sb.from('ai_checks').select('agree').not('agree', 'is', null).order('created_at', { ascending: false }).limit(100), sb.from('ai_rules').select('id')]);
    let s = sq.data, note = ''; if (!s) { $app.innerHTML = head() + `<main>${bar}<div class="card">${t('aiE_sql')}</div></main>${tabs('admin')}`; return; } const spent = (cq.data || []).reduce((a, x) => a + +x.cost, 0), ag = (gq.data || []).map((x) => +x.agree), avg = ag.length ? Math.round((ag.reduce((a, b) => a + b, 0) * 100) / ag.length) : null;
    const paint = () => { const m = s.meta || {}; $app.innerHTML = head() + `<main>${bar}<div class="card"><h3 style="margin:0 0 6px">${t('moNow')}</h3>${s.model ? `<b>${esc(m.name || s.model)}</b><div class="muted">${t('mo100')}: ${tka(per100(m, s.batch && m.batch))}</div>` : `<div class="err">${t('aiE_nomodel')}</div>`}<button class="btn ${s.model ? 'ghost' : ''}" style="margin-top:10px" onclick="__ai('model')">${t('moPick')}</button>
      <label class="row" style="gap:12px;margin-top:14px;${m.batch ? '' : 'opacity:.5'}"><input type="checkbox" ${s.batch && m.batch ? 'checked' : ''} ${m.batch ? '' : 'disabled'} style="width:24px;height:24px;flex:none" onchange="__ai('batch',this.checked)"><span><b>Batch</b><br><span class="muted">${t(m.batch || !s.model ? 'seBatch' : 'seNoBatch')}</span></span></label></div>
      <div class="card"><h3 style="margin:0 0 6px">${t('seCost')}</h3><div style="font-size:26px;font-weight:700">${tka(spent)} <span class="muted" style="font-size:15px">/ ${tka(s.month_limit)}</span></div><div class="aibar"><i style="width:${Math.min(100, (spent * 100) / (s.month_limit || 1))}%"></i></div><label for="aim">${t('seLimit')}</label><div style="display:flex;gap:8px"><input id="aim" type="number" inputmode="numeric" min="10" value="${Math.round(s.month_limit * 123)}" style="flex:1;min-width:0"><button class="btn" style="width:auto;margin:0;padding:0 18px" onclick="__ai('limit')">${t('ruSaveS')}</button></div></div>
      <div class="card"><h3 style="margin:0 0 6px">${t('seAgree')}</h3><div style="font-size:26px;font-weight:700">${avg == null ? '–' : num(avg) + '%'}</div><div class="muted">${t('seAgreeH').replace('#', num(ag.length))}</div><div class="mseg"><small>${t('mdT')}</small><div class="hqseg"><button class="${s.auto_publish ? '' : 'on'}" aria-pressed="${!s.auto_publish}" onclick="__ai('auto',false)">${t('mdTeach')}</button><button class="${s.auto_publish ? 'on' : ''}" aria-pressed="${s.auto_publish}" onclick="__ai('auto',true)">${t('mdAuto')}</button></div><div class="muted">${t('seModeH')}</div></div></div>
      <div class="card"><div class="row"><b class="sp">${t('ruT')} (${num((rq.data || []).length)})</b><button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="__ai('rules')">${t('kyView')}</button></div></div>
      <div class="card"><button class="btn ghost" onclick="__ai('test')">${t('seTest')}</button><div class="muted" role="status" style="margin-top:8px">${esc(note)}</div></div></main>${tabs('admin')}`; };
    const save = async (o) => { const { error } = await sb.from('ai_settings').update({ ...o, updated_at: new Date().toISOString() }).eq('id', 1); if (error) { alert(error.message); return; } s = { ...s, ...o }; paint(); };
    window.__ai = async (a, v) => { if (a === 'model') return modelPick((m) => save({ model: m.id, meta: m, batch: s.batch && m.batch })); if (a === 'batch') return save({ batch: v }); if (a === 'limit') { const n = +document.getElementById('aim').value; if (n >= 1) return save({ month_limit: Math.round((n / 123) * 1000) / 1000 }); } if (a === 'auto') { if (v === s.auto_publish) return; if (v && (avg == null || avg < 95 || ag.length < 20) && !confirm(t('seAutoAsk'))) return; return save({ auto_publish: v }); } if (a === 'rules') { hsFrom = 'admin'; return hsGo('hws/rules'); } if (a === 'test') { note = t('loading'); paint(); try { const r0 = await ai({ do: 'test' }); note = t('seOk') + (r0.left != null ? ` · ${t('seLeft')}: $${num((+r0.left).toFixed(2))}` : ''); } catch (e) { note = e.message; } paint(); } };
    paint();
  }
  const rvTotal2 = (f, h) => (f.n == null && f.q.length ? rvTotal(JSON.parse(JSON.stringify(f)), h.kind === 'exam') : { half: [], ...f });
  // ----- what the student gets: checked script, %, wrong numbers -----
  function pageCanvas(bmp, ms, stamp) {
    const c = document.createElement('canvas'), W = (c.width = bmp.width), H = (c.height = bmp.height), g = c.getContext('2d'), F = (z, b) => `${b || 600} ${z}px "Hind Siliguri",sans-serif`, u = W / 1000; g.drawImage(bmp, 0, 0); g.strokeStyle = g.fillStyle = '#E11D1D'; g.lineWidth = 4 * u; g.lineCap = 'round'; g.textBaseline = 'top';
    ms.forEach((m) => { const b = m.box && m.box.length === 4 ? m.box.map((v, i) => (v * (i % 2 ? H : W)) / 1000) : null; if (!b) return; if (m.k === 'circle') { g.beginPath(); g.ellipse((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[2] - b[0]) / 2 + 8 * u, (b[3] - b[1]) / 2 + 8 * u, 0, 0, 7); g.stroke(); } else if (m.k !== 'text') { g.beginPath(); g.moveTo(b[0], b[3]); g.lineTo(b[2], b[3]); g.stroke(); } const p = mkPos(m); if (m.t) { const x = (p[0] * W) / 1000, y = (p[1] * H) / 1000; g.font = F(34 * u); g.lineWidth = 7 * u; g.strokeStyle = '#FFFFFFD9'; g.strokeText(m.t, x, y, W - x - 8); g.strokeStyle = '#E11D1D'; g.lineWidth = 4 * u; g.fillText(m.t, x, y, W - x - 8); } });
    const l = ms.filter((m) => !(m.box && m.box.length === 4) && m.t); g.font = F(32 * u); l.forEach((m, i) => g.fillText(`${m.n}: ${m.t}`, 24 * u, H - (l.length - i) * 44 * u - 16 * u, W - 48 * u));
    g.save(); g.translate(W - 150 * u, 74 * u); g.rotate(-0.14); g.font = F(38 * u, 700); const w = g.measureText(stamp).width; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = 0.88; g.lineWidth = 4 * u; g.beginPath(); g.roundRect(-w / 2 - 18 * u, -30 * u, w + 36 * u, 60 * u, 12 * u); g.stroke(); g.fillText(stamp, 0, 3 * u); g.restore(); return c;
  }
  async function resultV2(h, s0) {
    const x = rvTotal2(s0.feedback, h), exam = h.kind === 'exam', pg = s0.pages || []; const [urls, eq, aq, rq, pq] = await Promise.all([pg.length ? signed('scripts', pg) : [], sb.from('exam_results').select('*').eq('submission_id', s0.id).maybeSingle(), sb.from('recheck_asks').select('*').eq('submission_id', s0.id), sb.from('redos').select('*').eq('submission_id', s0.id).maybeSingle(), exam ? { data: [] } : sb.from('submissions').select('completion,homeworks!inner(kind,due_at,batch_id)').eq('student_id', s0.student_id).eq('status', 'published').eq('homeworks.kind', 'hw').eq('homeworks.batch_id', h.batch_id).lt('homeworks.due_at', h.due_at)]);
    const E = eq.data, rd = rq.data, asks = aq.data || [], prev = (pq.data || []).filter((q) => q.completion != null).sort((a, b) => new Date(b.homeworks.due_at) - new Date(a.homeworks.due_at))[0]; let all = pg.length <= 6 || !x.marks.length; const stamp = `${t('chk')} ${exam ? num(x.got) + '/' + num(x.max) : num(x.pct) + '%'}`;
    const col_ = x.pct >= 80 ? '#12805C' : x.pct >= 50 ? '#B45309' : '#C62828', bad = x.q.flatMap((z) => z.p.filter((p) => !['ok'].includes(p.st)).map((p) => ({ n: z.n + (p.k ? ' ' + p.k : ''), ...p })));
    const line = (k, v, c, l) => `<div class="rsl"><span>${t(k)}</span><b style="${c ? 'color:' + c : ''}">${num(v)}${t('taU')}</b>${l && l.length ? `<i>${l.map(esc).join(', ')}</i>` : ''}</div>`;
    const head = exam ? `<div class="card rsh"><div class="rsc" style="color:${col_};--p:${x.pct};--c:${col_}"><b>${num(x.pct)}%</b></div><div><span class="rst">${t('chk')} ✓</span><div style="font-size:26px;font-weight:700">${num(x.got)} / ${num(x.max)}</div></div></div>
      ${E ? `<div class="card"><div class="exs" style="margin:0"><div><b>${posT(E.pos)}</b>${t('exPos').replace('#', num(E.total))}</div><div><b>${num(E.top_mark)}</b>${t('exTop')}</div></div></div>` : ''}`
      : `<div class="card rsh" style="align-items:flex-start"><div style="text-align:center"><div class="rsc" style="color:${col_};--p:${x.pct};--c:${col_}"><b>${num(x.pct)}%</b></div><small class="muted">${t('rsDid')}</small></div><div style="flex:1;min-width:0"><span class="rst">${t('chk')} ✓</span>${line('rsAll', x.n)}${line('rsDoneN', x.done)}${line('rsRight', x.right, '#12805C')}${line('rvWrongN', x.wrong.length, '#C62828', x.wrong)}${x.half.length ? line('rsHalf', x.half.length, '#B45309', x.half) : ''}${line('rvNoneN', x.none.length, '', x.none)}</div></div>
      ${prev ? `<div class="card" style="padding:12px 16px">${t('rsPrev')} <b>${num(prev.completion)}%</b>, ${t('rsNow')} <b style="color:${x.pct >= prev.completion ? '#12805C' : '#C62828'}">${num(x.pct)}%${x.pct > prev.completion ? ' ↑' : x.pct < prev.completion ? ' ↓' : ''}</b></div>` : ''}`;
    const qn = (p) => p.n.split(' ')[0], askB = (p, i) => { if (p.st === 'none' || bad.findIndex((z) => qn(z) === qn(p) && z.st !== 'none') !== i) return ''; const a = asks.find((z) => z.n === qn(p)); return a ? `<small class="akd">${t(a.status === 'done' ? 'akDone' : 'akOpen')}</small>` : pg.length ? `<button class="akb" onclick="__rs('ask','${esc(qn(p))}',this)">↻ ${t('akBtn')}</button>` : ''; };
    const redoC = () => { if (exam || !redoQs(x).length) return ''; if (!rd) return `<a class="btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="#/redo/${h.id}">↻ ${t('rdBtn').replace('#', num(redoQs(x).length))}</a>`; return `<div class="card"><b>↻ ${t('rdT')}</b>${rd.status === 'done' && rd.result ? `<div>${t('rdRes').replace('#', num(rd.result.n)).replace('@', `<b style="color:#12805C">${num(rd.result.right)}</b>`)}</div>${rd.result.wrong.length ? `<div>${t('rvWrongN')}: <b style="color:#C62828">${rd.result.wrong.map(esc).join(', ')}</b></div>` : ''}${rd.result.marks.filter((m) => m.t).map((m) => `<div>${esc(m.n || '')}: ${esc(m.t)}</div>`).join('')}` : `<div class="muted">${t('rdWait')}</div>`}</div>`; };
    const topC = () => (E && E.top.length ? `<div class="card" style="padding:12px 16px"><h3 style="margin:0 0 4px">${t('exTen')}</h3>${E.top.map((z) => `<div class="tpr ${z.p === E.pos && z.n === me.full_name ? 'on' : ''}"><b>${posT(z.p)}</b><span>${esc(z.n)}</span><b>${num(z.m)}</b></div>`).join('')}${E.pos > 10 ? `<div class="muted" style="margin-top:6px">${t('exOwn')}</div>` : ''}</div>` : '');
    const paint = () => { $app.innerHTML = top(h.title, `${esc(h.subject || '')} · ${t('chk')}`, 'hw') + `<main>${head}
      ${bad.length ? `<div class="card" style="padding:6px 16px">${bad.map((p, i) => `<div class="rsr"><b>${esc(p.n)}</b><span style="color:${ST[p.st][1]}">${t(ST[p.st][0])}</span><i>${esc([...new Set([p.w === t(ST[p.st][0]) ? '' : p.w, ...x.marks.filter((m) => m.n && p.n.split(' ')[0] === m.n).map((m) => m.t)].filter(Boolean))].slice(0, 2).join(' · '))}</i>${exam ? `<b>${num(p.got)}/${num(p.m)}</b>` : ''}${askB(p, i)}</div>`).join('')}</div>` : ''}
      ${redoC()}${topC()}
      ${urls.length ? `<div class="row"><h3 class="sp" style="margin:0">${t('pages')}</h3>${pg.length > 6 && x.marks.length ? `<button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit" onclick="__rs('all')">${all ? t('rvMk') : t('rvAll').replace('#', num(pg.length))}</button>` : ''}</div>${urls.map((u, i) => { const ms = x.marks.filter((m) => m.page === i + 1); return !all && !ms.length ? '' : `<div class="card" style="padding:0;overflow:hidden"><div class="kp"><img src="${esc(u)}" loading="lazy" alt="${t('pgW1')} ${i + 1}">${pgMarks(ms)}<em>${esc(stamp)}</em></div>${loose(ms)}<button class="rsv" onclick="__rs('one',${i},this)">⬇ ${t('pgW1')} ${num(i + 1)} ${t('rsSave')}</button></div>`; }).join('')}<button class="btn" onclick="__rs('save',0,this)">⬇ ${t('rsSaveAll')}</button><div class="muted">${t('rsKeep')}</div>` : `<div class="muted">${t('rvGone')}</div>`}</main>${tabs('hw')}`; };
    const save = async (i) => { const b = await (await fetch(urls[i])).blob(), c = pageCanvas(await createImageBitmap(b), x.marks.filter((m) => m.page === i + 1), stamp), o = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88)), a = document.createElement('a'); a.href = URL.createObjectURL(o); a.download = `${h.title.replace(/[\\/:*?"<>|·]+/g, '-').slice(0, 50)} ${i + 1}.jpg`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); };
    window.__rs = async (a, i, b) => { if (a === 'all') { all = !all; return paint(); } if (a === 'ask') { if (!confirm(t('akSure').replace('#', i))) return; b.disabled = true; const q = { submission_id: s0.id, homework_id: h.id, student_id: me.id, n: i }, { error } = await sb.from('recheck_asks').insert(q); if (error) { b.disabled = false; return alert(t('err')); } asks.push({ ...q, status: 'open' }); return paint(); } const was = b.textContent; b.disabled = true; try { if (a === 'one') await save(i); else { const l = urls.map((_, k) => k).filter((k) => all || x.marks.some((m) => m.page === k + 1)); for (let k = 0; k < l.length; k++) { b.textContent = `${num(k + 1)}/${num(l.length)}`; await save(l[k]); await new Promise((ok) => setTimeout(ok, 450)); } } b.textContent = '✓ ' + t('rsDone'); } catch (e) { b.textContent = was; alert(t('err')); } b.disabled = false; };
    paint();
  }
  window.__hs = async (act, a, b) => {
    if (act === 'new') return hsGo('hws/new');
    if (act === 'open') return hsGo('hws/o/' + a);
    if (act === 'bchg') { document.getElementById('hsc').innerHTML = HQ.copts(document.getElementById('hsb').value); return; }
    if (act === 'rules') return hsGo('hws/rules');
    if (act === 'rudel') { if (!confirm(t('ruDel'))) return; const { error } = await sb.from('ai_rules').delete().eq('id', a); if (error) alert(error.message); return rulesScreen(); }
    if (act === 'del') { if (!confirm(t('hqDel'))) return; const fl = await sb.from('homeworks').select('q_files').eq('id', a).maybeSingle(), kf = await sb.from('hw_keys').select('files').eq('homework_id', a).maybeSingle(); const { error } = await sb.from('homeworks').delete().eq('id', a); if (!error && fl.data && (fl.data.q_files || []).length) sb.storage.from('questions').remove(fl.data.q_files); if (!error && kf.data && (kf.data.files || []).length) sb.storage.from('questions').remove(kf.data.files); if (error) { alert(error.message || t('err')); return; } return hsGo(hsFrom); }
    if (act === 'save') return hsSave();
  };

  // ================= Progress dashboard (student / parent / staff) =================
  const pgCol = (v) => (v >= 75 ? '#0F7B55' : v >= 50 ? '#E8A100' : '#E5484D');
  // ================= Progress v2 (student / parent / staff) =================
  const LV = [[85, 'Excellent', 'lvExc', '#12805C'], [60, 'Good', 'lvGood', '#4C9A62'], [40, 'Average', 'lvAvg', '#D97706'], [0, 'Weak', 'lvWeak', '#C62828']];
  const pgLevel = (p) => (p == null ? null : LV.find((l) => p >= l[0]));
  const lvPill = (p) => { const l = pgLevel(p); return l ? `<span class="pill" style="background:${l[3]}1F;color:${l[3]}">${l[1]}</span>` : `<span class="pill" style="background:#EEEEF0;color:var(--muted)">${t('lvNA')}</span>`; };
  const lvCol = (p) => { const l = pgLevel(p); return l ? l[3] : '#9AA0A6'; };
  const dm = (d) => fmt(d, { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' });
  const pgAvg = (a) => (a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : null);
  // recent results count double (last 5), so improvement shows quickly
  const pgWavg = (items) => { if (!items.length) return null; const s = items.slice().sort((x, y) => x.when - y.when); let num_ = 0, den = 0; s.forEach((x, i) => { const w = i >= s.length - 5 ? 2 : 1; num_ += x.pct * w; den += w; }); return Math.round(num_ / den); };
  let pgSub = '', pgWk = -1;
  // natural chapter order: leading number (বাংলা/English digits) or ordinal word (প্রথম, দ্বিতীয় …)
  const ORD = ['প্রথম', 'দ্বিতীয়', 'তৃতীয়', 'চতুর্থ', 'পঞ্চম', 'ষষ্ঠ', 'সপ্তম', 'অষ্টম', 'নবম', 'দশম', 'একাদশ', 'দ্বাদশ', 'ত্রয়োদশ', 'চতুর্দশ', 'পঞ্চদশ'];
  const chKey = (c) => { const n = String(c.name || '').trim().replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)); const m = n.match(/^\D{0,12}?(\d+(?:\.\d+)?)/); if (/^\d/.test(n) && m) return parseFloat(m[1]); const i = ORD.findIndex((w) => n.startsWith(w)); return i >= 0 ? i + 1 : 1000 + (c.position || 0); };

  async function pgLoad(sid, stu) {
    const { data: en } = await sb.from('enrollments').select('batch_id').eq('student_id', sid).eq('status', 'approved');
    const bids = (en || []).map((e) => e.batch_id);
    const { data: bs } = bids.length ? await sb.from('batches').select('id,subject,class_level').in('id', bids) : { data: [] };
    const levels = [...new Set((bs || []).map((b) => b.class_level || 'common'))]; if (!levels.length && stu && stu.class_level) levels.push(stu.class_level);
    const subjSet = new Set((bs || []).map((b) => b.subject).filter(Boolean));
    const [hq, sq, rq, aq, cq, kq] = await Promise.all([
      bids.length ? sb.from('homeworks').select('id,title,subject,chapter_id,due_at,kind,max_marks').in('batch_id', bids) : { data: [] },
      sb.from('submissions').select('homework_id,status,completion,marks').eq('student_id', sid),
      sb.from('recitations').select('*').eq('student_id', sid).order('created_at'),
      sb.from('attendance').select('status,class_id').eq('student_id', sid),
      levels.length ? sb.from('chapters').select('*').in('class_level', levels) : { data: [] },
      sb.from('chapter_ratings').select('*').eq('student_id', sid).order('created_at', { ascending: false })]);
    const { data: xr } = await sb.from('exam_results').select('homework_id,pos,total').eq('student_id', sid), xp = Object.fromEntries((xr || []).map((x) => [x.homework_id, x]));
    const dbg = `batches=${(bs || []).length} lv=${levels.join(',')} ch=${(cq.data || []).length}${cq.error ? ' err=' + cq.error.message : ''}`;
    const bsub = Object.fromEntries((bs || []).map((b) => [b.id, b.subject]));
    const cids = [...new Set([...(aq.data || []).map((x) => x.class_id), ...(rq.data || []).map((x) => x.class_id)].filter(Boolean))];
    const { data: cls } = cids.length ? await sb.from('classes').select('id,starts_at,batch_id').in('id', cids) : { data: [] };
    const cd = Object.fromEntries((cls || []).map((c) => [c.id, new Date(c.starts_at)]));
    const csub = Object.fromEntries((cls || []).map((c) => [c.id, bsub[c.batch_id]]));
    const now = new Date();
    const subs = Object.fromEntries((sq.data || []).map((s) => [s.homework_id, s]));
    const chm = {}; const loose = { hw: [], rec: [], ex: [] };
    (cq.data || []).forEach((c) => { chm[c.id] = { c, hw: [], rec: [], ex: [], ratings: [] }; });
    (hq.data || []).forEach((h) => {
      const s = subs[h.id], due = new Date(h.due_at); let pct = null, marks = null;
      if (h.kind === 'exam' && s && s.marks != null) { marks = Number(s.marks); pct = Math.round((marks * 100) / Number(h.max_marks || 1)); }
      else if (s && s.completion != null) pct = s.completion;
      else if (!s && due < now) pct = 0;
      if (pct == null) return;
      if (!h.chapter_id || !chm[h.chapter_id]) { (h.kind === 'exam' ? loose.ex : loose.hw).push({ title: h.title, when: due, pct, subject: h.subject }); return; }
      (h.kind === 'exam' ? chm[h.chapter_id].ex : chm[h.chapter_id].hw).push({ title: h.title, when: due, pct, missed: !s, marks, max: Number(h.max_marks || 0), xr: xp[h.id] });
    });
    (rq.data || []).forEach((r) => { if (!r.chapter_id || !chm[r.chapter_id]) { loose.rec.push({ when: new Date(r.created_at), subject: csub[r.class_id], pct: r.result === 'full' ? 100 : r.result === 'half' ? 50 : 0 }); return; } chm[r.chapter_id].rec.push({ when: new Date(r.created_at), res: r.result, pct: r.result === 'full' ? 100 : r.result === 'half' ? 50 : 0, topic: r.topic || '' }); });
    (kq.data || []).forEach((k) => { if (chm[k.chapter_id]) chm[k.chapter_id].ratings.push(k); });
    const list = Object.values(chm).map((o) => {
      const parts = [[o.ex, 40], [o.rec, 35], [o.hw, 25]].filter((p) => p[0].length);
      const wsum = parts.reduce((s, p) => s + p[1], 0);
      o.sys = parts.length ? Math.round(parts.reduce((s, p) => s + pgWavg(p[0]) * p[1], 0) / wsum) : null;
      o.n = o.ex.length + o.rec.length + o.hw.length;
      o.tr = o.ratings[0] || null;
      o.disp = o.tr ? o.tr.rating : (o.n >= 3 ? o.sys : null);
      o.lastAct = Math.max(0, ...[...o.ex, ...o.rec, ...o.hw].map((x) => x.when.getTime()));
      return o;
    }); const matched = list.filter((o) => subjSet.has(o.c.subject) || o.n || o.tr); const list2 = (matched.length ? matched : list).sort((a, b) => String(a.c.subject).localeCompare(String(b.c.subject), 'bn') || (a.c.position || 0) - (b.c.position || 0) || chKey(a.c) - chKey(b.c));
    // attendance with class dates
    const list_ = list2;
    const att = (aq.data || []).map((a) => ({ status: a.status, subject: csub[a.class_id], when: cd[a.class_id] || new Date(0) })).sort((x, y) => x.when - y.when);
    return { dbg, list: list_, att, loose, subjects: [...new Set([...subjSet, ...list_.map((o) => o.c.subject)])] };
  }

  async function progressScreen(sidArg) {
    const staff = ['teacher', 'admin', 'assistant'].includes(me.role);
    const back = staff ? 'hws' : 'home'; const tabOn = staff ? 'hws' : 'progress';
    $app.innerHTML = top(t('pgT'), '', staff ? back : null) + `<main>${t('loading')}</main>${tabs(tabOn)}`;
    let sid = sidArg || me.id, stu = me;
    if (me.role === 'parent') { const { data: k } = await sb.from('profiles').select('*').eq('id', me.parent_of || me.id).neq('role', 'parent').maybeSingle(); if (!k) { $app.innerHTML = top(t('pgT'), '') + `<main><div class="card muted">${t('pgNoData')}</div></main>${tabs(tabOn)}`; return; } sid = k.id; stu = k; }
    else if (staff && sidArg) { const { data: p } = await sb.from('profiles').select('*').eq('id', sidArg).maybeSingle(); if (p) stu = p; }
    const D = await pgLoad(sid, stu);
    if (pgSub && !D.subjects.includes(pgSub)) pgSub = '';
    const L = D.list.filter((o) => !pgSub || o.c.subject === pgSub);
    const all = (k) => L.flatMap((o) => o[k]);
    const lf = (a) => a.filter((x) => !pgSub || x.subject === pgSub);
    const hwA = [...all('hw'), ...lf(D.loose.hw)], recA = [...all('rec'), ...lf(D.loose.rec)], exA = [...all('ex'), ...lf(D.loose.ex)];
    const nOf = (a) => a.length;
    const dispVals = L.map((o) => o.disp).filter((v) => v != null);
    const overall = dispVals.length ? pgAvg(dispVals) : ([...hwA, ...recA, ...exA].length >= 3 ? pgWavg([...hwA, ...recA, ...exA]) : null);
    const sentence = overall == null ? t('sumNone') : overall >= 70 ? t('sumGood') : overall >= 45 ? t('sumMid') : t('sumLow');
    const tile = (lbl, items, att) => { const v = att != null ? att : pgWavg(items); const n = att != null ? attL.length : items.length; const col = v == null || n < 3 ? '#9AA0A6' : lvCol(v);
      return `<div style="flex:1;text-align:center"><div class="muted" style="font-size:12px">${lbl}</div><div style="font-size:26px;font-weight:800;color:${col}">${v == null ? '—' : num(String(v)) + '%'}</div><div class="muted" style="font-size:11px">${n ? num(String(n)) + ' ' + t('pgTimes') : ''}</div></div>`; };
    const attL = D.att.filter((x) => !pgSub || x.subject === pgSub);
    const attPct = attL.length ? Math.round((attL.filter((x) => x.status !== 'absent').length * 100) / attL.length) : null;
    // weekly bars
    const wk = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 1) % 7)); return x.getTime(); };
    const w0 = wk(new Date()), weeks = Array.from({ length: 8 }, (_, i) => w0 - (7 - i) * 7 * 864e5);
    const every = [...hwA, ...recA, ...exA];
    const wv = weeks.map((w) => pgAvg(every.filter((x) => wk(x.when) === w).map((x) => x.pct)));
    const bars = weeks.map((w, i) => `<div onclick="__pgw(${i})" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:5px;cursor:pointer"><div style="width:70%;height:${wv[i] == null ? 4 : Math.max(6, wv[i])}px;border-radius:8px;background:${wv[i] == null ? '#DADBDE' : lvCol(wv[i])}"></div><div style="font-size:10px;color:var(--muted)">${num(String(new Date(w).getDate()))}</div></div>`).join('');
    // attendance dots
    const dots = attL.slice(-10).map((a) => `<span style="width:14px;height:14px;border-radius:50%;display:inline-block;background:${a.status === 'present' ? '#12805C' : a.status === 'late' ? '#D97706' : '#C62828'}"></span>`).join('');
    // topics to revise
    const rev = []; L.forEach((o) => { const seen = {}; o.rec.slice().sort((a, b) => a.when - b.when).forEach((r) => { if (r.topic) seen[r.topic] = r; }); Object.values(seen).forEach((r) => { if (r.res !== 'full') rev.push({ topic: r.topic, ch: o.c.name, res: r.res }); }); });
    const chips = ['', ...D.subjects].map((s, i) => `<button onclick="__pgs(${i})" style="flex:none;border:0;border-radius:999px;padding:9px 16px;font:700 13px inherit;font-family:inherit;cursor:pointer;${pgSub === s ? 'background:#111214;color:#fff' : 'background:#E9E9EC;color:#111214'}">${s ? esc(s) : t('pgAll')}</button>`).join('');
    const link = (o) => `#/pchap/${sid}/${o.c.id}`;
    const row = (o) => `<a href="${link(o)}" class="row" style="text-decoration:none;color:inherit;padding:12px 0;border-top:1px solid var(--line)"><div class="sp"><b>${esc(o.c.name)}</b>${o.tr ? `<div class="muted" style="font-size:11px">${t('rpTeacher')}</div>` : ''}</div>${o.disp != null ? `<b style="color:${lvCol(o.disp)}">${num(String(o.disp))}%</b>` : ''} ${lvPill(o.disp)} <span class="muted">›</span></a>`;
    const groups = (pgSub ? [pgSub] : D.subjects).map((s) => { const rs = L.filter((o) => o.c.subject === s); return rs.length ? `<div class="card"><b style="font-size:16px">${esc(s)}</b><div style="margin-top:6px">${rs.map(row).join('')}</div></div>` : ''; }).join('');
    const fds = me.role === 'parent' ? await openDues(sid) : [], fLate = fds.some(dLate);
    $app.innerHTML = top(stu.full_name || t('pgT'), stu.student_code || '', staff ? back : null).replace(fLate ? esc(stu.student_code || '') : '', (x) => (fLate ? idTag(stu.student_code, true) : x)) + `<main>${feeCard(fds)}
      ${D.subjects.length > 1 ? `<div style="display:flex;gap:8px;overflow-x:auto">${chips}</div>` : ''}
      <div class="card"><div style="font-size:18px;font-weight:800;text-align:center;margin-bottom:12px">${sentence}</div><div style="display:flex;gap:6px">${tile(t('pgHw'), hwA)}${tile(t('pgRec'), recA)}${tile(t('pgAtt'), [], attPct)}</div></div>
      <div class="card"><b>${t('pgTrend')}</b><div style="display:flex;align-items:flex-end;height:130px;margin-top:10px;gap:4px">${bars}</div><div id="pgwi" class="muted" style="text-align:center;margin-top:8px;min-height:18px"></div></div>
      ${dots ? `<div class="card"><b>${t('pgAtt')}</b><div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">${dots}</div></div>` : ''}
      ${rev.length ? `<div class="card"><b>${t('pgRestudy')}</b>${rev.slice(0, 8).map((r) => `<div class="row" style="margin-top:8px"><span style="color:${r.res === 'half' ? '#D97706' : '#C62828'}">●</span><div class="sp">${esc(r.topic)} <span class="muted">· ${esc(r.ch)}</span></div></div>`).join('')}</div>` : ''}
      ${groups || `<div class="card muted">${t('pgNoData')}</div>`}</main>${tabs(tabOn)}`;
    window.__pgs = (i) => { pgSub = i === 0 ? '' : D.subjects[i - 1]; progressScreen(sidArg); };
    window.__pgw = (i) => { const el = document.getElementById('pgwi'); if (el) el.textContent = wv[i] == null ? dm(weeks[i]) + ' · ' + t('pgNoData') : dm(weeks[i]) + ' · ' + num(String(wv[i])) + '%'; };
  }

  async function chapterReport(sid, chId) {
    const staff = ['teacher', 'admin', 'assistant'].includes(me.role);
    const backTo = staff ? 'progress/' + sid : 'progress'; const tabOn = staff ? 'hws' : 'progress';
    $app.innerHTML = top(t('pgT'), '', backTo) + `<main>${t('loading')}</main>${tabs(tabOn)}`;
    let stu = me;
    if (me.role === 'parent') { const { data: k } = await sb.from('profiles').select('*').eq('id', me.parent_of || me.id).neq('role', 'parent').maybeSingle(); if (k) { sid = k.id; stu = k; } }
    else if (staff) { const { data: p } = await sb.from('profiles').select('*').eq('id', sid).maybeSingle(); if (p) stu = p; }
    const D = await pgLoad(sid, stu);
    const o = D.list.find((x) => x.c.id === chId); if (!o) { location.hash = '#/' + backTo; return; }
    const sortNew = (a) => a.slice().sort((x, y) => y.when - x.when);
    const part = (lbl, v) => `<div style="flex:1;text-align:center"><div class="muted" style="font-size:12px">${lbl}</div><b style="font-size:17px">${v == null ? '—' : num(String(v)) + '%'}</b></div>`;
    const ratings = o.ratings.filter((r) => me.role !== 'student' || !r.parent_only);
    const tr = ratings[0] || null;
    const shown = tr ? tr.rating : (o.n >= 3 ? o.sys : null);
    const newer = staff && tr && o.lastAct > new Date(tr.created_at).getTime();
    const sumLine = (a, f) => `<div class="muted" style="margin:6px 0">${f}</div>`;
    const recC = { full: o.rec.filter((r) => r.res === 'full').length, half: o.rec.filter((r) => r.res === 'half').length, none: o.rec.filter((r) => r.res === 'none').length };
    const hwDone = o.hw.filter((h) => h.pct > 0).length;
    const topicsRev = []; { const seen = {}; o.rec.slice().sort((a, b) => a.when - b.when).forEach((r) => { if (r.topic) seen[r.topic] = r; }); Object.values(seen).forEach((r) => { if (r.res !== 'full') topicsRev.push(r); }); }
    const form = staff ? `<div class="card"><button class="btn" id="rgo">${t('rpGive')}</button><div id="rform" style="display:none;margin-top:12px">
        <div class="row" style="gap:6px">${LV.slice().reverse().map((l, i) => { const v = [25, 50, 70, 90][i]; return `<button class="pill" style="border:0;cursor:pointer;font-family:inherit;padding:8px 6px;flex:1;background:${l[3]}1F;color:${l[3]}" onclick="document.getElementById('rv').value=${v}">${l[1]}</button>`; }).join('')}</div>
        <label>${t('rpPct')}</label><input id="rv" type="number" min="0" max="100" step="5" value="${shown != null ? shown : 70}">
        <label>${t('rpNote')}</label><textarea id="rn" style="width:100%;min-height:70px;border:1px solid #D9DADE;border-radius:14px;padding:10px;font:15px inherit;font-family:inherit"></textarea>
        <div class="err" id="rerr"></div><button class="btn" id="rsave" style="margin-top:8px">${t('rpSave')}</button></div></div>` : '';
    $app.innerHTML = top(o.c.name, o.c.subject, backTo) + `<main>
      <div class="card" style="text-align:center"><div style="font-size:40px;font-weight:800;color:${lvCol(shown)}">${shown == null ? '—' : num(String(shown)) + '%'}</div><div style="margin:4px 0 8px">${lvPill(shown)}</div>
        <div style="height:10px;border-radius:99px;background:#E9E9EC;overflow:hidden"><div style="height:100%;width:${shown || 0}%;background:${lvCol(shown)}"></div></div>
        ${tr ? `<div class="muted" style="margin-top:10px">${t('rpTeacher')} · ${dm(tr.created_at)}${o.sys != null ? ` · ${t('rpSys')}: ${num(String(o.sys))}%` : ''}</div>` : (o.n && o.n < 3 ? `<div class="muted" style="margin-top:10px">${t('lvNA')}</div>` : '')}
        ${newer ? `<div class="pill p-warn" style="margin-top:8px">${t('rpNudge')}</div>` : ''}
        <div style="display:flex;gap:6px;margin-top:14px;border-top:1px solid var(--line);padding-top:12px">${part(t('rpRec'), o.rec.length ? pgWavg(o.rec) : null)}${part(t('rpHw'), o.hw.length ? pgWavg(o.hw) : null)}${part(t('rpEx'), o.ex.length ? pgWavg(o.ex) : null)}</div></div>
      ${form}
      ${ratings.length ? `<div class="card"><b>${t('rpHist')}</b>${ratings.map((r) => `<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px"><div class="row"><div class="sp muted">${dm(r.created_at)}${r.parent_only ? ' · ' + t('rpParentTag') : ''}</div>${lvPill(r.rating)} <b>${num(String(r.rating))}%</b></div>${r.note ? `<div style="margin-top:4px">${esc(r.note)}</div>` : ''}</div>`).join('')}</div>` : ''}
      ${topicsRev.length ? `<div class="card"><b>${t('pgRestudy')}</b>${topicsRev.map((r) => `<div class="row" style="margin-top:8px"><span style="color:${r.res === 'half' ? '#D97706' : '#C62828'}">●</span><div class="sp">${esc(r.topic)}</div></div>`).join('')}</div>` : ''}
      <div class="card"><b>${t('rpRec')}</b>${o.rec.length ? `<div class="muted" style="margin:6px 0">${num(String(o.rec.length))} ${t('rpAsked')}: ✅ ${num(String(recC.full))} · ◐ ${num(String(recC.half))} · ❌ ${num(String(recC.none))}</div>${sortNew(o.rec).map((r) => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><div style="font-size:20px">${r.res === 'full' ? '✅' : r.res === 'half' ? '◐' : '❌'}</div><div class="sp">${esc(r.topic || '')}</div><div class="muted">${dm(r.when)}</div></div>`).join('')}` : `<div class="muted" style="margin-top:6px">${t('pgNoData')}</div>`}</div>
      <div class="card"><b>${t('rpHw')}</b>${o.hw.length ? `<div class="muted" style="margin:6px 0">${num(String(o.hw.length))} ${t('rpOf')} ${num(String(hwDone))} ${t('rpDoneW')}</div>${sortNew(o.hw).map((h) => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><div class="sp"><b>${esc(h.title)}</b><div class="muted">${dm(h.when)}</div></div>${h.missed ? `<span class="pill p-bad">${t('rpNotDone')}</span>` : `<b style="color:${lvCol(h.pct)}">${num(String(h.pct))}%</b>`}</div>`).join('')}` : `<div class="muted" style="margin-top:6px">${t('pgNoData')}</div>`}</div>
      <div class="card"><b>${t('rpEx')}</b>${o.ex.length ? sortNew(o.ex).map((h) => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line);margin-top:6px"><div class="sp"><b>${esc(h.title)}</b><div class="muted">${dm(h.when)}${h.xr ? ` · ${t('exPos').replace('#', num(h.xr.total))}: <b style="color:var(--ink)">${posT(h.xr.pos)}</b>` : ''}</div></div>${h.missed ? `<span class="pill p-bad">${t('rpNotDone')}</span>` : `<b>${h.marks != null ? num(String(h.marks)) + '/' + num(String(h.max)) : num(String(h.pct)) + '%'}</b>`}</div>`).join('') : `<div class="muted" style="margin-top:6px">${t('rpNoEx')}</div>`}</div>
    </main>${tabs(tabOn)}`;
    const go = document.getElementById('rgo');
    if (go) {
      go.onclick = () => { const f = document.getElementById('rform'); f.style.display = f.style.display === 'none' ? 'block' : 'none'; };
      document.getElementById('rsave').onclick = async () => {
        const v = Math.max(0, Math.min(100, Math.round(+document.getElementById('rv').value)));
        if (isNaN(v)) return; const b = document.getElementById('rsave'); b.disabled = true;
        const { error } = await sb.from('chapter_ratings').insert({ student_id: sid, chapter_id: chId, rating: v, note: document.getElementById('rn').value.trim() || null, parent_only: false, created_by: me.id });
        if (error) { b.disabled = false; document.getElementById('rerr').textContent = t('err') + ' — ' + error.message; return; }
        chapterReport(sid, chId);
      };
    }
  }

  // ================= Student: faculty page =================
  let facClass = '';
  async function facultyScreen() {
    $app.innerHTML = top(t('tabFaculty'), t('facSub'), 'home') + `<main>${t('loading')}</main>${tabs('home')}`;
    const { data } = await sb.from('faculty').select('*').eq('active', true).order('full_name');
    const all = data || [];
    const chips = ['', ...CLASS_KEYS].map((k) => `<button onclick="__fc('${k}')" style="flex:none;border:0;border-radius:999px;padding:8px 14px;font:700 13px inherit;font-family:inherit;cursor:pointer;${facClass === k ? 'background:var(--blue);color:#fff' : 'background:#E3E8F3;color:var(--ink)'}">${k ? clsName(k) : t('allClasses')}</button>`).join('');
    const list = all.filter((f) => !facClass || (f.classes || []).includes(facClass));
    const subjects = [...new Set(list.map((f) => f.subject))].sort((a, b) => a.localeCompare(b, 'bn'));
    const card = (f) => `<div class="card" style="display:flex;gap:12px;align-items:center">${avatar(f, 56)}<div class="sp" style="min-width:0"><b>${esc(f.full_name)}</b><div class="muted">${esc(f.subject)}</div>${f.qualification ? `<div class="muted">${esc(f.qualification)}</div>` : ''}${f.experience ? `<div class="muted">${esc(f.experience)}</div>` : ''}</div></div>`;
    $app.innerHTML = top(t('tabFaculty'), t('facSub'), 'home') + `<main><div style="display:flex;gap:6px;overflow-x:auto;margin-bottom:12px">${chips}</div>${subjects.length ? subjects.map((sj) => `<h3 style="margin:12px 0 6px">${esc(sj)}</h3>` + list.filter((f) => f.subject === sj).map(card).join('')).join('') : `<div class="muted">${t('noFac')}</div>`}</main>${tabs('home')}`;
    window.__fc = (k) => { facClass = k; facultyScreen(); };
  }


  const rpcMsg = (e) => { const k = ['NOT_ALLOWED', 'NAME_NEEDED', 'PHONE_BAD', 'PHONE_TAKEN', 'PW_SHORT', 'TRX_BAD', 'TRX_USED', 'ALREADY_PAID', 'AMOUNT_BAD', 'METHOD_BAD'].find((x) => (e.message || '').includes(x)); return k ? t({ NOT_ALLOWED: 'peNo', NAME_NEEDED: 'nameNeed', PHONE_BAD: 'phoneBad', PHONE_TAKEN: 'peTaken', PW_SHORT: 'pwShort', TRX_BAD: 'feTrxBad', TRX_USED: 'feTrxUsed', ALREADY_PAID: 'feAlready', AMOUNT_BAD: 'feAmtBad', METHOD_BAD: 'feMethBad' }[k]) : e.message || t('err'); };
  let stEdit = false, stNew = false, feMon = null, feCls = null, feB = null, feAll = false;
  // ================= Search: typed or spoken, Bangla or English =================
  const NUMW = { 'শূন্য': 0, 'জিরো': 0, zero: 0, 'এক': 1, 'ওয়ান': 1, one: 1, 'দুই': 2, 'টু': 2, two: 2, 'তিন': 3, 'থ্রি': 3, three: 3, 'চার': 4, 'ফোর': 4, four: 4, 'পাঁচ': 5, 'পাচ': 5, 'ফাইভ': 5, five: 5, 'পঞ্চম': 5, 'ছয়': 6, 'সিক্স': 6, six: 6, 'ষষ্ঠ': 6, 'সাত': 7, 'সেভেন': 7, seven: 7, 'সপ্তম': 7, 'আট': 8, 'এইট': 8, eight: 8, 'অষ্টম': 8, 'নয়': 9, 'নাইন': 9, nine: 9, 'নবম': 9, 'দশ': 10, 'টেন': 10, ten: 10, 'দশম': 10, 'এগারো': 11, 'ইলেভেন': 11, 'একাদশ': 11, eleven: 11, 'বারো': 12, 'টুয়েলভ': 12, 'দ্বাদশ': 12, twelve: 12 };
  const SKIP = new Set(['স্যার', 'ম্যাডাম', 'sir', 'madam', 'শ্রেণি', 'শ্রেণী', 'শ্রেণির', 'শ্রেণীর', 'ক্লাস', 'ক্লাসের', 'class', 'খুঁজো', 'খোঁজো', 'খুঁজে', 'দাও', 'দেখাও', 'বের', 'করো', 'কর', 'নাম', 'আইডি', 'id', 'নম্বর', 'নাম্বার', 'মোবাইল', 'এবি', 'এ', 'বি', 'ab', 'ড্যাশ', 'ব্যাচ', 'ব্যাচের', 'স্টুডেন্ট', 'student', 'এর', 'কে', 'কি', 'একটু', 'আছে', 'কোথায়', 'চাই']);
  // one spelling for য় ড় ঢ় (they exist in two forms), Bangla digits to 0-9
  const sNorm = (x) => String(x || '').toLowerCase().normalize('NFC').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[.,।?!'"()\-_/·:ঃ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const NUMN = Object.fromEntries(Object.entries(NUMW).map(([k, v]) => [sNorm(k), v])), SKIPN = new Set([...SKIP].map(sNorm));
  // sound skeleton: রহিম = Rahim = Roheem
  const BNC = { 'ক': 'k', 'খ': 'k', 'গ': 'g', 'ঘ': 'g', 'ঙ': 'n', 'ং': 'n', 'চ': 'c', 'ছ': 'c', 'জ': 'j', 'ঝ': 'j', 'ঞ': 'n', 'ট': 't', 'ঠ': 't', 'ড': 'd', 'ঢ': 'd', 'ণ': 'n', 'ত': 't', 'থ': 't', 'দ': 'd', 'ধ': 'd', 'ন': 'n', 'প': 'p', 'ফ': 'p', 'ব': 'b', 'ভ': 'b', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 's', 'ষ': 's', 'স': 's', 'ড়': 'r', 'ঢ়': 'r', 'ৎ': 't' };
  const sKey = (w) => { if (/^(md|মো|মোহাম্মদ|মুহাম্মদ|মোহাম্মাদ|mo?u?hamm?[ae]d)$/.test(w)) return 'md';
    let r = '';
    if (/[\u0980-\u09FF]/.test(w)) r = [...sNorm(w).replace(/\u09AF\u09BC/g, '').replace(/[\u09A1\u09A2]\u09BC/g, 'র').replace(/ক্ষ/g, 'খ').replace(/্য/g, '').replace(/্ব/g, '')].map((c) => BNC[c] || '').join('');
    else r = w.replace(/([aeo])[wu](?![aeiou])/g, '$1').replace(/chh|ch/g, 'C').replace(/sh|ss/g, 's').replace(/ph|f/g, 'p').replace(/ng(?![aeiou])/g, 'n').replace(/x/g, 'k').replace(/[kq]/g, 'k').replace(/c/g, 'k').replace(/C/g, 'c').replace(/z/g, 'j').replace(/[vw]/g, 'b').replace(/[aeiouhy]/g, '').replace(/[^a-z]/g, '');
    return r.replace(/(.)\1+/g, '$1'); };
  const near1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1); };
  const sTokens = (q) => { const raw = sNorm(q).split(' ').filter(Boolean), out = []; let dbl = 1;
    raw.forEach((w) => { if (w === sNorm('ডাবল') || w === 'double') { dbl = 2; return; } const d = w in NUMN ? String(NUMN[w]) : /^\d+$/.test(w) ? w : null; if (d !== null) { out.push({ d: d.repeat(dbl) }); } else if (!SKIPN.has(w)) out.push({ w }); dbl = 1; });
    const r = []; let run = []; const flush = () => { const j = run.map((x) => x.d).join(''); if (run.length > 1 && j.length >= 3) r.push({ d: j }); else r.push(...run); run = []; };
    out.forEach((x) => { if (x.d !== undefined) run.push(x); else { flush(); r.push(x); } }); flush(); return r; };
  // get(item) -> { text: names and words, nums: ids and mobiles, cls: class }. Every spoken word must fit; closest first.
  function smartFind(list, q, get) {
    const tk = sTokens(q); if (!tk.length) return sNorm(q) ? list.slice() : [];
    const res = []; list.forEach((it) => { const g = get(it), ws = sNorm(g.text).split(' ').filter(Boolean), nums = (g.nums || []).map((x) => String(x || '').replace(/\D/g, '')).filter(Boolean); let score = 0;
      for (const x of tk) { let best = 0;
        if (x.d !== undefined) { if (x.d.length <= 2) { if (String(g.cls) === String(+x.d)) best = 3; else if (nums.some((n) => n.startsWith(x.d) || (n.length < 11 && +n.slice(-3) === +x.d))) best = 2; } else if (nums.some((n) => n.includes(x.d))) best = 4; else if (x.d.length === 3 && nums.some((n) => n.endsWith(x.d))) best = 4; }
        else for (const q1 of [x.w, x.w.length > 4 ? x.w.replace(/(ের|কে)$/, '') : x.w]) { const k = sKey(q1); for (const w of ws) { const v = w === q1 ? 5 : w.startsWith(q1) ? 4 : q1.length > 1 && w.includes(q1) ? 3 : 0; if (v > best) best = v; if (best < 2 && k) { const z = sKey(w); if (z === k) best = 2; else if (k.length > 2 && (z.startsWith(k) || (k.length > 3 && near1(z, k)))) best = Math.max(best, 1); } } }
        if (!best) return; score += best; }
      res.push([score, it]); });
    return res.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  }
  const ICO = { find: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>', x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>', mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3"/></svg>' };
  const sBox = (id, ph, val) => `<div class="sbw" id="${id}w"><div class="sb"><span class="sb-i">${ICO.find}</span><input id="${id}" type="text" enterkeyhint="search" autocomplete="off" placeholder="${esc(ph)}" value="${esc(val)}"><span class="sb-wv" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><button type="button" class="sb-b sb-x" id="${id}x" aria-label="${esc(t('sbClear'))}" style="display:${val ? 'grid' : 'none'}">${ICO.x}</button><button type="button" class="sb-b sb-m" id="${id}m" aria-label="${esc(t('sbMic'))}">${ICO.mic}</button></div><div class="sb-s" id="${id}s" role="status"></div></div>`;
  let sRec = null;
  // onText(text) redraws the list; count(text) tells how many entries fit, used to choose between the heard versions
  function wireBox(id, onText, count) {
    const $ = (k) => document.getElementById(id + k), inp = $(''), box = $('w'), say = (m) => { const e = $('s'); if (e) e.textContent = m || ''; };
    const put = (v) => { inp.value = v; $('x').style.display = v ? 'grid' : 'none'; onText(v); };
    inp.oninput = () => { say(''); put(inp.value); };
    const stop = () => { const r = sRec; sRec = null; if (r) { try { r.abort(); } catch (e) {} } if (box.classList) box.classList.remove('on'); inp.placeholder = ph; };
    const ph = inp.placeholder;
    $('x').onclick = () => { stop(); say(''); put(''); inp.focus(); };
    $('m').onclick = () => {
      if (sRec) { stop(); say(''); return; }
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { say(t('noVoice')); return; }
      const r = new SR(); sRec = r; r.lang = lang === 'bn' ? 'bn-BD' : 'en-IN'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
      let heard = false; say(''); inp.blur && inp.blur(); put(''); inp.placeholder = t('sbListen'); box.classList.add('on');
      const live = () => sRec === r;
      r.onresult = (ev) => { if (!live()) return; const a = ev.results[ev.results.length - 1], alts = Array.from(a).map((x) => x.transcript.trim()).filter(Boolean); if (!alts.length) return; heard = true;
        if (!a.isFinal) { put(alts[0]); return; }
        const pick = alts.find((x) => count(x) > 0) || alts[0]; stop(); put(pick); const n = count(pick); say(n ? t('sbFound').replace('{n}', num(n)) : t('sbNone').replace('{q}', pick)); };
      r.onerror = (ev) => { if (!live()) return; stop(); say(t(ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'sbDenied' : ev.error === 'network' ? 'sbNet' : 'sbAgain')); };
      r.onend = () => { if (!live()) return; stop(); if (!heard) say(t('sbAgain')); };
      try { r.start(); } catch (e) { stop(); say(t('sbAgain')); }
    };
  }
  window.addEventListener('hashchange', () => { if (sRec) { const r = sRec; sRec = null; try { r.abort(); } catch (e) {} } });
  const pGet = (p) => ({ text: [p.full_name, p.subject, p.class_level && !/^\d+$/.test(p.class_level) ? clsName(p.class_level) : '', p.school].filter(Boolean).join(' '), nums: [p.student_code, p.phone, p.guardian_phone], cls: p.class_level });

  // ================= Fees =================
  const dhToday = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10);
  const monName = (m) => new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(m + 'T00:00:00Z'));
  const dayMon = (d) => new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
  const tk = (n) => '৳' + num(String(n));
  const dLeft = (d) => d.amount - d.paid;
  const dLate = (d) => !d.settled && !(d.paid + d.pending >= d.amount) && dhToday() > d.due_on;
  const dPill = (d) => (d.settled ? (d.amount === 0 ? pill('p-ok', 'feWaived') : pill('p-ok', 'fePaid')) : d.pending ? pill('p-warn', 'feCheck') : dLate(d) ? pill('p-bad', 'feLate') : pill('p-warn', 'feDuePill'));
  const idTag = (code, late) => (late ? `<span class="idred">${esc(code || '')}</span>` : esc(code || ''));
  const METH = { bkash: 'feBkash', nagad: 'feNagad', cash: 'feCash' };
  const openDues = async (sid) => { if (!sid) return []; const { data } = await sb.from('dues').select('*').eq('student_id', sid).eq('settled', false).order('month'); return data || []; };
  function feeCard(ds) {
    if (!ds.length) return '';
    const late = ds.some(dLate), todo = ds.filter((d) => d.paid + d.pending < d.amount), sum = todo.reduce((a, d) => a + dLeft(d) - d.pending, 0);
    if (!todo.length) return `<a href="#/fee" class="card" style="display:block;text-decoration:none;background:#FDF0DC;border-color:#F3D9A8"><b style="color:#7A3A06">${t('feChecking')} ›</b></a>`;
    const by = todo.map((d) => d.due_on).sort()[0];
    return `<a href="#/fee" class="card" style="display:block;text-decoration:none;${late ? 'background:#E5484D;border-color:#E5484D;color:#fff' : 'background:#FDF0DC;border-color:#F3D9A8;color:#7A3A06'}"><b style="font-size:17px">${t(late ? 'feLateT' : 'feDueT')}: ${tk(sum)} ›</b><div style="font-size:14px;margin-top:4px">${late ? t('feLateH') : t('feBy').replace('{d}', dayMon(by))}</div></a>`;
  }
  async function feeScreen() {
    if (!['student', 'parent'].includes(me.role)) { location.hash = '#/home'; return; }
    const back = me.role === 'parent' ? 'progress' : 'home', on = me.role === 'parent' ? 'progress' : 'home';
    $app.innerHTML = top(t('feT'), '', back) + `<main>${t('loading')}</main>${tabs(on)}`;
    const sid = await kidId();
    const [dq, pq, fq] = await Promise.all([sb.from('dues').select('*').eq('student_id', sid).order('month', { ascending: false }).limit(60), sb.from('payments').select('*').eq('student_id', sid).order('created_at', { ascending: false }).limit(60), sb.from('fee_settings').select('*').eq('id', 1).maybeSingle()]);
    const ds = dq.data || [], fs = fq.data || {};
    const bids = [...new Set(ds.map((d) => d.batch_id))]; const { data: bs } = bids.length ? await sb.from('batches').select('*').in('id', bids) : { data: [] };
    const bm = Object.fromEntries((bs || []).map((b) => [b.id, b])), nm = (d) => (bm[d.batch_id] ? bm[d.batch_id].subject || bm[d.batch_id].name : '—');
    const todo = ds.filter((d) => !d.settled && !d.pending).reverse(), rest = ds.filter((d) => !todo.includes(d));
    const nums = [['bkash', fs.bkash], ['nagad', fs.nagad]].filter((x) => x[1]);
    let meth = nums.length ? nums[0][0] : '';
    const rej = (pq.data || []).find((p) => p.status === 'rejected' && todo.some((d) => d.id === p.due_id));
    $app.innerHTML = top(t('feT'), '', back) + `<main>
      ${rej ? `<div class="card" style="background:#FDE8E6;border-color:#F3B4B4;color:#B42318"><b>${t('feRej')}</b> ${rej.trx ? 'TrxID: ' + esc(rej.trx) : ''}</div>` : ''}
      ${todo.length ? `<div class="card"><b style="font-size:17px">${t('feWhich')}</b>${todo.map((d) => `<label class="row" style="padding:12px 0;border-top:1px solid #EEE;margin:8px 0 0;color:var(--ink);cursor:pointer"><input type="checkbox" class="fed" value="${d.id}" data-a="${dLeft(d)}" checked style="width:22px;height:22px;flex:none"><div class="sp"><b>${esc(nm(d))}</b><div class="muted">${monName(d.month)}</div></div><div style="text-align:right"><b>${tk(dLeft(d))}</b><div>${dPill(d)}</div></div></label>`).join('')}
        <div class="row" style="border-top:2px solid #111;padding-top:12px;margin-top:4px"><b class="sp">${t('feSum')}</b><b id="fesum" style="font-size:22px"></b></div></div>
      ${nums.length ? `<div class="card"><b>${t('feStep1')}</b><div id="fenum"></div></div>
      <div class="card"><b>${t('feStep2')}</b><label>TrxID</label><input id="fetrx" autocapitalize="characters" autocomplete="off" placeholder="${esc(t('feTrxPh'))}"><label>${t('feSender')}</label><input id="fesnd" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}"><div class="err" id="feerr"></div><button class="btn" id="fego" style="margin-top:10px">${t('feSend')}</button></div>` : `<div class="card muted">${t('feNoNum')}</div>`}` : `<div class="card" style="text-align:center"><b>✓ ${t(ds.some((d) => d.pending) ? 'feChecking' : 'feNone')}</b></div>`}
      ${rest.length ? `<div class="card"><b>${t('feHist')}</b>${rest.map((d) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;margin-top:8px"><div class="sp"><b>${esc(nm(d))}</b><div class="muted">${monName(d.month)}</div></div><div style="text-align:right"><b>${tk(d.amount)}</b><div>${dPill(d)}</div></div></div>`).join('')}</div>` : ''}</main>${tabs(on)}`;
    if (!todo.length || !nums.length) { return; }
    const pick = () => [...document.querySelectorAll('.fed')].filter((x) => x.checked);
    const sum = () => { document.getElementById('fesum').textContent = tk(pick().reduce((a, x) => a + +x.dataset.a, 0)); };
    const drawN = () => { const n = nums.find((x) => x[0] === meth)[1];
      document.getElementById('fenum').innerHTML = `<div style="display:flex;gap:8px;margin:10px 0">${nums.map((x) => `<button class="dchip ${x[0] === meth ? 'on' : ''}" onclick="__fm('${x[0]}')">${t(METH[x[0]])}</button>`).join('')}</div><div class="row"><b class="sp" style="font-size:22px;letter-spacing:.5px">${esc(n)}</b><button class="pill p-blue" id="fecp" style="border:0;cursor:pointer;font-family:inherit;padding:9px 14px" onclick="__fm('cp')">${t('adCopy')}</button></div><div class="muted" style="margin-top:6px">${t('feSendM')}</div>`; };
    window.__fm = async (k) => { if (k !== 'cp') { meth = k; return drawN(); } const n = nums.find((x) => x[0] === meth)[1]; try { await navigator.clipboard.writeText(n); document.getElementById('fecp').textContent = '✓'; } catch (e) { prompt(t('adCopy'), n); } };
    document.querySelectorAll('.fed').forEach((x) => { x.onchange = sum; }); sum(); drawN();
    document.getElementById('fego').onclick = async () => {
      const err = document.getElementById('feerr'), btn = document.getElementById('fego'), ids = pick().map((x) => x.value); err.textContent = '';
      if (!ids.length) { err.textContent = t('feWhich'); return; }
      btn.disabled = true; const { error } = await sb.rpc('submit_payment', { due_ids: ids, p_method: meth, p_trx: document.getElementById('fetrx').value, p_sender: document.getElementById('fesnd').value });
      if (error) { btn.disabled = false; err.textContent = rpcMsg(error); return; }
      alert(t('feSent')); feeScreen(); window.scrollTo(0, 0);
    };
  }
  // ---- Admin / assistant: Fees tab ----
  async function feesTab(c) {
    const { head, bar, isAdmin, byId, batches, slots, bm } = c;
    const cur = dhToday().slice(0, 7) + '-01'; if (!feMon) feMon = cur;
    const shell = (b) => { $app.innerHTML = head() + `<main>${bar}${b}</main>${tabs('admin')}`; };
    shell(t('loading')); if (feMon === cur) await sb.rpc('gen_dues');
    const [dq, pq, fq] = await Promise.all([fetchAll(() => sb.from('dues').select('*').eq('month', feMon).order('id')), sb.from('payments').select('*, dues(month,batch_id)').eq('status', 'pending').order('created_at').limit(300), sb.from('fee_settings').select('*').eq('id', 1).maybeSingle()]);
    if (adminTab !== 'fees') return;
    if (dq.error) return shell(`<div class="card">${esc(dq.error.message)}</div>`);
    const ds = (dq.data || []).filter((d) => byId[d.student_id]), fs = fq.data || {};
    const lvl = (b) => (b && b.class_level) || 'common', nm = (id) => (bm[id] ? bm[id].subject || bm[id].name : '—');
    const move = (n) => { const d = new Date(feMon + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
    window.__fe = async (act, v) => {
      let r = null;
      if (act === 'mon') { const m = move(+v); if (m > cur) return; feMon = m; }
      else if (act === 'cls') { feCls = v || null; feB = null; feAll = false; window.scrollTo(0, 0); }
      else if (act === 'b') feB = v || null;
      else if (act === 'all') feAll = !!v;
      else if (act === 'stu') { adminTab = 'student'; adminQ = ''; stCls = (byId[v] && byId[v].class_level) || null; stBatch = null; stNew = false; stEdit = false; stOne = v; window.scrollTo(0, 0); return adminScreen(); }
      else if (act === 'ok' || act === 'no') { if (act === 'no' && !confirm(t('feNoQ'))) return; r = await sb.rpc('staff_decide_payment', { p_ref: v, ok: act === 'ok' }); }
      else if (act === 'set') { const g = (x) => document.getElementById(x).value.replace(/\D/g, ''); const ok = (x) => !x || /^01\d{9}$/.test(x); if (!ok(g('febk')) || !ok(g('fenk'))) { alert(t('phoneBad')); return; }
        r = await sb.from('fee_settings').update({ bkash: g('febk') || null, nagad: g('fenk') || null }).eq('id', 1); if (!r.error) alert('✓ ' + t('dySaved')); }
      if (r && r.error) alert(rpcMsg(r.error));
      return r ? adminScreen() : feesTab(c);
    };
    const monBar = `<div class="card row" style="padding:10px"><button class="pill p-blue" style="border:0;font-size:20px;padding:6px 16px;cursor:pointer" onclick="__fe('mon','-1')">‹</button><b class="sp" style="text-align:center;font-size:17px">${monName(feMon)}</b><button class="pill p-blue" style="border:0;font-size:20px;padding:6px 16px;cursor:pointer;${feMon === cur ? 'opacity:.3' : ''}" onclick="__fe('mon','1')">›</button></div>`;
    const tot = (l) => { const a = l.reduce((x, d) => x + d.amount, 0), p = l.reduce((x, d) => x + Math.min(d.paid, d.amount), 0); return `<div class="card"><div class="row"><div class="sp"><div class="muted">${t('feGot')}</div><b style="font-size:22px;color:var(--ok)">${tk(p)}</b></div><div class="sp"><div class="muted">${t('feLeft')}</div><b style="font-size:22px;color:#B42318">${tk(a - p)}</b></div></div></div>`; };
    if (!feCls) {
      const g = {}; (pq.data || []).forEach((p) => { (g[p.ref] = g[p.ref] || []).push(p); });
      const pend = Object.values(g).map((l) => { const p = l[0], st = byId[p.student_id]; return `<div class="card" style="border-color:#F3D9A8"><div class="row"><div class="sp"><b>${esc(st ? st.full_name : '—')}</b><div class="muted">${esc(st ? st.student_code || '' : '')}</div></div><b style="font-size:20px">${tk(l.reduce((a, x) => a + x.amount, 0))}</b></div>
        <div class="muted" style="margin-top:6px">${l.map((x) => (x.dues ? esc(nm(x.dues.batch_id)) + ' · ' + monName(x.dues.month) : '')).join('<br>')}</div><div style="margin-top:6px">${t(METH[p.method])} · TrxID: <b>${esc(p.trx || '')}</b>${p.sender ? '<br>' + t('feFrom') + ': ' + esc(p.sender) : ''}</div>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn" style="flex:1;height:44px;background:var(--ok)" onclick="__fe('ok','${p.ref}')">${t('feOk')}</button><button class="btn" style="flex:none;width:110px;height:44px;background:#FDE8E6;color:#B42318" onclick="__fe('no','${p.ref}')">${t('feNo')}</button></div></div>`; }).join('');
      const noFee = batches.filter((b) => b.status === 'active' && !b.fee);
      return shell(`${pend ? `<h3 style="margin:4px 0 0">${t('feVerify')} (${num(Object.keys(g).length)})</h3><div class="muted">${t('feVerifyH')}</div>${pend}` : ''}${monBar}${tot(ds)}
        <div class="bvg">${[...ADM_KEYS, 'common'].map((k) => { const l = ds.filter((d) => lvl(bm[d.batch_id]) === k); const n = new Set(l.filter((d) => !d.settled).map((d) => d.student_id)).size; return `<div class="bvt" onclick="__fe('cls','${k}')"><div class="bvn">${/^\d+$/.test(k) ? num(k) : lvlName(k)}</div><div class="muted" style="${n ? 'color:#B42318;font-weight:700' : ''}">${n ? num(n) + ' ' + t('feNleft') : l.length ? '✓ ' + t('feAllPaid') : '—'}</div></div>`; }).join('')}</div>
        ${noFee.length ? `<div class="card" style="background:#FDF0DC;border-color:#F3D9A8"><b>${t('feNoFee')}</b>${noFee.map((b) => `<div class="row" style="margin-top:8px"><div class="sp">${esc(lvlName(lvl(b)) + ' · ' + (b.subject || b.name))}</div></div>`).join('')}</div>` : ''}
        ${isAdmin ? `<div class="card"><b>${t('feSet')}</b><div class="muted" style="font-size:13px">${t('feSetH')}</div><label>${t('feBkash')}</label><input id="febk" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}" value="${esc(fs.bkash || '')}"><label>${t('feNagad')}</label><input id="fenk" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}" value="${esc(fs.nagad || '')}"><button class="btn" style="margin-top:12px" onclick="__fe('set')">${t('fSave')}</button></div>` : ''}`);
    }
    const inC = ds.filter((d) => lvl(bm[d.batch_id]) === feCls), bs = batches.filter((b) => inC.some((d) => d.batch_id === b.id));
    if (feB && !bs.some((b) => b.id === feB)) feB = null;
    const l0 = inC.filter((d) => !feB || d.batch_id === feB), l = l0.filter((d) => feAll || !d.settled).sort((a, b) => (dLate(b) - dLate(a)) || byId[a.student_id].full_name.localeCompare(byId[b.student_id].full_name, 'bn'));
    const chip = (on, act, id, txt) => `<button class="dchip ${on ? 'on' : ''}" style="flex:none;white-space:nowrap" onclick="__fe('${act}','${id}')">${txt}</button>`;
    shell(`<div class="bvcr"><a onclick="__fe('cls','')">${t('feTab')}</a> › <b>${lvlName(feCls)}</b></div>${monBar}${bs.length ? `<div class="dayst">${chip(!feB, 'b', '', t('pgAll'))}${bs.map((b) => chip(feB === b.id, 'b', b.id, esc(`${b.subject || b.name} · ${slotLines(slots, b)[0]}`))).join('')}</div>` : ''}${tot(l0)}
      <div style="display:flex;gap:8px">${chip(!feAll, 'all', '', t('feDuePill') + ' · ' + num(l0.filter((d) => !d.settled).length))}${chip(feAll, 'all', '1', t('pgAll') + ' · ' + num(l0.length))}</div>
      ${l.length ? `<div class="card" style="padding-top:4px">${l.map((d) => { const p = byId[d.student_id]; return `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;cursor:pointer" onclick="__fe('stu','${p.id}')"><div class="sp" style="min-width:0"><b>${esc(p.full_name)}</b><div class="muted">${idTag(p.student_code, dLate(d))} · ${esc(nm(d.batch_id))}</div></div><div style="text-align:right"><b>${tk(d.settled ? d.amount : dLeft(d))}</b><div>${dPill(d)}</div></div></div>`; }).join('')}</div>` : `<div class="card muted">${t(l0.length ? 'feAllPaid' : 'feNoDue')}</div>`}`);
  }
  // Fee block on a student's page (office)
  function stuFee(c, p) {
    const { isAdmin, bm } = c, l = (c.dues || []).filter((d) => d.student_id === p.id).sort((a, b) => (a.month < b.month ? -1 : 1));
    const nm = (d) => (bm[d.batch_id] ? bm[d.batch_id].subject || bm[d.batch_id].name : '—'), sum = l.reduce((a, d) => a + dLeft(d) - d.pending, 0);
    const msg = `${t('feRem1').replace('{n}', p.full_name)}\n${l.map((d) => `${nm(d)} · ${monName(d.month)}: ${tk(dLeft(d))}`).join('\n')}\n${t('feSum')}: ${tk(sum)}\n\n${t('feRem2')}\n${location.origin}`;
    window.__sf = async (act, id) => {
      let r; const g = (x) => document.getElementById(x).value;
      if (act === 'm') { document.getElementById('sftw').style.display = g('sfm') === 'cash' ? 'none' : 'block'; return; }
      if (act === 'take') { if (!confirm(`${p.full_name}\n${tk(+g('sfa') || 0)} · ${t(METH[g('sfm')])}\n${t('feTakeQ')}`)) return; r = await sb.rpc('staff_take_payment', { sid: p.id, p_method: g('sfm'), p_trx: g('sft'), p_amount: Math.round(+g('sfa')) || 0 }); }
      else if (act === 'due') { const d = l.find((x) => x.id === id); const v = prompt(`${nm(d)} · ${monName(d.month)}\n${t('feSetDue')}`, String(d.amount)); if (v === null || !/^\d+$/.test(v.trim())) return; r = await sb.rpc('admin_set_due', { did: id, new_amount: +v }); }
      else if (act === 'undo') { if (!confirm(t('feUndoQ'))) return; r = await sb.rpc('staff_decide_payment', { p_ref: id, ok: false }); }
      if (r.error) { alert(rpcMsg(r.error)); return; } adminScreen();
    };
    const hist = async () => { const { data } = await sb.from('payments').select('*, dues(month,batch_id)').eq('student_id', p.id).eq('status', 'approved').order('created_at', { ascending: false }).limit(30); const el = document.getElementById('sfh'); if (!el || !data || !data.length) return;
      const g = {}; data.forEach((x) => { (g[x.ref] = g[x.ref] || []).push(x); });
      el.innerHTML = `<b style="display:block;margin-top:16px">${t('feHist')}</b>` + Object.values(g).slice(0, 12).map((a) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;margin-top:6px"><div class="sp"><b>${tk(a.reduce((x, y) => x + y.amount, 0))}</b> · ${t(METH[a[0].method])}<div class="muted">${dm(a[0].created_at)} · ${a.map((x) => (x.dues ? esc(nm(x.dues)) + ' (' + monName(x.dues.month) + ')' : '')).join(', ')}${a[0].trx ? '<br>TrxID: ' + esc(a[0].trx) : ''}</div></div>${isAdmin ? `<button class="pill p-bad" style="border:0;cursor:pointer;font-family:inherit" onclick="__sf('undo','${a[0].ref}')">${t('feNo')}</button>` : ''}</div>`).join(''); };
    setTimeout(hist, 0);
    return `<div class="card"><b>${t('feTab')}</b>${l.length ? l.map((d) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;margin-top:6px"><div class="sp"><b>${esc(nm(d))}</b><div class="muted">${monName(d.month)}</div></div><div style="text-align:right"><b>${tk(dLeft(d))}</b><div>${dPill(d)}</div></div>${isAdmin && !d.pending ? `<button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit" onclick="__sf('due','${d.id}')">✎</button>` : ''}</div>`).join('')
      + (sum > 0 ? `<label>${t('feTake')}</label><div style="display:flex;gap:8px"><input id="sfa" type="number" inputmode="numeric" value="${sum}" style="flex:1"><select id="sfm" style="flex:1" onchange="__sf('m')">${['cash', 'bkash', 'nagad'].map((k) => `<option value="${k}">${t(METH[k])}</option>`).join('')}</select></div><div id="sftw" style="display:none"><label>TrxID</label><input id="sft" autocapitalize="characters" autocomplete="off"></div><button class="btn" style="margin-top:10px" onclick="__sf('take')">${t('feTakeB')}</button>${p.guardian_phone ? `<a class="btn" style="text-decoration:none;margin-top:8px;background:var(--ok)" target="_blank" rel="noopener" href="https://wa.me/88${esc(p.guardian_phone)}?text=${encodeURIComponent(msg)}">${t('feRemB')}</a>` : ''}` : `<div class="muted" style="margin-top:8px">${t('feGoVer')}</div>`)
      : `<div class="muted" style="margin-top:6px">✓ ${t('feNone')}</div>`}<div id="sfh"></div></div>`;
  }
  let adminTab = 'pending', adminQ = '', facEdit = null, tcOne = null, stCls = null, stBatch = null, stOne = null;
  let abC = { cnt: 0, pay: 0, par: false };
  // the server returns at most 1000 rows per call, so read page by page
  async function fetchAll(mk) {
    const data = [];
    for (let i = 0; ; i += 1000) { const r = await mk().range(i, i + 999); if (r.error) return r; data.push(...(r.data || [])); if (!r.data || r.data.length < 1000) return { data, error: null }; }
  }
  const CLASS_KEYS = ['5', '6', '7', '8', '9', '10', '11', '12', 'admission'];
  // ---- Teacher card (photo, subject, classes, bio): one form for the office and the teacher ----
  const kLabel = (c) => (c === 'admission' ? t('admissionOpt') : num(c));
  function cardForm(cur, base, own, cancel) {
    const v = cur || base || {}, sel = v.classes || [];
    return `<div class="card"><h3 style="margin-top:0">${t('tcCard')}</h3>
      <label style="margin-top:0">${t('facName')}</label><input id="fn" value="${esc(v.full_name || '')}">
      <label>${t('facSubject')}</label><input id="fs" list="subjList" value="${esc(v.subject || '')}"><datalist id="subjList">${['গণিত', 'উচ্চতর গণিত', 'পদার্থবিজ্ঞান', 'রসায়ন', 'জীববিজ্ঞান', 'ইংরেজি', 'বাংলা', 'আইসিটি', 'সাধারণ বিজ্ঞান', 'বাংলাদেশ ও বিশ্বপরিচয়'].map((x) => `<option value="${x}">`).join('')}</datalist>
      <label>${t('facClasses')}</label><div>${CLASS_KEYS.map((c) => `<label style="display:inline-flex;align-items:center;gap:6px;margin:6px 14px 6px 0;font-weight:600;color:var(--ink)"><input type="checkbox" class="fc" value="${c}" ${sel.includes(c) ? 'checked' : ''} style="width:20px;height:20px">${kLabel(c)}</label>`).join('')}</div>
      <label>${t('facQual')}</label><input id="fq" placeholder="${esc(t('facQualPh'))}" value="${esc(v.qualification || '')}">
      <label>${t('facExp')}</label><input id="fe" placeholder="${esc(t('facExpPh'))}" value="${esc(v.experience || '')}">
      <label>${t('facPhoto')}</label><input id="fpic" type="file" accept="image/*">
      <div class="err" id="ferr"></div><div style="display:flex;gap:8px;margin-top:10px"><button class="btn" id="fsave" style="flex:1">${t('fSave')}</button>${cancel ? `<button class="btn" style="flex:none;width:100px;background:#E3E8F3;color:var(--ink)" onclick="${cancel}">${t('fCancel')}</button>` : ''}</div></div>`;
  }
  // pid: the linked account (or null); own: the teacher is editing their own card
  function wireCard(cur, base, pid, own, done) {
    const $ = (x) => document.getElementById(x);
    $('fsave').onclick = async () => {
      const err = $('ferr'), b = $('fsave'); err.textContent = '';
      const rec = { full_name: $('fn').value.trim(), subject: $('fs').value.trim(), classes: [...document.querySelectorAll('.fc:checked')].map((x) => x.value), qualification: $('fq').value.trim() || null, experience: $('fe').value.trim() || null };
      if (!rec.full_name || !rec.subject || !rec.classes.length) { err.textContent = t('tcNeed'); return; }
      b.disabled = true; let id = cur ? cur.id : null, e;
      if (!cur || !cur.photo_url) { if (base && base.photo_url) rec.photo_url = base.photo_url; }
      if (cur) e = (await sb.from('faculty').update(rec).eq('id', id)).error;
      else { const r = await sb.from('faculty').insert({ ...rec, active: !pid, ...(pid ? { profile_id: pid } : {}) }).select('id').single(); e = r.error; id = r.data && r.data.id; }
      if (e) { err.textContent = e.message; b.disabled = false; return; }
      const pic = $('fpic').files[0];
      if (pic) { try {
        if (own) await uploadAvatar(me.id, pic);
        else { const blob = await shrink(pic, 480), path = `faculty/${id}.jpg`; const up = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' }); if (up.error) throw up.error;
          await sb.from('faculty').update({ photo_url: sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?v=' + Date.now() }).eq('id', id); }
      } catch (x) { alert(t('tcPicErr')); } }
      done(id);
    };
  }
  async function myCardScreen() {
    if (me.role !== 'teacher') { location.hash = '#/home'; return; }
    const on = 'mine', nav = me.approved ? tabs(on) : ''; const hd = top(t('tcMine'), '', 'mine');
    $app.innerHTML = hd + `<main>${t('loading')}</main>${nav}`;
    const { data: cur } = await sb.from('faculty').select('*').eq('profile_id', me.id).maybeSingle();
    $app.innerHTML = hd + `<main><div class="muted">${t(cur && cur.active ? 'tcOnT' : 'tcOffT')}</div>${cardForm(cur, me, true, '')}</main>${nav}`;
    wireCard(cur, me, me.id, true, async () => { alert('✓ ' + t('dySaved')); await boot(); location.hash = '#/mine'; });
  }
  // ---- Teachers: account + card in one place ----
  function teachersTab(c) {
    const { head, bar, isAdmin, people, faculty, batches, slots, searchBox, wireSearch } = c;
    const accs = people.filter((p) => p.role === 'teacher'), fOf = (id) => faculty.find((f) => f.profile_id === id) || null;
    const all = [...accs.map((p) => ({ k: 'p' + p.id, p, f: fOf(p.id) })), ...faculty.filter((f) => !accs.some((p) => p.id === f.profile_id)).map((f) => ({ k: 'f' + f.id, p: null, f }))];
    const nm = (x) => (x.f || x.p).full_name || '', sub = (x) => (x.f || x.p).subject || '', pic = (x) => ({ full_name: nm(x), photo_url: (x.f && x.f.photo_url) || (x.p && x.p.photo_url) });
    const pills = (x) => [x.p && !x.p.approved ? pill('p-bad', 'tcWait') : '', x.p && x.p.suspended ? pill('p-bad', 'suPill') : '', x.f && x.f.active ? pill('p-ok', 'tcOn') : '', x.p ? '' : pill('p-warn', 'tcNoAcc')].filter(Boolean).join(' ');
    const show = (b) => { $app.innerHTML = head() + `<main>${bar}${b}</main>${tabs('admin')}`; };
    window.__tc = async (act, v, el) => {
      let e = null; const x = all.find((z) => z.k === tcOne);
      if (act === 'one') { tcOne = v || null; facEdit = null; window.scrollTo(0, 0); return teachersTab(c); }
      if (act === 'new' || act === 'ed') { if (act === 'new') tcOne = null; facEdit = v || null; window.scrollTo(0, 0); return teachersTab(c); }
      if (act === 'home') {
        if (!x.f || !(x.f.classes || []).length) { alert(t('tcFirst')); facEdit = 'one'; return teachersTab(c); }
        e = (await sb.from('faculty').update({ active: !x.f.active }).eq('id', x.f.id)).error; }
      if (act === 'link') { const pid = el.value; if (!pid) return; const own = fOf(pid), p = accs.find((z) => z.id === pid);
        if (!confirm(`${x.f.full_name} = ${p.full_name}\n${t('tcLinkQ')}`)) { el.value = ''; return; }
        if (own) { e = (await sb.from('faculty').update({ active: x.f.active, photo_url: own.photo_url || x.f.photo_url }).eq('id', own.id)).error; if (!e) e = (await sb.from('faculty').delete().eq('id', x.f.id)).error; }
        else e = (await sb.from('faculty').update({ profile_id: pid }).eq('id', x.f.id)).error;
        if (!e) tcOne = 'p' + pid; }
      if (e) alert(e.message || t('err')); adminScreen();
    };
    if (facEdit === 'new') { show(`<div class="muted">${t('tcNewH')}</div>` + cardForm(null, null, false, "__tc('new','')")); return wireCard(null, null, null, false, (id) => { facEdit = null; tcOne = 'f' + id; adminScreen(); }); }
    const x = tcOne && all.find((z) => z.k === tcOne);
    if (x && facEdit) { show(cardForm(x.f, x.p, false, "__tc('ed','')")); return wireCard(x.f, x.p, x.p && x.p.id, false, () => { facEdit = null; adminScreen(); }); }
    if (x) {
      const { p, f } = x, B = (cls, js, k) => `<button class="pill ${cls}" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="${js}">${t(k)}</button>`;
      const bs = p ? batches.filter((b) => (b.staff_ids || []).includes(p.id) || slots.some((z) => z.batch_id === b.id && z.teacher_id === p.id)) : [];
      return show(`<div class="bvcr"><a onclick="__tc('one','')">‹ ${t('back')}</a></div>
        ${p && !p.approved ? `<div class="card" style="border-color:#F3B4B4;background:#FFF5F5"><b>${t('tcWait')}</b>${isAdmin ? `<button class="btn" style="margin-top:10px;background:var(--ok)" onclick="__adm('apT','${p.id}')">${t('approve')}</button>` : ''}</div>` : ''}
        <div class="card"><div class="row" style="gap:14px;align-items:center">${avatar(pic(x), 64)}<div class="sp"><b style="font-size:19px">${esc(nm(x))}</b><div class="muted">${esc(sub(x))}</div>${pills(x) ? `<div style="margin-top:4px">${pills(x)}</div>` : ''}</div></div>
          ${f ? `<div style="margin-top:12px;border-top:1px solid #EEE;padding-top:10px">${[['facClasses', (f.classes || []).map(kLabel).join(', ')], ['facQual', f.qualification], ['facExp', f.experience]].map(([k, v]) => `<div style="margin-bottom:8px"><div class="muted" style="font-size:13px">${t(k)}</div><b>${esc(v || '—')}</b></div>`).join('')}</div>` : `<div class="muted" style="margin-top:12px">${t('tcNoCard')}</div>`}
          ${p && p.phone ? `<div class="row" style="border-top:1px solid #EEE;padding-top:10px"><div class="sp"><div class="muted" style="font-size:13px">${t('phone')}</div><b>${esc(p.phone)}</b></div><a class="pill p-ok" style="text-decoration:none;padding:9px 16px" href="tel:${esc(p.phone)}">${t('stCall')}</a></div>` : ''}
          <div style="margin-top:12px">${B('p-blue', "__tc('ed','one')", 'tcEdit')}</div></div>
        <div class="card row" style="cursor:pointer" onclick="__tc('home')"><div class="sp"><b>${t('tcHome')}</b><div class="muted" style="font-size:13px">${t('tcHomeH')}</div></div><span style="flex:none;width:52px;height:30px;border-radius:99px;background:${f && f.active ? 'var(--ok)' : '#C9CCD3'};position:relative"><span style="position:absolute;top:3px;${f && f.active ? 'right' : 'left'}:3px;width:24px;height:24px;border-radius:50%;background:#fff"></span></span></div>
        ${p ? `<div class="card"><b>${t('tcBatches')}</b>${bs.map((b) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;margin-top:8px;cursor:pointer" onclick="__o2('${b.id}')"><div class="sp"><b>${esc(b.subject || b.name)}</b><div class="muted">${esc(lvlName(b.class_level || 'common') + ' · ' + slotLines(slots, b)[0])}</div></div><span class="muted" style="font-size:20px">›</span></div>`).join('') || `<div class="muted" style="margin-top:6px">${t('tcNoB')}</div>`}</div>`
        : `<div class="card"><b>${t('tcNoAcc')}</b><div class="muted" style="font-size:14px;margin:6px 0">${t('tcLinkH')}</div>${accs.length ? `<select onchange="__tc('link','',this)"><option value="">${t('tcLink')}</option>${accs.map((a) => `<option value="${a.id}">${esc(a.full_name + (a.phone ? ' · ' + a.phone : ''))}</option>`).join('')}</select>` : ''}</div>`}
        ${isAdmin || !p ? `<div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap">${p ? B('p-blue', `__adm('pw','${p.id}')`, 'pePw') + (p.suspended ? B('p-ok', `__adm('un','${p.id}')`, 'suOpen') : B('p-warn', `__adm('su','${p.id}')`, 'suDo')) + B('p-bad', `__adm('del','${p.id}')`, 'del') : B('p-bad', `__adm('fd','${f.id}')`, 'del')}</div></div>` : ''}`);
    }
    tcOne = null; facEdit = null;
    show(`<button class="btn" style="margin-bottom:12px" onclick="__tc('new','new')">＋ ${t('addFac')}</button>${searchBox}<div id="alist"></div>`);
    const tGet = (z) => ({ text: [nm(z), z.p && z.p.full_name, sub(z)].filter(Boolean).join(' '), nums: [z.p && z.p.phone] });
    wireSearch(() => { const q = adminQ.trim();
      const l = q ? smartFind(all, q, tGet) : all.slice().sort((a, b) => ((b.p && !b.p.approved ? 1 : 0) - (a.p && !a.p.approved ? 1 : 0)) || nm(a).localeCompare(nm(b), 'bn'));
      document.getElementById('alist').innerHTML = l.length ? `<div class="card" style="padding-top:4px">${l.map((z) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;gap:12px;cursor:pointer" onclick="__tc('one','${z.k}')">${avatar(pic(z), 46)}<div class="sp" style="min-width:0"><b>${esc(nm(z))}</b><div class="muted">${esc(sub(z))}</div>${pills(z) ? `<div style="margin-top:3px">${pills(z)}</div>` : ''}</div><span class="muted" style="font-size:20px">›</span></div>`).join('')}</div>` : `<div class="muted">${t(q ? 'noUsers' : 'tcEmpty')}</div>`; }, (q) => smartFind(all, q, tGet).length);
  }
  window.__o2 = (id) => { adminTab = 'batches'; bvOne = id; bvRt = false; batchEdit = null; window.scrollTo(0, 0); adminScreen(); };

  // ---- New admission by the office ----
  function admitForm(c, show, bName, lvl) {
    const { batches } = c; let uid = null, madePw = '';
    const lv0 = CLASS_KEYS.includes(stCls) ? stCls : '';
    const picks = (k) => { const l = batches.filter((b) => b.status === 'active' && k && (b.class_level === k || !b.class_level || (k === '10' && b.class_level === 'ssc')));
      return l.length ? l.map((b) => `<label style="display:flex;align-items:center;gap:10px;margin:8px 0;font-weight:600;color:var(--ink)"><input type="checkbox" class="adb" value="${b.id}" ${stBatch === b.id ? 'checked' : ''} style="width:20px;height:20px;flex:none">${esc((b.class_level === k ? '' : lvlName(lvl(b)) + ' · ') + bName(b))}${b.fee ? ` · ৳${num(b.fee)}` : ''}</label>`).join('') : `<div class="muted">${t(k ? 'noBatch' : 'classNeed')}</div>`; };
    show(`<div class="bvcr"><a onclick="__st('new','')">‹ ${t('back')}</a></div><div class="card"><h3 style="margin-top:0">${t('adNew')}</h3>
      <label style="margin-top:0">${t('adName')}</label><input id="adn">
      <label>${t('classLbl')}</label><select id="adc"><option value="">—</option>${CLASS_KEYS.map((k) => `<option value="${k}" ${lv0 === k ? 'selected' : ''}>${clsName(k)}</option>`).join('')}</select>
      <label>${t('stGuard')}</label><input id="adg" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}">
      <label>${t('stOwn')}</label><input id="adp" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}"><div class="muted" style="font-size:13px;margin-top:4px">${t('adPhH')}</div>
      <label>${t('schoolLbl')}</label><input id="ads">
      <label>${t('adBatch')}</label><div id="adbs">${picks(lv0)}</div>
      <div class="err" id="aderr"></div><button class="btn" id="adgo" style="margin-top:12px">${t('adGo')}</button></div>`);
    const $ = (x) => document.getElementById(x);
    $('adc').onchange = () => { $('adbs').innerHTML = picks($('adc').value); };
    $('adgo').onclick = async () => {
      const err = $('aderr'), btn = $('adgo'); err.textContent = '';
      const nm = $('adn').value.trim(), cl = $('adc').value, ph = $('adp').value.replace(/\D/g, ''), gp = $('adg').value.replace(/\D/g, ''), ok = /^01\d{9}$/;
      if (!nm) { err.textContent = t('nameNeed'); return; }
      if (!cl) { err.textContent = t('classNeed'); return; }
      if (!ok.test(gp)) { err.textContent = t('guardianBad'); return; }
      if (ph && !ok.test(ph)) { err.textContent = t('phoneBad'); return; }
      btn.disabled = true;
      if (!uid && ph) { const { data: ids } = await sb.rpc('login_ids', { ph }); if (ids && ids.length && !confirm(t('lgSame').replace('{id}', ids.join(', ').toUpperCase()))) { btn.disabled = false; return; } }
      if (!uid) {
        const r = new Uint32Array(3); crypto.getRandomValues(r); madePw = String(100000 + (r[0] % 900000));
        // a separate client, so the admin stays logged in
        const sb2 = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'amb_admit' } });
        const { data, error } = await sb2.auth.signUp({ email: `tmp-${r[1].toString(36)}${r[2].toString(36)}@${cfg.EMAIL_DOMAIN}`, password: madePw, options: { data: { full_name: nm, phone: ph || null, lang, role: 'student', subject: '', class_level: cl, school: $('ads').value.trim(), guardian_phone: gp } } });
        if (error || !data.user) { btn.disabled = false; err.textContent = error && /registered|exists/i.test(error.message) ? t('adExists') : (error && error.message) || t('err'); return; }
        uid = data.user.id;
      }
      const { data: login, error: e2 } = await sb.rpc('staff_admit', { uid, batch_ids: [...document.querySelectorAll('.adb:checked')].map((x) => x.value) });
      if (e2) { btn.disabled = false; err.textContent = t('adHalf') + ' ' + rpcMsg(e2); return; }
      const msg = `${t('adMsg1')}\n${nm} · ${clsName(cl)}\n\n${t('adMsg2')}: ${location.origin}\n${t('pePwLogin')}: ${String(login).toUpperCase()}\n${t('pw')}: ${madePw}\n\n${t('lgMsg')}\n${t('adMsg3')}`;
      show(`<div class="card"><h3 style="margin-top:0">✓ ${t('adDone')}</h3><div style="white-space:pre-line;background:var(--soft);border-radius:14px;padding:14px">${esc(msg)}</div><div class="muted" style="font-size:13px;margin-top:8px">${t('adOnce')}</div>
        <button class="btn" id="adcp" style="margin-top:12px">${t('adCopy')}</button>
        <a class="btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none;margin-top:8px;background:var(--ok)" target="_blank" rel="noopener" href="https://wa.me/88${gp}?text=${encodeURIComponent(msg)}">${t('adWa')}</a>
        <div style="display:flex;gap:8px;margin-top:14px"><button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="__st('new','1')">＋ ${t('adMore')}</button><button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="__st('new','')">${t('adList')}</button></div></div>`);
      window.scrollTo(0, 0);
      $('adcp').onclick = async () => { try { await navigator.clipboard.writeText(msg); $('adcp').textContent = '✓ ' + t('adCopied'); } catch (x) { prompt(t('adCopy'), msg); } };
    };
  }

  // ---- Students: class -> batch -> student ----
  function studentsTab(c) {
    const { head, bar, isAdmin, people, byId, batches, slots, bm, enrolls, searchBox, wireSearch } = c;
    const studs = people.filter((p) => p.role === 'student');
    const inB = {}, anyB = new Set(); enrolls.forEach((e) => { if (e.status === 'approved') (inB[e.student_id] = inB[e.student_id] || []).push(e); if (e.status !== 'rejected') anyB.add(e.student_id); });
    const late = new Set((c.dues || []).filter(dLate).map((d) => d.student_id));
    const lvl = (b) => b.class_level || 'common';
    const has = (p, f) => (inB[p.id] || []).some((e) => bm[e.batch_id] && f(bm[e.batch_id]));
    const inCls = (p, k) => p.class_level === k || ((k === 'ssc' || k === 'common') && has(p, (b) => lvl(b) === k));
    const of = (k) => (k === 'none' ? studs.filter((p) => !anyB.has(p.id)) : k === 'nocls' ? studs.filter((p) => !p.class_level) : studs.filter((p) => inCls(p, k)));
    const kName = (k) => (k === 'none' ? t('stNoB') : k === 'nocls' ? t('stNoCls') : lvlName(k));
    const bName = (b) => `${b.subject || b.name} · ${slotLines(slots, b)[0]}`;
    const sRow = (p) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;gap:12px;align-items:center;cursor:pointer" onclick="__st('one','${p.id}')">${avatar(p, 42)}<div class="sp" style="min-width:0"><b>${esc(p.full_name)}</b><div class="muted">${idTag(p.student_code, late.has(p.id))}</div></div>${p.suspended ? pill('p-bad', 'suPill') : ''}<span class="muted" style="font-size:20px">›</span></div>`;
    const listHtml = (l, ranked) => (l.length ? `<div class="card" style="padding-top:4px">${(ranked ? l : l.slice()).sort(ranked ? () => 0 : (a, b) => (a.full_name || '').localeCompare(b.full_name || '', 'bn')).map(sRow).join('')}</div>` : `<div class="muted">${t('noUsers')}</div>`);
    const show = (body) => { $app.innerHTML = head() + `<main>${bar}${body}</main>${tabs('admin')}`; };
    window.__st = async (act, v, el) => {
      let e = null;
      if (act === 'cls') { stCls = v || null; stBatch = null; stOne = null; }
      else if (act === 'b') { stBatch = v || null; }
      else if (act === 'ed') { stEdit = !!v; return studentsTab(c); }
      else if (act === 'save') { const g = (x) => document.getElementById(x).value; const r = await sb.rpc('staff_update_person', { uid: stOne, p_name: g('pen'), p_phone: g('pep'), p_guardian: g('peg'), p_school: g('pes') }); if (r.error) { document.getElementById('peerr').textContent = rpcMsg(r.error); return; } stEdit = false; }
      else if (act === 'new') { stNew = !!v; window.scrollTo(0, 0); return v ? studentsTab(c) : adminScreen(); }
      else if (act === 'one') { stNew = false; stEdit = false; stOne = v || null; window.scrollTo(0, 0); }
      else if (act === 'add') { const bid = el.value; if (!bid) return; el.disabled = true;
        const old = enrolls.find((x) => x.student_id === stOne && x.batch_id === bid);
        e = old ? (await sb.from('enrollments').update({ status: 'approved' }).eq('id', old.id)).error : (await sb.from('enrollments').insert({ student_id: stOne, batch_id: bid, status: 'approved' })).error; }
      else if (act === 'rem') { if (!confirm(t('stRemQ'))) return; e = (await sb.from('enrollments').update({ status: 'rejected' }).eq('id', v)).error; }
      else if (act === 'lvl') { if (!el.value) return; const r = await sb.from('profiles').update({ class_level: el.value }).eq('id', stOne).select('id'); e = r.error || (r.data.length ? null : { message: t('err') }); }
      if (e) alert(e.message || t('err'));
      return ['cls', 'b', 'one'].includes(act) ? studentsTab(c) : adminScreen();
    };
    if (stNew) return admitForm(c, show, bName, lvl);
    const p = stOne && studs.find((x) => x.id === stOne);
    if (p) {
      const tel = (lbl, n) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;align-items:center"><div class="sp"><div class="muted" style="font-size:13px">${lbl}</div><b>${n ? esc(n) : '—'}</b></div>${n ? `<a class="pill p-ok" style="text-decoration:none;padding:9px 16px" href="tel:${esc(n)}">${t('stCall')}</a>` : ''}</div>`;
      const mine = inB[p.id] || [], my = new Set(mine.map((e) => e.batch_id));
      const free = batches.filter((b) => b.status === 'active' && !my.has(b.id));
      const near = free.filter((b) => b.class_level === p.class_level || !b.class_level), far = free.filter((b) => !near.includes(b));
      const bo = (b) => `<option value="${b.id}">${esc(lvlName(lvl(b)) + ' · ' + bName(b))}</option>`;
      const par = people.filter((x) => x.role === 'parent' && x.parent_of === p.id);
      return show(`<div class="bvcr"><a onclick="__st('one','')">‹ ${t('back')}</a></div>
        <div class="card"><div class="row" style="gap:14px;align-items:center">${avatar(p, 60)}<div class="sp"><b style="font-size:19px">${esc(p.full_name)}</b>${p.suspended ? ' ' + pill('p-bad', 'suPill') : ''}<div class="muted">${idTag(p.student_code, late.has(p.id))}</div><div class="muted">${p.class_level ? clsName(p.class_level) : `<span style="color:#B42318">${t('stNoCls')}</span>`}${p.school ? ' · ' + esc(p.school) : ''}</div></div></div>
          ${stEdit ? `<div style="margin-top:10px"><label>${t('fullName')}</label><input id="pen" value="${esc(p.full_name)}"><label>${t('stOwn')}</label><input id="pep" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}" value="${esc(p.phone || '')}"><label>${t('stGuard')}</label><input id="peg" type="tel" inputmode="numeric" placeholder="${esc(t('phonePh'))}" value="${esc(p.guardian_phone || '')}"><label>${t('schoolLbl')}</label><input id="pes" value="${esc(p.school || '')}"><div class="err" id="peerr"></div><div style="display:flex;gap:8px;margin-top:10px"><button class="btn" style="flex:1" onclick="__st('save')">${t('fSave')}</button><button class="btn" style="flex:none;width:100px;background:#E3E8F3;color:var(--ink)" onclick="__st('ed','')">${t('fCancel')}</button></div></div>`
          : `<div style="margin-top:10px">${tel(t('stOwn'), p.phone)}${tel(t('stGuard') + (par.length ? ' · ' + esc(par[0].full_name) : ''), p.guardian_phone)}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="__st('ed','1')">✎ ${t('peEdit')}</button><button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="__adm('pw','${p.id}')">${t('pePw')}</button></div>`}
          <a class="btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none;margin-top:10px" href="#/progress/${p.id}">${t('pgOpen')}</a></div>
        ${stuFee(c, p)}
        <div class="card"><b>${t('stBatches')}</b>${mine.map((e) => { const b = bm[e.batch_id]; const by = isAdmin && byId[e.approved_by]; return `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;margin-top:8px"><div class="sp"><b>${esc(b ? b.subject || b.name : '—')}</b>${b ? `<div class="muted">${esc(lvlName(lvl(b)) + ' · ' + slotLines(slots, b)[0])}</div>` : ''}${by ? `<div class="muted" style="font-size:12px">${t('approvedBy')}: ${esc(by.full_name)}</div>` : ''}</div><button class="pill p-bad" style="border:0;cursor:pointer;font-family:inherit" onclick="__st('rem','${e.id}')">${t('stRem')}</button></div>`; }).join('') || `<div class="muted" style="margin-top:6px">${t('stNoB')}</div>`}
          <label>＋ ${t('stAdd')}</label><select onchange="__st('add','',this)"><option value="">—</option>${near.length ? `<optgroup label="${esc(t('stNear'))}">${near.map(bo).join('')}</optgroup>` : ''}${far.length ? `<optgroup label="${esc(t('stFar'))}">${far.map(bo).join('')}</optgroup>` : ''}</select></div>
        ${isAdmin ? `<div class="card"><label style="margin-top:0">${t('stChange')}</label><select onchange="__st('lvl','',this)"><option value="">—</option>${CLASS_KEYS.map((k) => `<option value="${k}" ${p.class_level === k ? 'selected' : ''}>${clsName(k)}</option>`).join('')}</select>
          <div style="display:flex;gap:8px;margin-top:16px"><button class="pill ${p.suspended ? 'p-ok' : 'p-warn'}" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="__adm('${p.suspended ? 'un' : 'su'}','${p.id}')">${t(p.suspended ? 'suOpen' : 'suDo')}</button><button class="pill p-bad" style="border:0;cursor:pointer;font-family:inherit;padding:10px 14px" onclick="__adm('del','${p.id}')">${t('del')}</button></div></div>` : ''}`);
    }
    stOne = null;
    const browse = () => {
      if (!stCls) {
        const nc = of('nocls').length, nb = of('none').length;
        const flag = (k, n) => (n ? `<div class="card bvc" onclick="__st('cls','${k}')"><div class="row"><div class="sp"><b>${kName(k)}</b></div><span class="bvr">${num(n)}</span><span class="muted" style="font-size:20px">›</span></div></div>` : '');
        return `<div class="muted" style="margin-bottom:10px">${t('stTotal')}: <b style="color:var(--ink)">${num(studs.length)}</b></div>` + flag('nocls', nc) + flag('none', nb)
          + `<div class="bvg" style="margin-top:12px">${[...ADM_KEYS, 'common'].map((k) => `<div class="bvt" onclick="__st('cls','${k}')"><div class="bvn">${/^\d+$/.test(k) ? num(k) : lvlName(k)}</div><div class="muted">${num(of(k).length)} ${t('bvStd')}</div></div>`).join('')}</div>`;
      }
      const bs = batches.filter((b) => b.status === 'active' && lvl(b) === stCls);
      if (stBatch && !bs.some((b) => b.id === stBatch)) stBatch = null;
      const nIn = (b) => studs.filter((x) => has(x, (z) => z.id === b.id)).length;
      const chip = (id, txt) => `<button class="dchip ${(stBatch || '') === id ? 'on' : ''}" style="flex:none;white-space:nowrap" onclick="__st('b','${id}')">${txt}</button>`;
      const l = stBatch ? studs.filter((x) => has(x, (z) => z.id === stBatch)) : of(stCls);
      return `<div class="bvcr"><a onclick="__st('cls','')">${t('studentsTab')}</a> › <b>${kName(stCls)}</b></div>${bs.length ? `<div class="dayst">${chip('', t('pgAll') + ' · ' + num(of(stCls).length))}${bs.map((b) => chip(b.id, esc(bName(b)) + ' · ' + num(nIn(b)))).join('')}</div>` : ''}${listHtml(l)}`;
    };
    show(`<button class="btn" style="margin-bottom:12px" onclick="__st('new','1')">＋ ${t('adNew')}</button>${searchBox}<div id="alist"></div>`);
    wireSearch(() => { document.getElementById('alist').innerHTML = adminQ.trim() ? listHtml(smartFind(studs, adminQ, pGet).slice(0, 60), true) : browse(); }, (q) => smartFind(studs, q, pGet).length);
  }

  async function adminScreen() {
    const isAdmin = me.role === 'admin';
    const head = () => top(t('adminT'), me.full_name, null, avatar(me, 44));
    // the tab bar is drawn at once with the last known counts, so it never disappears while data loads
    const tabLabel = { pending: 'pendTab', student: 'studentsTab', fees: 'feTab', teacher: 'tcTab', parent: 'parentsTab', assistant: 'tabAssist', ai: 'aiTabN', batches: 'tabBatches', routine: 'tabRoutine', classes: 'tabClasses', chapters: 'tabChapters' };
    const tabBar = () => { const l = (isAdmin ? ['pending', 'batches', 'routine', 'chapters', 'student', 'fees', 'teacher', 'parent', 'assistant', 'ai'] : ['pending', 'batches', 'routine', 'chapters', 'student', 'fees', 'teacher']).filter((k) => k !== 'parent' || abC.par);
      return `<div id="abar" class="nosb" data-tab="${adminTab}">${l.map((k) => { const n = k === 'pending' ? abC.cnt : k === 'fees' ? abC.pay : 0; return `<button ${adminTab === k ? 'data-on="1" aria-current="page"' : ''} onclick="__admTab('${k}')">${t(tabLabel[k])}${n ? ` <i>${num(n)}</i>` : ''}</button>`; }).join('')}</div>`; };
    $app.innerHTML = head() + `<main>${tabBar()}${t('loading')}</main>${tabs('admin')}`;
    const [pr, enAll, bt, fc, sl, csr, pyq, duq] = await Promise.all([
      fetchAll(() => sb.from('profiles').select('*').order('created_at', { ascending: false }).order('id')),
      fetchAll(() => sb.from('enrollments').select('*').order('id')),
      sb.from('batches').select('*'),
      sb.from('faculty').select('*').order('full_name'),
      sb.from('batch_slots').select('*'),
      sb.from('class_subjects').select('*').order('position'),
      sb.from('payments').select('ref').eq('status', 'pending').limit(500),
      adminTab === 'student' ? fetchAll(() => sb.from('dues').select('*').eq('settled', false).order('id')) : { data: [] }]);
    const payN = new Set((pyq.data || []).map((x) => x.ref)).size;
    if (pr.error) { $app.innerHTML = head() + `<main><div class="card">${esc(pr.error.message)}</div></main>${tabs('admin')}`; return; }
    const people = pr.data || []; const byId = Object.fromEntries(people.map((p) => [p.id, p]));
    const bm = Object.fromEntries((bt.data || []).map((b) => [b.id, b]));
    const enrolls = enAll.data || []; const faculty = fc.data || []; const batches = bt.data || []; const slots = sl.data || []; const csub = csr.data || [];
    const pendT = isAdmin ? people.filter((p) => p.role === 'teacher' && !p.approved) : [];
    const pendE = enrolls.filter((e) => e.status === 'pending' && byId[e.student_id]);
    const bq = isAdmin ? batches.filter((b) => b.status === 'pending' || (b.status === 'active' && b.pending)).length + slots.filter((s) => (!s.approved && !(bm[s.batch_id] && bm[s.batch_id].status === 'pending')) || (s.approved && s.pending)).length : 0;
    const cnt = pendT.length + pendE.length + bq;
    const clsTxt = (p) => (p.class_level ? (p.class_level === 'admission' ? t('admissionOpt') : t('classWord') + ' ' + num(p.class_level)) : '');
    const clsKey = (c) => (c === 'admission' ? t('admissionOpt') : num(c));
    const btn = (cls, act, id, label) => `<button class="pill ${cls}" style="border:0;cursor:pointer;font-family:inherit;margin:2px 0 2px 6px" onclick="__adm('${act}','${id}')">${t(label)}</button>`;
    const row = (p, actions, extra) => `<div class="card" style="display:flex;gap:12px;align-items:center">${avatar(p, 44)}<div class="sp" style="min-width:0"><b>${esc(p.full_name)}</b><div class="muted">${esc([p.student_code, p.role === 'teacher' ? p.subject : clsTxt(p), p.phone].filter(Boolean).join(' · '))}</div>${extra || ''}${p.role === 'parent' && p.parent_of && byId[p.parent_of] ? `<div class="muted">${t('childOf')}: ${esc(byId[p.parent_of].full_name)} (${esc(byId[p.parent_of].student_code || '')})</div>` : ''}</div><div style="flex:none;display:flex;flex-wrap:wrap;justify-content:flex-end;max-width:46%">${actions || ''}</div></div>`;
    const enrInfo = (p) => p.role !== 'student' ? '' : enrolls.filter((e) => e.student_id === p.id && e.status === 'approved').map((e) => { const b = bm[e.batch_id]; const by = byId[e.approved_by]; return `<div class="muted">✓ ${esc(b ? (b.subject || b.name) : '')}${by ? ` · ${t('approvedBy')}: ${esc(by.full_name)}` : ''}</div>`; }).join('');
    abC = { cnt, pay: payN, par: people.some((p) => p.role === 'parent') };
    const bar = tabBar();
    const searchBox = sBox('aq', t(adminTab === 'student' ? 'sbStu' : 'sbOth'), adminQ);
    const wireSearch = (draw, count) => { wireBox('aq', (v) => { adminQ = v; draw(); }, count); draw(); };

    if (adminTab === 'pending') {
      const body = (isAdmin ? `<h3 style="margin:4px 0 8px">${t('teacherReq')}</h3>` + (pendT.length ? pendT.map((p) => row(p, btn('p-ok', 'apT', p.id, 'approve') + btn('p-bad', 'del', p.id, 'del'), ((f) => (f ? `<div class="muted">${esc([f.qualification, f.experience].filter(Boolean).join(' · '))}</div>` : ''))(faculty.find((f) => f.profile_id === p.id)))).join('') : `<div class="muted" style="margin-bottom:10px">${t('nothingPending')}</div>`) : '')
        + `<h3 style="margin:14px 0 8px">${t('enrollReq')}</h3>` + (pendE.length ? pendE.map((e) => { const p = byId[e.student_id]; const b = bm[e.batch_id];
          return row(p, btn('p-ok', 'apE', e.id, 'approve') + btn('p-bad', 'rjE', e.id, 'reject'), `<div class="muted">→ <b style="color:var(--ink)">${esc(b ? (b.subject || b.name) : '')}</b></div>`); }).join('') : `<div class="muted">${t('nothingPending')}</div>`);
      $app.innerHTML = head() + `<main>${bar}${body}${isAdmin ? pendApprovals({ batches, slots, byId, bm }) : ''}</main>${tabs('admin')}`;
    } else if (['batches', 'routine', 'classes', 'chapters'].includes(adminTab)) {
      await officeTab({ head, bar, isAdmin, people, byId, batches, slots, bm, enrolls, csub });
    } else if (adminTab === 'student') {
      studentsTab({ head, bar, isAdmin, people, byId, batches, slots, bm, enrolls, searchBox, wireSearch, dues: duq.data || [] });
    } else if (adminTab === 'ai' && isAdmin) {
      await aiTab({ head, bar });
    } else if (adminTab === 'fees') {
      await feesTab({ head, bar, isAdmin, byId, batches, slots, bm });
    } else if (adminTab === 'teacher') {
      teachersTab({ head, bar, isAdmin, people, faculty, batches, slots, searchBox, wireSearch });
    } else {
      $app.innerHTML = head() + `<main>${bar}${searchBox}<div id="alist"></div>${adminTab === 'assistant' && isAdmin ? `<button class="btn" id="asb">＋ ${t('asAdd')}</button><div id="asr"></div>` : ''}</main>${tabs('admin')}`;
      const asb = document.getElementById('asb');
      if (asb) asb.onclick = () => { const el = document.getElementById('asr'); if (el.innerHTML) { el.innerHTML = ''; return; }
        const l = people.filter((p) => p.role === 'teacher' && !p.suspended).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '', 'bn'));
        el.innerHTML = `<div class="card" style="margin-top:12px"><b>${t('asPick')}</b>${l.length ? l.map((p) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;margin-top:8px;gap:12px;cursor:pointer" onclick="__adm('mkA','${p.id}')">${avatar(p, 44)}<div class="sp" style="min-width:0"><b>${esc(p.full_name)}</b><div class="muted">${esc([p.subject, p.phone].filter(Boolean).join(' · '))}</div></div>${p.approved ? '' : pill('p-warn', 'tcWait')}<span class="muted" style="font-size:20px">›</span></div>`).join('') : `<div class="muted" style="margin-top:8px">${t('asNone')}</div>`}</div>`;
        el.scrollIntoView && el.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      wireSearch(() => {
        const of = people.filter((p) => p.role === adminTab), list = adminQ.trim() ? smartFind(of, adminQ, pGet) : of;
        document.getElementById('alist').innerHTML = list.length ? list.map((p) => {
          let acts = '';
          if (isAdmin) {
            if (p.role === 'assistant') acts += btn('p-blue', 'mkT', p.id, 'asBack');
            acts += btn('p-blue', 'pw', p.id, 'pePw') + (p.suspended ? btn('p-ok', 'un', p.id, 'suOpen') : btn('p-warn', 'su', p.id, 'suDo')) + btn('p-bad', 'del', p.id, 'del');
          }
          return row(p, acts, (p.suspended ? pill('p-bad', 'suPill') : '') + enrInfo(p));
        }).join('') : `<div class="muted">${t('noUsers')}</div>`;
      }, (q) => smartFind(people.filter((p) => p.role === adminTab), q, pGet).length);
    }
    window.__admTab = (k) => { adminTab = k; adminQ = ''; facEdit = null; tcOne = null; batchEdit = null; slotEdit = null; bvOne = null; bvRt = false; chClass = null; chSubj = null; stCls = null; stBatch = null; stOne = null; stNew = false; feMon = null; feCls = null; feB = null; feAll = false; dayOff = 0; gridCls = ''; gridTeacher = ''; adminScreen(); };
    window.__adm = async (act, id) => {
      let err = null;
      if (act === 'apT') err = (await sb.from('profiles').update({ approved: true }).eq('id', id)).error;
      else if (act === 'apE') err = (await sb.from('enrollments').update({ status: 'approved' }).eq('id', id)).error;
      else if (act === 'rjE') err = (await sb.from('enrollments').update({ status: 'rejected' }).eq('id', id)).error;
      else if (act === 'mkA') { if (!confirm(byId[id].full_name + '\n' + t('asAsk'))) return; err = (await sb.from('profiles').update({ role: 'assistant', approved: true }).eq('id', id)).error; }
      else if (act === 'mkT') { if (!confirm(byId[id].full_name + '\n' + t('asBackAsk'))) return; err = (await sb.from('profiles').update({ role: 'teacher', approved: true }).eq('id', id)).error; }
      else if (act === 'del') { if (!confirm(t('delConfirm'))) return; err = (await sb.rpc('admin_delete_user', { uid: id })).error; }
      else if (act === 'pw') {
        const x = byId[id]; const r6 = new Uint32Array(1); crypto.getRandomValues(r6);
        const pw = prompt(x.full_name + '\n' + t('pePwAsk'), String(100000 + (r6[0] % 900000))); if (pw === null) return;
        const r = await sb.rpc('staff_set_password', { uid: id, pw: pw.trim() }); if (r.error) { alert(rpcMsg(r.error)); return; }
        prompt(t('pePwDone'), `${t('pePwLogin')}: ${r.data} · ${t('pw')}: ${pw.trim()}`); return;
      }
      else if (act === 'su' || act === 'un') { if (!confirm(t(act === 'su' ? 'suAsk' : 'suOpenAsk'))) return; const r = await sb.rpc('admin_suspend', { uid: id, stop: act === 'su' }); if (r.error) { alert(rpcMsg(r.error)); return; } if (act === 'su' && byId[id].role === 'teacher') await sb.from('faculty').update({ active: false }).eq('profile_id', id); }
      else if (act === 'fd') { if (!confirm(t('delFacConfirm'))) return; err = (await sb.from('faculty').delete().eq('id', id)).error; }
      if (err) { alert(err.message || t('err')); return; }
      if (['del', 'mkA', 'fd'].includes(act)) { stOne = null; tcOne = null; }
      adminScreen();
    };
  }

  function pendingScreen() {
    $app.innerHTML = `${top(t('pendT'), me.full_name)}<main><div class="card"><div style="text-align:center;padding:8px 0">${avatar(me, 72).replace('<div style="flex:none">', '<div style="display:inline-block">')}<h3 style="margin:12px 0 6px">${t('pendH')}</h3><div class="muted">${t('pendMsg')}</div></div></div>
      <a class="btn" style="text-decoration:none" href="#/card">${t('tcWrite')}</a><div style="height:10px"></div><button class="btn ghost" id="rf">${t('recheck')}</button><div style="height:10px"></div><a href="#/logout" style="display:block;text-align:center;color:var(--blue);font-weight:600;text-decoration:none">${t('logout')}</a></main>`;
    document.getElementById('rf').onclick = async () => { await boot(); render(); };
  }

  let bClass = null;
  // ================= Student: batch tab, batch page, today's classes, more =================
  const kidId = async () => { if (me.role !== 'parent') return me.id; return me.parent_of || null; };
  const isExtra = (c) => !c.slot_id;
  // শনিবার, ২ জানুয়ারি, রাত ৯:০০ (short: শনি, ২ জানু, রাত ৯:০০)
  const dueT = (iso, long) => { const d = new Date(iso); if (isNaN(d)) return ''; const Z = 'Asia/Dhaka', [H, M] = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: Z }).format(d).split(':').map(Number), day = fmt(d.toISOString(), { weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', timeZone: Z }), c = `${H % 12 || 12}:${String(M).padStart(2, '0')}`; return lang === 'bn' ? `${day}, ${H < 4 ? 'রাত' : H < 6 ? 'ভোর' : H < 12 ? 'সকাল' : H < 15 ? 'দুপুর' : H < 18 ? 'বিকাল' : H < 20 ? 'সন্ধ্যা' : 'রাত'} ${num(c)}` : `${day}, ${c} ${H < 12 ? 'AM' : 'PM'}`; };
  const hm = (iso) => fmt(iso, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' });
  const dayT = (iso) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' });
  const classEnd = (c) => (c.ends_at ? new Date(c.ends_at) : new Date(new Date(c.starts_at).getTime() + 36e5));
  // join button: grey before the window, green from 30 min before start until end
  const joinBtn = (c) => {
    if (c.status === 'cancelled') return pill('p-bad', 'cancelledW');
    const now = Date.now(), st = new Date(c.starts_at).getTime();
    if (now > classEnd(c).getTime()) return c.record_url ? `<a class="pill p-ok" style="text-decoration:none" href="${esc(c.record_url)}" target="_blank" rel="noopener">${t('watchRec')}</a>` : '';
    if (now >= st - 30 * 60000) return c.meet_url ? `<a class="btn" style="display:inline-block;height:auto;padding:10px 18px;font-size:15px;text-decoration:none;background:var(--ok)" href="${esc(c.meet_url)}" target="_blank" rel="noopener">${t('joinNow')}</a>` : `<span class="pill p-warn">${t('noLinkYet')}</span>`;
    return `<span class="pill" style="background:#E3E8F3;color:var(--muted)">${t('startsAt')} ${hm(c.starts_at)}</span>`;
  };
  const clTag = (c) => (c.status === 'cancelled' ? '' : isExtra(c) ? ' ' + pill('p-warn', 'extraCls') : '');
  const clRow = (c, showDay) => `<div class="row" style="margin:10px 0"><div class="sp"><b>${esc(c.title)}</b>${clTag(c)}<div class="muted">${showDay ? dayT(c.starts_at) + ' · ' : ''}${hm(c.starts_at)}</div></div>${joinBtn(c)}</div>`;

  async function myBatchList() {
    const sid = await kidId(); if (!sid) return { ids: [], batches: [], sid: null };
    const { data: en } = await sb.from('enrollments').select('batch_id').eq('student_id', sid).eq('status', 'approved');
    const ids = (en || []).map((x) => x.batch_id);
    const { data: b } = ids.length ? await sb.from('batches').select('*').in('id', ids) : { data: [] };
    return { ids, batches: b || [], sid };
  }
  const schedOf = (rows) => (rows || []).slice().sort((x, y) => DAY_ORDER.indexOf(+x.day) - DAY_ORDER.indexOf(+y.day) || toMin(x.start_time) - toMin(y.start_time));
  const schedDays = (rows) => { const r = schedOf(rows); return r.length ? `${[...new Set(r.map((x) => dayName(x.day)))].join(', ')} · ${fmtT(r[0].start_time)}` : ''; };

  async function myBatchesScreen() {
    const isKid = me.role === 'parent';
    $app.innerHTML = top(t(isKid ? 'schedT' : 'batches'), '') + `<main>${t('loading')}</main>${tabs('batches')}`;
    const [mb, sch] = await Promise.all([myBatchList(), sb.rpc('batch_schedule')]);
    const sched = {}; ((sch && sch.data) || []).forEach((r) => { (sched[r.batch_id] = sched[r.batch_id] || []).push(r); });
    const { data: ex } = mb.ids.length ? await sb.from('classes').select('batch_id,slot_id,status,starts_at').in('batch_id', mb.ids).is('slot_id', null).neq('status', 'cancelled').gte('starts_at', new Date().toISOString()).lte('starts_at', new Date(Date.now() + 7 * 864e5).toISOString()) : { data: [] };
    const exSet = new Set((ex || []).map((x) => x.batch_id));
    const card = (x) => `<a href="#/batch/${x.id}" class="card" style="display:block;text-decoration:none;color:inherit;margin-bottom:10px"><div class="row"><div class="sp"><b style="font-size:16px">${esc(x.subject || x.name)}</b><div class="muted">${esc(x.name)}${x.class_level ? ' · ' + clsName(x.class_level) : ''}</div></div>${exSet.has(x.id) ? pill('p-warn', 'extraCls') : '<span class="muted">›</span>'}</div>${schedDays(sched[x.id]) ? `<div class="muted" style="margin-top:6px">${esc(schedDays(sched[x.id]))}</div>` : ''}</a>`;
    $app.innerHTML = top(t(isKid ? 'schedT' : 'batches'), '') + `<main>${mb.batches.length ? mb.batches.map(card).join('') : `<div class="muted" style="margin:8px 0">${t('noMyBatch')}</div>`}
      ${isKid ? '' : `<a href="#/findbatch" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700;margin-top:6px">＋ ${t('findBatch')} ›</a>`}</main>${tabs('batches')}`;
  }

  async function taughtHtml(bid, n) {
    const { data } = await sb.from('class_logs').select('*, chapters(name)').eq('batch_id', bid).order('taught_at', { ascending: false }).limit(n);
    const l = (data || []).filter((x) => x.chapters || x.topic);
    return l.length ? `<div class="card" style="margin-top:10px"><b>${t('dyList')}</b>${l.map((x) => `<div class="row" style="padding:10px 0;border-top:1px solid #EEE;margin-top:8px;align-items:flex-start"><div class="muted" style="width:76px;flex:none">${dm(x.taught_at)}</div><div class="sp"><b>${esc(x.chapters ? x.chapters.name : x.topic)}</b>${x.chapters && x.topic ? `<div class="muted">${esc(x.topic)}</div>` : ''}</div></div>`).join('')}</div>` : '';
  }

  window.__note = async (p) => { const w = window.open('', '_blank'); const { data, error } = await sb.storage.from('boards').createSignedUrl(p, 3600); if (error || !data) { if (w) w.close(); alert(t('err')); return; } if (w) w.location = data.signedUrl; else location.href = data.signedUrl; };
  async function batchPage(id) {
    $app.innerHTML = top('', '', 'batches') + `<main>${t('loading')}</main>${tabs('batches')}`;
    const nowIso = new Date().toISOString();
    const [bq, sch, up, past, hw] = await Promise.all([
      sb.from('batches').select('*').eq('id', id).maybeSingle(), sb.rpc('batch_schedule'),
      sb.from('classes').select('*').eq('batch_id', id).gte('starts_at', new Date(Date.now() - 36e5).toISOString()).lte('starts_at', new Date(Date.now() + 7 * 864e5).toISOString()).order('starts_at'),
      sb.from('classes').select('*').eq('batch_id', id).lt('starts_at', nowIso).or('record_url.not.is.null,note_path.not.is.null').order('starts_at', { ascending: false }).limit(10),
      sb.from('homeworks').select('*').eq('batch_id', id).order('due_at', { ascending: false }).limit(5)]);
    const b = bq.data; if (!b) { location.hash = '#/batches'; return; }
    const rows = ((sch && sch.data) || []).filter((r) => r.batch_id === id);
    const cls = (up.data || []).filter((c) => classEnd(c).getTime() > Date.now() || c.status === 'cancelled');
    const live = cls.filter((c) => c.status !== 'cancelled');
    const next = live[0], after = live[1];
    const nextCard = next ? `<div class="card" style="border-color:#D9D9DD;background:var(--soft)"><div class="muted" style="font-weight:700">${t('nextClass')}${clTag(next)}</div><div class="row" style="margin-top:8px"><div class="sp"><b style="font-size:17px">${esc(next.title)}</b><div class="muted">${dayT(next.starts_at)} · ${hm(next.starts_at)}</div></div>${joinBtn(next)}</div>${after ? `<div class="muted" style="margin-top:10px;border-top:1px solid #D9D9DD;padding-top:8px">${t('afterThat')}: ${dayT(after.starts_at)} · ${hm(after.starts_at)}${clTag(after)}</div>` : ''}</div>` : `<div class="card muted">${t('noNextClass')}</div>`;
    const canc = cls.filter((c) => c.status === 'cancelled');
    const taught = await taughtHtml(id, 10);
    $app.innerHTML = top(b.subject || b.name, [b.name, b.class_level ? clsName(b.class_level) : ''].filter(Boolean).join(' · '), 'batches') + `<main>
      ${nextCard}
      ${canc.length ? canc.map((c) => `<div class="card row" style="margin-top:10px"><div class="sp"><b>${esc(c.title)}</b><div class="muted">${dayT(c.starts_at)} · ${hm(c.starts_at)}</div></div>${joinBtn(c)}</div>`).join('') : ''}
      ${rows.length ? `<div class="card" style="margin-top:10px"><div class="muted" style="font-weight:700">${t('weekSched')}</div>${schedOf(rows).map((r) => `<div class="row" style="margin-top:6px"><div class="sp">${dayName(r.day)}</div><b>${fmtT(r.start_time)}</b></div>`).join('')}</div>` : ''}
      ${taught}
      ${(hw.data || []).length ? `<h3 style="margin:16px 0 8px">${t('batchHw')}</h3>${hw.data.map((h) => `<a href="#/submit/${h.id}" class="card row" style="text-decoration:none;color:inherit;margin-bottom:8px"><div class="sp"><b>${esc(h.title)}</b><div class="muted">${dueT(h.due_at)}</div></div><span class="muted">›</span></a>`).join('')}` : ''}
      ${(past.data || []).length ? `<h3 style="margin:16px 0 8px">${t('recordings')}</h3>${past.data.map((c) => `<div class="card row" style="margin-bottom:8px"><div class="sp"><b>${esc(c.title)}</b><div class="muted">${dayT(c.starts_at)}</div></div><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${c.note_path ? `<button class="pill p-blue" style="border:0;cursor:pointer;font-family:inherit" onclick="__note('${esc(c.note_path)}')">${t('bdNote')}</button>` : ''}${c.record_url ? `<a class="pill p-ok" style="text-decoration:none" href="${esc(c.record_url)}" target="_blank" rel="noopener">${t('watchRec')}</a>` : ''}</div></div>`).join('')}` : ''}
    </main>${tabs('batches')}`;
  }

  async function moreScreen() {
    $app.innerHTML = top(t('more'), me.full_name, null, avatar(me, 52, true)) + `<main>
      <a href="#/fee" class="card" style="display:block;text-decoration:none;color:inherit;font-weight:700;margin-bottom:10px">৳ ${t('feT')} ›</a>
      <div class="card" style="margin-bottom:10px"><div class="muted" style="margin-bottom:8px">${t('langLbl')}</div>${toggle(true)}</div>
      <a href="#/logout" class="card" style="display:block;text-decoration:none;color:var(--bad);font-weight:700">⎋ ${t('logout')}</a></main>${tabs('more')}`;
    const avin = document.getElementById('avin');
    if (avin) avin.onchange = async () => { if (!avin.files[0]) return; const ok = await uploadAvatar(me.id, avin.files[0]); if (ok) { await boot(); moreScreen(); } else alert(t('err')); };
  }

  // Extra (out-of-schedule) class: teacher / assistant / admin
  async function extraScreen() {
    if (!(me.role === 'teacher' || me.role === 'admin' || me.role === 'assistant')) { location.hash = '#/home'; return; }
    const back = me.role === 'teacher' ? 'mine' : 'admin';
    $app.innerHTML = top(t('extraT'), '', back) + `<main>${t('loading')}</main>${tabs(back)}`;
    const { data: bs } = await sb.from('batches').select('id,name,subject').eq('status', 'active').order('created_at');
    const d = new Date(Date.now() + 36e5); d.setMinutes(0, 0, 0); const loc = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    $app.innerHTML = top(t('extraT'), t('extraSub'), back) + `<main><div class="card">
      <label class="muted">${t('batchLbl')}</label><select id="xb" style="width:100%;height:46px;margin:4px 0 10px">${(bs || []).map((b) => `<option value="${b.id}">${esc(b.subject || b.name)} — ${esc(b.name)}</option>`).join('')}</select>
      <label class="muted">${t('titleLbl')}</label><input id="xt" style="width:100%;height:46px;margin:4px 0 10px" placeholder="${t('extraTitlePh')}">
      <label class="muted">${t('whenLbl')}</label><input id="xw" type="datetime-local" value="${loc}" style="width:100%;height:46px;margin:4px 0 10px">
      <label class="muted">${t('minsLbl')}</label><input id="xm" type="number" value="60" style="width:100%;height:46px;margin:4px 0 10px">
      <label class="muted">${t('meetLbl')}</label><input id="xu" placeholder="https://meet.google.com/…" style="width:100%;height:46px;margin:4px 0 12px">
      <div id="xe" style="color:var(--bad);margin-bottom:8px"></div><button class="btn" id="xg">${t('extraGo')}</button></div></main>${tabs(back)}`;
    document.getElementById('xg').onclick = async () => {
      const e = document.getElementById('xe'); e.textContent = '';
      const bid = document.getElementById('xb').value, w = document.getElementById('xw').value, mins = Math.max(10, +document.getElementById('xm').value || 60);
      const bt = (bs || []).find((x) => x.id === bid); const title = document.getElementById('xt').value.trim() || (bt ? (bt.subject || bt.name) : '');
      if (!bid || !w) { e.textContent = t('fillAll'); return; }
      const st = new Date(w); if (isNaN(st) || st.getTime() < Date.now() - 6e4) { e.textContent = t('pastTime'); return; }
      const url = document.getElementById('xu').value.trim();
      const { data: row, error } = await sb.from('classes').insert({ batch_id: bid, title, starts_at: st.toISOString(), ends_at: new Date(st.getTime() + mins * 60000).toISOString(), meet_url: url || null, status: 'scheduled' }).select('id').maybeSingle();
      if (error || !row) { e.textContent = t('err') + (error ? ' — ' + error.message : ''); return; }
      if (me.role === 'teacher') { const r = await sb.from('class_staff').insert({ class_id: row.id, teacher_id: me.id, sub_confirmed: true }); if (r.error) await sb.from('class_staff').insert({ class_id: row.id, teacher_id: me.id }); }
      alert(t('extraDone')); location.hash = '#/' + back;
    };
  }


  // ================= Home rows, find-batch (class grid + batch/teacher tabs), batch info =================
  let autoT = null;
  const autoScroll = (ids) => {
    clearInterval(autoT);
    const els = ids.map((i) => document.getElementById(i)).filter(Boolean); if (!els.length) return;
    const st = els.map(() => ({ pause: 0, loops: 0 }));
    els.forEach((el, i) => { const hold = () => { st[i].pause = Date.now() + 4000; }; if (el.addEventListener) ['touchstart', 'mousedown', 'wheel'].forEach((ev) => el.addEventListener(ev, hold, { passive: true })); });
    autoT = setInterval(() => { els.forEach((el, i) => { const s = st[i]; if (!el.isConnected || s.loops >= 3 || Date.now() < s.pause) return; if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) { s.loops++; el.scrollLeft = 0; } else el.scrollLeft += 1; }); }, 40);
  };
  const facCard = (f, wide) => `<div class="card" style="display:flex;gap:12px;align-items:center${wide ? ';flex:none;width:250px' : ''}">${avatar(f, 56)}<div class="sp" style="min-width:0"><b>${esc(f.full_name)}</b><div class="muted">${esc(f.subject)}</div>${f.qualification ? `<div class="muted">${esc(f.qualification)}</div>` : ''}${f.experience ? `<div class="muted">${esc(f.experience)}</div>` : ''}</div></div>`;
  const facFor = (all, cls) => all.filter((f) => !cls || cls === 'common' || (f.classes || []).includes(cls));
  const bCardLite = (x, sched, em, w) => { const e = em && em[x.id]; const sl = schedDays(sched[x.id]); return `<div class="card" onclick="location.hash='#/binfo/${x.id}'" style="${w ? `flex:none;width:${w}px` : 'margin-bottom:10px'};cursor:pointer"><div class="row"><div class="sp"><b style="font-size:16px">${esc(x.subject || x.name)}</b><div class="muted">${esc(x.name)} · ${x.class_level ? clsName(x.class_level) : t('forAll')}</div></div>${e ? (e.status === 'approved' ? pill('p-ok', 'enrolled') : e.status === 'pending' ? pill('p-warn', 'pendingApproval') : pill('p-bad', 'rejected')) : '<span class="muted">›</span>'}</div>${sl ? `<div class="muted" style="margin-top:6px">${esc(sl)}</div>` : ''}${x.fee ? `<div class="muted">${t('monthly')}: <b style="color:var(--ink)">৳ ${num(x.fee)}</b></div>` : ''}</div>`; };

  const heroHtml = (today, next) => {
    const live = today.filter((c) => c.status !== 'cancelled' && classEnd(c).getTime() > Date.now());
    const main = live[0] || null; const rest = today.filter((c) => c !== main);
    if (main) return `<div class="hero"><div class="k">${t('liveNow')}${clTag(main)}</div><div class="tt">${esc(main.title)}</div><div class="row"><div class="sp tm">${hm(main.starts_at)}</div>${joinBtn(main)}</div>${rest.length ? `<div class="sep">${rest.map((c) => clRow(c, false)).join('')}</div>` : ''}</div>`;
    if (next) return `<div class="hero"><div class="k">${t('noClass')}</div><div class="sep" style="border:0;margin:0;padding:0"><div class="k" style="margin-top:12px">${t('nextClass')}${clTag(next)}</div><div class="tt">${esc(next.title)}</div><div class="row"><div class="sp tm">${dayT(next.starts_at)} · ${hm(next.starts_at)}</div>${joinBtn(next)}</div></div></div>`;
    return `<div class="hero"><div class="k">${t('liveNow')}</div><div class="tt" style="font-size:17px">${t('noClass')}</div></div>`;
  };
  async function homeRows() {
    const [bq, en, sch, fq] = await Promise.all([sb.from('batches').select('*').eq('status', 'active').eq('is_open', true).order('created_at'), sb.from('enrollments').select('batch_id,status').eq('student_id', me.id), sb.rpc('batch_schedule'), sb.from('faculty').select('*').eq('active', true).order('full_name')]);
    const sched = {}; ((sch && sch.data) || []).forEach((r) => { (sched[r.batch_id] = sched[r.batch_id] || []).push(r); });
    const mine = new Set((en.data || []).map((e) => e.batch_id));
    const bs = (bq.data || []).filter((x) => !mine.has(x.id) && (!x.class_level || x.class_level === me.class_level));
    const fl = facFor(fq.data || [], me.class_level || '');
    const row = (id, items) => `<div id="${id}" style="display:flex;gap:10px;overflow-x:auto;padding-bottom:6px">${items}</div>`;
    return `${bs.length ? `<h3 style="margin:18px 0 8px">${t('myBatchRow')}</h3>${row('hmB', bs.map((x) => bCardLite(x, sched, null, 230)).join(''))}` : ''}
      ${fl.length ? `<a href="#/faculty" style="text-decoration:none;color:inherit"><h3 style="margin:18px 0 8px">${t('ourTeachers')} ›</h3></a>${row('hmF', fl.map((f) => facCard(f, true)).join(''))}` : ''}
      <a href="#/findbatch" class="card" style="display:block;text-decoration:none;color:var(--blue);font-weight:700;margin:14px 0">${t('moreClasses')} ›</a>`;
  }

  let fbClass = null, fbTab = 'b', fbSub = '';
  async function findBatchScreen() {
    $app.innerHTML = top(t('batchesT'), '', 'batches') + `<main>${t('loading')}</main>${tabs('batches')}`;
    if (!fbClass) fbClass = me.class_level || '9';
    const [b, en, sch, fq] = await Promise.all([sb.from('batches').select('*').eq('status', 'active').eq('is_open', true).order('created_at'), sb.from('enrollments').select('*').eq('student_id', me.id), sb.rpc('batch_schedule'), sb.from('faculty').select('*').eq('active', true).order('full_name')]);
    const em = Object.fromEntries((en.data || []).map((e) => [e.batch_id, e]));
    const sched = {}; ((sch && sch.data) || []).forEach((r) => { (sched[r.batch_id] = sched[r.batch_id] || []).push(r); });
    const list = (b.data || []).filter((x) => (fbClass === 'common' ? !x.class_level : x.class_level === fbClass));
    const grid = [...CLASS_KEYS, 'common'].map((k) => `<button onclick="__fc2('${k}')" style="border:0;border-radius:14px;padding:14px 4px;font:700 14px inherit;font-family:inherit;cursor:pointer;${fbClass === k ? 'background:var(--blue);color:#fff' : (me.class_level === k ? 'background:#E3E3E6;color:var(--blue)' : 'background:#E3E8F3;color:var(--ink)')}">${k === 'common' ? t('commonCourse') : clsName(k)}</button>`).join('');
    const tabBtn = (k, lbl) => `<button onclick="__ft('${k}')" style="flex:1;border:0;padding:10px;font:700 14px inherit;font-family:inherit;background:none;cursor:pointer;border-bottom:3px solid ${fbTab === k ? 'var(--blue)' : 'transparent'};color:${fbTab === k ? 'var(--blue)' : 'var(--muted)'}">${lbl}</button>`;
    let body;
    if (fbTab === 'b') body = list.length ? list.map((x) => bCardLite(x, sched, em)).join('') : `<div class="muted">${t('noBatch')}</div>`;
    else {
      let fl;
      if (fbClass === 'common') { const subs = new Set((b.data || []).filter((x) => !x.class_level).map((x) => x.subject)); fl = (fq.data || []).filter((f) => subs.has(f.subject)); }
      else fl = facFor(fq.data || [], fbClass);
      const subjects = [...new Set(fl.map((f) => f.subject))].sort((x, y) => String(x).localeCompare(String(y), 'bn'));
      if (fbSub && !subjects.includes(fbSub)) fbSub = '';
      const chips = ['', ...subjects].map((s, i) => `<button onclick="__fs(${i})" style="flex:none;border:0;border-radius:999px;padding:8px 14px;font:700 13px inherit;font-family:inherit;cursor:pointer;${fbSub === s ? 'background:var(--blue);color:#fff' : 'background:#E3E8F3;color:var(--ink)'}">${s ? esc(s) : t('allSubjects')}</button>`).join('');
      const shown = fl.filter((f) => !fbSub || f.subject === fbSub);
      body = `<div style="display:flex;gap:6px;overflow-x:auto;margin-bottom:12px">${chips}</div>${shown.length ? shown.map((f) => facCard(f)).join('<div style="height:10px"></div>') : `<div class="muted">${t('noFac')}</div>`}`;
      window.__fs = (i) => { fbSub = i === 0 ? '' : subjects[i - 1]; findBatchScreen(); };
    }
    $app.innerHTML = top(t('batchesT'), '', 'batches') + `<main><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">${grid}</div>
      <div style="display:flex;border-bottom:1px solid var(--line);margin-bottom:12px">${tabBtn('b', t('batches'))}${tabBtn('t', t('teachersTab'))}</div>${body}</main>${tabs('batches')}`;
    window.__fc2 = (k) => { fbClass = k; fbSub = ''; findBatchScreen(); };
    window.__ft = (k) => { fbTab = k; findBatchScreen(); };
  }

  async function batchInfo(id) {
    $app.innerHTML = top('', '', 'findbatch') + `<main>${t('loading')}</main>${tabs('batches')}`;
    const [bq, en, sch, fq] = await Promise.all([sb.from('batches').select('*').eq('id', id).maybeSingle(), sb.from('enrollments').select('*').eq('student_id', me.id).eq('batch_id', id), sb.rpc('batch_schedule'), sb.from('faculty').select('*').eq('active', true).order('full_name')]);
    const x = bq.data; if (!x) { location.hash = '#/findbatch'; return; }
    const e = (en.data || [])[0]; const rows = ((sch && sch.data) || []).filter((r) => r.batch_id === id);
    const fl = (fq.data || []).filter((f) => f.subject === x.subject && (!x.class_level || (f.classes || []).includes(x.class_level)));
    const act = e ? (e.status === 'approved' ? `<a href="#/batch/${id}" class="btn" style="display:block;text-align:center;text-decoration:none">${t('openBatch')}</a>` : e.status === 'pending' ? `<div class="pill p-warn">${t('pendingApproval')}</div>` : `<div class="pill p-bad">${t('rejected')}</div>`) : (me.role === 'student' ? `<button class="btn" id="jb">${t('reqJoin')}</button>` : '');
    $app.innerHTML = top(x.subject || x.name, [x.name, x.class_level ? clsName(x.class_level) : t('forAll')].join(' · '), 'findbatch') + `<main>
      <div class="card">${x.description ? `<div style="margin-bottom:10px">${esc(x.description)}</div>` : ''}${rows.length ? `<div class="muted" style="font-weight:700">${t('weekSched')}</div>${schedOf(rows).map((r) => `<div class="row" style="margin-top:6px"><div class="sp">${dayName(r.day)}</div><b>${fmtT(r.start_time)}</b></div>`).join('')}` : ''}${x.fee ? `<div class="row" style="margin-top:10px"><div class="sp muted">${t('monthly')}</div><b>৳ ${num(x.fee)}</b></div>` : ''}</div>
      <div style="margin:12px 0">${act}</div>
      ${fl.length ? `<h3 style="margin:16px 0 8px">${t('teachersTab')}</h3>${fl.map((f) => facCard(f)).join('<div style="height:10px"></div>')}` : ''}</main>${tabs('batches')}`;
    const jb = document.getElementById('jb');
    if (jb) jb.onclick = async () => { jb.disabled = true; const { error } = await sb.from('enrollments').insert({ student_id: me.id, batch_id: id }); if (error && error.code !== '23505') { alert(t('err')); jb.disabled = false; return; } batchInfo(id); };
  }

  // ---------- Router ----------
  async function boot() {
    const { data } = await sb.auth.getSession();
    if (!data.session) { me = null; return; }
    const { data: p, error } = await sb.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle();
    window.__bootErr = error ? (error.message || String(error)) : (p ? '' : 'NO_PROFILE_ROW');
    me = p;
    if (p && p.role === 'student' && /^01\d{9}@/.test(data.session.user.email || '')) { try { await sb.rpc('fix_my_login'); } catch (e) {} }
    try { const k = new Date().toISOString().slice(0, 10); if (p && localStorage.getItem('amb_dues') !== k) { const r = await sb.rpc('gen_dues'); if (!r.error) localStorage.setItem('amb_dues', k); } } catch (e) {}
    try { const k = new Date().toISOString().slice(0, 10); if (p && localStorage.getItem('amb_gen') !== k) { sb.rpc('generate_classes', { weeks: 4 }).then((r) => { if (!r.error) localStorage.setItem('amb_gen', k); }); } } catch (e) {}
    try { if (p && (p.lang === 'bn' || p.lang === 'en') && !localStorage.getItem('amb_lang')) lang = p.lang; } catch (e) {}
  }
  async function render() {
    const h = location.hash.replace(/^#\/?/, '') || 'splash'; const [r, id, id2] = h.split('/');
    document.documentElement.lang = lang;
    clearInterval(autoT);
    try {
      if (r === 'logout') { await sb.auth.signOut(); me = null; location.hash = '#/splash'; return; }
      if (r === 'splash') { if (me) { location.hash = '#/home'; return; } return splash(); }
      if (r === 'login') return login();
      if (r === 'signup') return signup();
      if (r === 'reset') return resetScreen();
      if (!me) { location.hash = '#/login'; return; }
      if (me.suspended) { $app.innerHTML = top(t('suT'), me.full_name) + `<main><div class="card" style="text-align:center"><b>${t('suMsg')}</b></div><a href="#/logout" class="btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none">${t('logout')}</a></main>`; return; }
      if (r === 'card') return await myCardScreen();
      if (me.role === 'teacher' && !me.approved) return pendingScreen();
      if (r === 'admin') { if (me.role !== 'admin' && me.role !== 'assistant') { location.hash = '#/home'; return; } return await adminScreen(); }
      if (r === 'home' && (me.role === 'admin' || me.role === 'assistant')) { location.hash = '#/admin'; return; }
      if (r === 'home' && me.role === 'teacher') { location.hash = '#/mine'; return; }
      if (r === 'home' && me.role === 'parent') { location.hash = '#/progress'; return; }
      if (r === 'index') return await indexScreen();
      if (r === 'mine') { chClass = null; chSubj = null; return await mineScreen(); }
      if (r === 'hws') { const D1 = (x) => { try { return decodeURIComponent(x || ''); } catch (e) { return x || ''; } }; hsView = id === 'new' || id === 'rules' ? id : id === 'o' ? id2 : ''; if (!hsView) { const c = D1(id), u = D1(id2); if (c !== hsF.cls || u !== hsF.sub) hsSt = { seg: 'run', kind: '', bat: '', q: '' }; hsF = { cls: c, sub: u }; } return await hwStaffScreen(); }
      if (r === 'live') return await liveScreen(id);
      if (r === 'faculty') return await facultyScreen();
      if (r === 'progress') return await progressScreen(id);
      if (r === 'pchap') return await chapterReport(id, id2);
      if (r === 'home') return await home();
      if (r === 'classes') { location.hash = '#/batches'; return; }
      if (r === 'fee') return await feeScreen();
      if (r === 'more') return await moreScreen();
      if (r === 'batch') return await batchPage(id);
      if (r === 'findbatch') return await findBatchScreen();
      if (r === 'binfo') return await batchInfo(id);
      if (r === 'extra') return await extraScreen();
      if (r === 'hw') return await hwList();
      if (r === 'batches') return await myBatchesScreen();
      if (r === 'submit') return await submitScreen(id);
      if (r === 'redo') return await submitScreen(id, true);
      if (r === 'result') return await result(id);
      location.hash = '#/home';
    } catch (e) { $app.innerHTML = `<main><div class="card">${t('err')}</div></main>`; console.error(e); }
  }
  sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') location.hash = '#/reset'; });
  window.addEventListener('hashchange', render);
  window.addEventListener('storage', (e) => { if (e.key === 'amb_lang' && (e.newValue === 'bn' || e.newValue === 'en')) { lang = e.newValue; render(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  // admin tab bar: stays where the finger left it; moves only when a hidden tab is chosen
  let abX = 0, abT = '';
  let dsX = 0; const abWire = () => {
    const ds = document.getElementById('dayst'); if (ds && !ds.dataset.done) { ds.dataset.done = '1'; ds.scrollLeft = dsX; ds.addEventListener('scroll', () => { if (ds.isConnected) dsX = ds.scrollLeft; }, { passive: true }); }
    const b = document.getElementById('abar'); if (!b || b.dataset.done) return; b.dataset.done = '1'; b.scrollLeft = abX;
    const edge = () => { b.classList.toggle('ml', b.scrollLeft > 4); b.classList.toggle('mr', b.scrollLeft + b.clientWidth < b.scrollWidth - 4); };
    b.addEventListener('scroll', () => { if (b.isConnected) { abX = b.scrollLeft; edge(); } }, { passive: true }); edge();
    const on = b.querySelector('[data-on]'); if (!on || abT === b.dataset.tab) return; const first = !abT; abT = b.dataset.tab;
    const r = b.getBoundingClientRect(), o = on.getBoundingClientRect(), pad = 44; let d = 0; if (o.left < r.left + pad) d = o.left - r.left - pad; else if (o.right > r.right - pad) d = o.right - r.right + pad;
    if (d) { abX = Math.max(0, Math.min(b.scrollWidth - b.clientWidth, b.scrollLeft + d)); b.scrollTo({ left: abX, behavior: first ? 'auto' : 'smooth' }); }
  };
  if (typeof MutationObserver !== 'undefined') new MutationObserver(abWire).observe($app, { childList: true });
  boot().then(render);
})();
