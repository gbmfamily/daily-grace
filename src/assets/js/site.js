/* Daily Grace: what happens in the browser. No libraries. Needs render.js (DG).
   Everything a reader saves (days read, plan ticks, notes, settings) stays on their own device, under "dg.". */
(function () {
  'use strict';
  var DG = window.DG, doc = document, html = doc.documentElement, V = DG.views, esc = DG.esc, fold = DG.fold;
  var CFG = window.DG_CONFIG || {}, API = CFG.api || '/api/', BIBLE = CFG.bible || '/api/bible/', ONEPAGE = !!CFG.onePage;
  var $ = function (s, r) { return (r || doc).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); };
  var mem = {}, store = {
    get: function (k, d) { try { var v = localStorage.getItem('dg.' + k); return v == null ? (k in mem ? mem[k] : d) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : d; } },
    set: function (k, v) { mem[k] = v; try { localStorage.setItem('dg.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  var TODAY = CFG.today || DG.today();

  /* ── Data ── */
  var cache = {};
  function json(u) { return cache[u] || (cache[u] = fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function (e) { delete cache[u]; throw e; })); }
  function index() { return json(API + 'index.json').then(function (j) {
    if (DG.books !== j.books) {
      DG.books = j.books; DG.site = j.site; DG.YEARS = j.years; DG.DATES = {}; j.days.forEach(function (x) { DG.DATES[x.date] = 1; });
      DG.YEAR = DG.pickYear(TODAY);
    }
    return j;
  }); }
  function month(k) { return json(API + 'months/' + k + '.json').then(function (j) { return j.days; }); }
  function day(d) { return month(d.slice(0, 7)).then(function (l) { var x = l.filter(function (q) { return q.date === d; })[0]; if (!x) throw new Error('no day'); return x; }); }
  function book(v, c) { return json(BIBLE + v + '/' + c + '.json'); }

  /* ── Pages drawn in the browser: today, offline copies, the preview ── */
  function find(list, d) { return list.filter(function (x) { return x.date === d; })[0] || null; }
  function drawDay(d, state) {
    return Promise.all([index(), day(d)]).then(function (r) {
      var ix = r[0];
      return V.day(r[1], { state: state, prev: find(ix.days, DG.add(d, -1)), next: find(ix.days, DG.add(d, 1)), lesson: find(ix.lessons, DG.sundayOf(d)) });
    });
  }
  function drawLesson(d) {
    return Promise.all([index(), json(API + 'lessons/' + d + '.json')]).then(function (r) {
      var l = r[0].lessons, i = l.map(function (x) { return x.date; }).indexOf(d);
      return V.lesson(r[1], { prev: l[i - 1], next: l[i + 1] });
    });
  }
  function draw(route) {
    var k = route[0], a = route[1];
    if (k === 'home') return index().then(function () { DG.YEAR = DG.pickYear(TODAY); var b = DG.bookDay(TODAY); return drawDay(b.date, b.state); });
    if (k === 'day') return drawDay(a);
    if (k === 'lesson') return drawLesson(a);
    if (k === 'calendar') return index().then(function (ix) { return '<div class="calendar-page">' + V.calendar(ix, +a || DG.parts(DG.bookDay(TODAY).date).m) + '</div>'; });
    if (k === 'lessons') return index().then(V.lessons);
    if (k === 'plan') return index().then(V.plan);
    if (k === 'search') return Promise.resolve(V.search());
    if (k === 'about') return index().then(function (ix) { return V.about(ix.book[DG.YEAR]); });
    return Promise.resolve(V.app());
  }
  /* Pages built in advance show one edition. Draw again when today belongs to another, or to offer the choice. */
  function freshen(route) {
    if (['calendar', 'lessons', 'plan', 'about'].indexOf(route[0]) < 0) return Promise.resolve();
    var built = +doc.body.dataset.year;
    return index().then(function (ix) { if (ix.years.length > 1 || DG.YEAR !== built) return show(route); }).catch(function () {});
  }
  function setYear(y) {
    var r = ONEPAGE ? routeOfHash(location.hash) : routeOf(location.pathname), on = $('.months .is-on'); DG.YEAR = y;
    if (r[0] === 'calendar' && on) r = ['calendar', on.dataset.month];
    show(r).then(function () { var b = $('[data-year="' + y + '"]'); if (b) b.focus(); });
  }
  function show(route) {
    var main = $('#main');
    return draw(route).then(function (h) { main.innerHTML = h; delete html.dataset.stale; enhance(); }).catch(function () {
      main.innerHTML = '<div class="wrap miss"><h1>Not saved on this device yet</h1><p>Connect to the internet to open this page, or save the whole year from <a href="' + DG.href('app') + '">Keep it on your phone</a>.</p></div>';
    });
  }
  function routeOf(path) {
    var m; path = path.replace(/^\/yo\//, '/');
    if ((m = /^\/(\d{4})\/(\d\d)\/(\d\d)\/?$/.exec(path))) return ['day', m[1] + '-' + m[2] + '-' + m[3]];
    if ((m = /^\/sunday-school\/(\d{4}-\d\d-\d\d)\/?$/.exec(path))) return ['lesson', m[1]];
    return { '/calendar/': ['calendar'], '/sunday-school/': ['lessons'], '/bible-in-one-year/': ['plan'], '/search/': ['search'], '/about/': ['about'], '/app/': ['app'] }[path] || ['home'];
  }
  function routeOfHash(h) {
    var m; h = h.replace(/^#/, '');
    if ((m = /^day-(\d{4}-\d\d-\d\d)$/.exec(h))) return ['day', m[1]];
    if ((m = /^lesson-(\d{4}-\d\d-\d\d)$/.exec(h))) return ['lesson', m[1]];
    if ((m = /^calendar-(\d+)$/.exec(h))) return ['calendar', m[1]];
    return { calendar: ['calendar'], 'sunday-school': ['lessons'], 'bible-plan': ['plan'], search: ['search'], about: ['about'], app: ['app'] }[h] || ['home'];
  }

  /* ── Settings ── */
  function setLang(l) { store.set('lang', l); if (DG.prefix && l !== 'yo') { leaveYo(l); return; } html.dataset.lang = l; press(); }
  /* A Yorùbá page (/yo/...) holds the Yorùbá text only. Asked for English or both, it becomes the ordinary page, in place. */
  function leaveYo(l) {
    var path = location.pathname.replace(/^\/yo/, ''), r = routeOf(path), on = $('.months .is-on');
    if (r[0] === 'calendar' && on) r = ['calendar', on.dataset.month];
    DG.prefix = '';
    draw(r).then(function (h) {
      $('#main').innerHTML = h; delete html.dataset.stale; html.dataset.lang = l; html.lang = 'en'; history.replaceState(null, '', path + location.hash);
      $$('a[href^="/yo/"]').forEach(function (a) { a.setAttribute('href', a.getAttribute('href').slice(3)); });
      var t = $('#main h1 .en'); if (t) doc.title = DG.titleCase(t.textContent) + ' · Daily Grace';
      enhance();
    }).catch(function () { location.assign(path); });
  }
  function theme() { var t = store.get('theme', 'auto'); if (t === 'auto') { if (CFG.keepTheme) return; t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } html.dataset.theme = t; }
  function press() {
    var l = html.dataset.lang, s = String(store.get('size', 1)), t = store.get('theme', 'auto');
    $$('[data-lang-set]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.langSet === l); });
    $$('[data-size]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.size === s); });
    $$('[data-theme-set]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.themeSet === t); });
  }
  function toast(m) { var t = $('.toast') || doc.body.appendChild(doc.createElement('div')); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 2600); }

  /* ── Marks: read days, plan ticks ── */
  function has(k, d) { return !!store.get(k, {})[d]; }
  function toggle(k, d) { var o = store.get(k, {}); if (o[d]) delete o[d]; else o[d] = 1; store.set(k, o); return !!o[d]; }
  function marks() {
    var read = store.get('read', {}), plan = store.get('plan', {});
    $$('[data-day]').forEach(function (a) { a.classList.toggle('is-read', !!read[a.dataset.day]); a.classList.toggle('is-today', a.dataset.day === TODAY); });
    $$('[data-done]').forEach(function (b) { b.setAttribute('aria-pressed', !!read[b.dataset.done]); });
    $$('[data-plan]').forEach(function (b) { b.setAttribute('aria-pressed', !!plan[b.dataset.plan]); });
    var bar = $('[data-progress]');
    if (bar) {
      var n = Object.keys(plan).filter(function (d) { return d.slice(0, 4) === String(DG.YEAR); }).length;
      var all = $$('[data-plan-month] [data-plan]').length || 365; $('i', bar).style.width = Math.min(100, n / all * 100) + '%'; $('p', bar).textContent = n ? n + ' of ' + all + ' readings done' : 'Tick each reading as you finish it. Your progress shows here.';
      $$('[data-plan-month]').forEach(function (m) { var t = $$('[data-plan]', m), k = t.filter(function (b) { return plan[b.dataset.plan]; }).length; $('[data-plan-count]', m).textContent = k ? k + ' of ' + t.length : ''; });
    }
  }

  /* ── Bible text ── */
  var CREDIT = '<p class="credit"><span class="en">King James Version. </span><span class="yo">Biblica® Open Yoruba Contemporary Bible™ © 2009, 2017 Biblica, Inc. CC BY-SA 4.0.</span></p>';
  function parseRef(s) { return s.split('|').map(function (r) { var p = r.split('.'); return [p[0]].concat(p.slice(1).map(Number)); }); }
  function passage(list) {
    var codes = list.map(function (r) { return r[0]; }).filter(function (c, i, a) { return a.indexOf(c) === i; });
    return Promise.all(['kjv', 'oycb'].map(function (v) { return Promise.all(codes.map(function (c) { return book(v, c); })).then(function (bs) { var o = {}; bs.forEach(function (b) { o[b.code] = b; }); return DG.versesHtml(list, o); }); }))
      .then(function (r) { return '<div class="pair"><div class="en">' + r[0] + '</div><div class="yo" lang="yo">' + r[1] + '</div></div>' + CREDIT; });
  }
  function refName(list, lang) {
    var B = DG.books[lang === 'yo' ? 'yo' : 'en'], last = '';
    return list.map(function (r) {
      var n = r[0] === last ? '' : B[r[0]] + ' '; last = r[0];
      if (DG.books.chapters[r[0]] === 1 && !r[2]) return n.trim();
      return n + (r[2] ? r[1] + ':' + r[2] + (r[3] !== r[1] ? '–' + r[3] + ':' + r[4] : r[4] !== r[2] ? '–' + r[4] : '') : r[1] + (r[3] !== r[1] ? '–' + r[3] : ''));
    }).join('; ');
  }
  function openRef(s) {
    var d = $('[data-reader]'), list = parseRef(s), box = $('.text', d);
    index().then(function () {
      $('h2', d).textContent = refName(list, html.dataset.lang); box.innerHTML = '<p class="loading">Opening…</p>';
      if (!d.open) d.showModal(); box.scrollTop = 0;
      return passage(list).then(function (h) {
        var r = list[0], more = r[2] && list.length === 1 ? '<div class="more"><button type="button" class="btn line" data-ref="' + [r[0], r[1], 0, r[1], 0].join('.') + '">Read the whole chapter</button></div>' : '';
        if (!r[2] && list.length === 1 && r[1] === r[3]) { var n = DG.books.chapters[r[0]]; more = '<div class="more">' + (r[1] > 1 ? '<button type="button" class="btn line" data-ref="' + [r[0], r[1] - 1, 0, r[1] - 1, 0].join('.') + '">Chapter ' + (r[1] - 1) + '</button>' : '<span></span>') + (r[1] < n ? '<button type="button" class="btn line" data-ref="' + [r[0], r[1] + 1, 0, r[1] + 1, 0].join('.') + '">Chapter ' + (r[1] + 1) + '</button>' : '') + '</div>'; }
        box.innerHTML = h + more;
      });
    }).catch(function () { box.innerHTML = '<p class="miss">This part of the Bible is not on this device yet. Connect to the internet to open it.</p>'; });
  }

  /* ── Hymns: only the ones the lessons call for, opened over the lesson ── */
  function openHymn(n, link) {
    var d = $('[data-reader]'), box = $('.text', d), out = '<div class="more"><a class="btn line" target="_blank" rel="noopener" href="' + esc(link) + '">Open in Hymns of Grace</a></div>';
    $('h2', d).innerHTML = DG.T('Hymn ' + n, 'Orin ' + n); box.innerHTML = '<p class="loading">Opening…</p>';
    if (!d.open) d.showModal(); box.scrollTop = 0;
    json(API + 'hymns/' + n + '.json').then(function (h) { box.innerHTML = V.hymn(h) + out; }).catch(function () { box.innerHTML = '<p class="miss">This hymn is not on this device yet. Connect to the internet to open it.</p>' + out; });
  }

  /* ── Sharing ── */
  function share(title, text, url) {
    if (navigator.share && !ONEPAGE) return navigator.share({ title: title, text: text, url: url }).catch(function () {});
    var all = text + '\n' + url;
    (navigator.clipboard ? navigator.clipboard.writeText(all) : Promise.reject()).then(function () { toast('Copied. Paste it into WhatsApp or anywhere.'); }).catch(function () { toast('Could not copy on this device.'); });
  }
  function shareDay(d) {
    day(d).then(function (x) {
      var l = html.dataset.lang === 'yo' ? 'yo' : 'en', q = x[l], name = l === 'yo' ? 'Oore Ọ̀fẹ́ Ojoojúmọ́' : 'Daily Grace';
      share(name, '*' + DG.titleCase(q.title) + '*\n' + name + ', ' + DG.longDate(d, l) + '\n\n' + q.key_verse + ' ' + q.scripture + (q.key_verse_ref ? ' (' + q.key_verse_ref + ')' : '') + '\n\n' + (l === 'yo' ? 'Àdúrà: ' : 'Prayer: ') + DG.plain(q.prayer) + '\n', DG.site.siteUrl + DG.path.day(d));
    });
  }

  /* ── Search ── */
  function words(q) { return fold(q).split(' ').filter(Boolean); }
  function parseDate(q) {
    var f = fold(q), m = /^(\d{1,2})\s+([a-z]{3,})/.exec(f) || /^([a-z]{3,})\s+(\d{1,2})\b/.exec(f); if (!m) return null;
    var n = +m[1] ? +m[1] : +m[2], w = +m[1] ? m[2] : m[1], i = DG.MON.map(function (x) { return x.toLowerCase().indexOf(w) === 0; }).indexOf(true);
    if (i < 0 || !n || n > 31) return null;
    var d = DG.YEAR + '-' + ('0' + (i + 1)).slice(-2) + '-' + ('0' + n).slice(-2); return DG.parts(DG.add(d, 0)).m === i + 1 && (!DG.DATES || DG.DATES[d]) ? d : null;
  }
  function parsePassage(q) {
    var m = /^(.*?\D)\s*(\d+)(?:\s*:\s*(\d+))?\s*$/.exec(q.trim()), c = m && DG.bookFor(m[1]) || DG.bookFor(q); if (!c) return null;
    return { code: c, ch: m && DG.bookFor(m[1]) ? +m[2] : 0, v: m && m[3] ? +m[3] : 0 };
  }
  var full = null;
  function fullText() {
    return full || (full = index().then(function (ix) {
      var ks = ix.days.filter(function (d) { return d.year === DG.YEAR; }).map(function (d) { return d.date.slice(0, 7); }).filter(function (k, i, a) { return a.indexOf(k) === i; });
      return Promise.all(ks.map(month)).then(function (ms) {
        var out = [];
        ms.forEach(function (l) { l.forEach(function (x) { ['en', 'yo'].forEach(function (g) { var q = x[g], t = [q.key_verse, q.body, q.emphasis, q.prayer].join(' '); out.push({ d: x.date, g: g, t: t, f: ' ' + fold(q.title + ' ' + t) }); }); }); });
        return out;
      });
    }).catch(function (e) { full = null; throw e; }));
  }
  function snippet(t, ws) {
    var tk = t.split(/\s+/), at = 0; for (var i = 0; i < tk.length; i++) { var f = fold(tk[i]); if (ws.some(function (w) { return f.indexOf(w) === 0; })) { at = i; break; } }
    var a = Math.max(0, at - 7);
    return (a ? '… ' : '') + tk.slice(a, a + 26).map(function (w) { var f = fold(w); return ws.some(function (q) { return f.indexOf(q) === 0; }) ? '<mark>' + esc(w) + '</mark>' : esc(w); }).join(' ') + (a + 26 < tk.length ? ' …' : '');
  }
  function hit(x, g, snip) {
    var l = g === 'yo' ? ' lang="yo"' : '';
    return '<a class="hit" href="' + DG.href('day', x.date) + '"><small>' + DG.longDate(x.date, 'en', true) + ' · ' + esc(g === 'yo' ? x.ref_yo : x.ref_en) + '</small><strong' + l + '>' + esc(DG.titleCase(g === 'yo' ? x.yo : x.en)) + '</strong>' + (snip ? '<p' + l + '>' + snip + '</p>' : '') + '</a>';
  }
  function lhit(l, g) { return '<a class="hit" href="' + DG.href('lesson', l.date) + '"><small>Sunday School · ' + DG.longDate(l.date, 'en', true) + ' · ' + esc(g === 'yo' ? l.ref_yo : l.ref_en) + '</small><strong>' + esc(DG.titleCase(g === 'yo' ? l.yo : l.en)) + '</strong></a>'; }
  var qn = 0;
  function search(q) {
    var box = $('[data-results]'), n = ++qn; if (!box) return; store.set('q', q); $('[data-tips]').hidden = !!q.trim();
    if (!q.trim()) { box.innerHTML = ''; return; }
    index().then(function (ix) {
      if (n !== qn) return;
      var d = parseDate(q), out = '';
      if (d) { box.innerHTML = hit(find(ix.days, d), html.dataset.lang === 'yo' ? 'yo' : 'en'); return; }
      var p = parsePassage(q), g0 = html.dataset.lang === 'yo' ? 'yo' : 'en';
      if (p) {
        var inP = function (l) { return (l || []).some(function (r) { return r[0] === p.code && (!p.ch || (p.ch >= r[1] && p.ch <= r[3] && (!p.v || !r[2] || r[1] !== r[3] || (p.v >= r[2] && p.v <= r[4])))); }); };
        var ds = ix.days.filter(function (x) { return inP(x.passages); }), ls = ix.lessons.filter(function (x) { return inP(x.passages); });
        if (p.ch && p.ch <= ix.books.chapters[p.code]) out += '<p style="padding:6px 0 10px"><button type="button" class="btn small" data-ref="' + [p.code, p.ch, p.v, p.ch, p.v].join('.') + '">Open ' + esc(ix.books.en[p.code]) + ' ' + p.ch + (p.v ? ':' + p.v : '') + '</button></p>';
        if (ds.length || ls.length || p.ch) { box.innerHTML = out + '<p class="count">' + (ds.length + ls.length ? ds.length + (ds.length === 1 ? ' day reads' : ' days read') + ' from here' + (ls.length ? ', and ' + ls.length + (ls.length === 1 ? ' lesson' : ' lessons') : '') : 'No day reads from this chapter.') + '</p>' + ls.map(function (l) { return lhit(l, g0); }).join('') + ds.map(function (x) { return hit(x, g0); }).join(''); return; }
      }
      var ws = words(q); if (!ws.length || (ws.length === 1 && ws[0].length < 2)) { box.innerHTML = ''; return; }
      var inT = function (t) { t = ' ' + fold(t); return ws.every(function (w) { return t.indexOf(' ' + w) >= 0; }); };
      var seen = {}, rows = '', count = 0;
      ix.lessons.forEach(function (l) { var g = inT(l.en) ? 'en' : inT(l.yo) ? 'yo' : ''; if (g) { rows += lhit(l, g); count++; } });
      ix.days.forEach(function (x) { var g = inT(x.en) ? 'en' : inT(x.yo) ? 'yo' : ''; if (g) { seen[x.date] = 1; rows += hit(x, g); count++; } });
      box.innerHTML = rows + '<p class="count">Looking through the full text…</p>';
      return fullText().then(function (ft) {
        if (n !== qn) return;
        var pre = html.dataset.lang === 'yo' ? 'yo' : 'en', phrase = ' ' + ws.join(' '), more = [];
        ft.forEach(function (r) { if (seen[r.d] || !ws.every(function (w) { return r.f.indexOf(' ' + w) >= 0; })) return; more.push({ r: r, s: (r.f.indexOf(phrase) >= 0 ? 2 : 0) + (r.g === pre ? 1 : 0) }); });
        more.sort(function (a, b) { return b.s - a.s || (a.r.d < b.r.d ? -1 : 1); });
        more = more.filter(function (m) { if (seen[m.r.d]) return false; seen[m.r.d] = 1; return true; }); count += more.length;
        box.innerHTML = '<p class="count">' + (count ? count + (count === 1 ? ' result' : ' results') : 'Nothing found. Try one word, or another spelling. Tone marks don’t matter.') + '</p>' + rows + more.slice(0, 60).map(function (m) { return hit(find(ix.days, m.r.d), m.r.g, snippet(m.r.t, ws)); }).join('');
      });
    }).catch(function () { if (n === qn) box.innerHTML = '<p class="count">Search needs the internet once, unless you have saved the year on this device.</p>'; });
  }

  /* ── Things to set up after a page is drawn ── */
  function enhance() {
    press(); marks();
    var note = $('[data-note]'); if (note) { note.value = store.get('notes', {})[note.dataset.note] || ''; if (note.value) note.rows = 5; }
    var tab = $('.tabs'), key = doc.body.dataset.page;
    if (tab && ONEPAGE) $$('a', tab).forEach(function (a) { a.classList.toggle('is-on', a.dataset.tab === key); if (a.dataset.tab === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var on = $('.months .is-on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.clientWidth / 2 + on.offsetWidth / 2;
    var bd = DG.bookDay(TODAY).date, pm = $('[data-plan-month="' + DG.parts(bd).m + '"]'); if (pm) pm.open = true;
    var nl = $('[data-next-lesson]'); if (nl) index().then(function (ix) { var s = DG.sundayOf(DG.bookDay(TODAY).date), l = find(ix.lessons, s); if (l) nl.innerHTML = DG.lessonCard(l, s === TODAY); });
    var q = $('#q'); if (q) { var v = ONEPAGE ? store.get('q', '') : new URLSearchParams(location.search).get('q') || ''; if (v) { q.value = v; search(v); } }
    var hy = $('a[data-hymn]'); if (hy) json(API + 'hymns/' + hy.dataset.hymn + '.json').catch(function () {});   // ready before it is tapped, and kept for offline
    appPage();
  }
  function pickMonth(m) {
    $$('[data-month-panel]').forEach(function (p) { p.hidden = p.dataset.monthPanel !== String(m); }); $$('[data-month]').forEach(function (a) { a.classList.toggle('is-on', a.dataset.month === String(m)); });
  }

  /* ── App page: install and save ── */
  var prompt = null; window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); prompt = e; });
  function howTo() {
    var ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua)) return 'Tap the Share button at the bottom of Safari, then Add to Home Screen, then Add.';
    if (/SamsungBrowser/.test(ua)) return 'Tap the menu at the bottom, then Add page to, then Home screen.';
    if (/FBAN|FBAV|Instagram|; wv\)/.test(ua)) return 'This page is open inside another app. Tap the menu and choose Open in Chrome, then try again there.';
    if (/Android/.test(ua)) return 'Tap the menu (three dots) at the top right, then Add to Home screen or Install app.';
    return 'Click the install icon at the right of the address bar, or use the browser menu.';
  }
  function appPage() {
    var b = $('[data-save-all]'); if (!b) return;
    if (ONEPAGE) { b.disabled = true; b.textContent = 'Works on the live site'; return; }
    if (!('caches' in window)) { b.disabled = true; b.textContent = 'This browser cannot save for offline'; return; }
    if (store.get('saved')) b.textContent = 'Save again (refresh)';
  }
  function saveAll(b) {
    var box = $('[data-save]'), withB = $('#with-bible').checked; box.hidden = false; b.disabled = true;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    index().then(function () { return fetch(API + 'files.json', { cache: 'no-cache' }); }).then(function (r) { return r.json(); }).then(function (f) {
      var years = Object.keys(f.years).filter(function (y) { return +y >= DG.pickYear(TODAY); }), list = f.core.concat.apply(f.core, years.map(function (y) { return f.years[y]; })).concat(withB ? f.bible : []), i = 0, done = 0, bad = 0;
      return caches.open('dg-runtime').then(function (c) {
        function next() {
          if (i >= list.length) return Promise.resolve();
          var u = list[i++], ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 30000);
          return fetch(u, { cache: 'no-cache', signal: ctl.signal }).then(function (r) { if (!r.ok) throw 0; return c.put(u, r); }).catch(function () { bad++; }).then(function () { clearTimeout(t); done++; $('i', box).style.width = done / list.length * 100 + '%'; $('p', box).textContent = 'Saving ' + done + ' of ' + list.length; return next(); });
        }
        return Promise.all([next(), next(), next(), next()]);
      }).then(function () { b.disabled = false; if (bad) { $('p', box).textContent = bad + ' files did not come through. Tap the button to finish.'; b.textContent = 'Finish saving'; } else { store.set('saved', TODAY); $('p', box).textContent = 'Saved. Daily Grace now opens without internet on this device.'; b.textContent = 'Save again (refresh)'; } });
    }).catch(function () { b.disabled = false; $('p', box).textContent = 'Could not save right now. Check the connection and try again.'; });
  }

  /* ── One set of listeners for everything ── */
  doc.addEventListener('click', function (e) {
    var t = e.target.closest('button,a'), o; if (!t) { if (e.target.nodeName === 'DIALOG') e.target.close(); return; } o = t.dataset;
    if (o.langSet) { setLang(o.langSet); if ($('[data-reader]').open && DG.books) $('#rd-h').textContent = $('#rd-h').textContent; }
    else if ('settings' in o) $('[data-settings-sheet]').showModal();
    else if ('close' in o) t.closest('dialog').close();
    else if (o.size) { store.set('size', +o.size); html.style.setProperty('--scale', o.size); press(); }
    else if (o.themeSet) { store.set('theme', o.themeSet); theme(); press(); }
    else if (o.ref) openRef(o.ref);
    else if (o.hymn && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); openHymn(+o.hymn, t.href); }
    else if (o.passage) {
      var b = t.nextElementSibling, open = t.getAttribute('aria-expanded') === 'true'; t.setAttribute('aria-expanded', !open); b.hidden = open;
      if (!open && !b.innerHTML) { b.innerHTML = '<p class="loading">Opening…</p>'; index().then(function () { return passage(parseRef(o.passage)); }).then(function (h) { b.innerHTML = h; }).catch(function () { b.innerHTML = '<p class="miss">Connect to the internet to open this passage.</p>'; }); }
    }
    else if (o.done) { toggle('read', o.done); marks(); }
    else if (o.plan) { toggle('plan', o.plan); marks(); }
    else if (o.shareDay) index().then(function () { shareDay(o.shareDay); });
    else if (o.shareLesson) index().then(function (ix) { var l = find(ix.lessons, o.shareLesson), y = html.dataset.lang === 'yo'; share('Sunday School', '*' + DG.titleCase(y ? l.yo : l.en) + '*\nSunday School, ' + DG.longDate(l.date, y ? 'yo' : 'en') + '\n' + (y ? l.ref_yo : l.ref_en), ix.site.siteUrl + DG.path.lesson(l.date)); });
    else if (o.year) setYear(+o.year);
    else if (o.month && !ONEPAGE) { e.preventDefault(); history.replaceState(null, '', '#m-' + o.month); pickMonth(o.month); }
    else if (o['try']) { $('#q').value = o['try']; search(o['try']); }
    else if ('saveAll' in o) saveAll(t);
    else if ('installBtn' in o) { if (prompt) { prompt.prompt(); prompt = null; } else { var h = $('[data-install-help]'); h.textContent = howTo(); h.hidden = false; } }
  });
  var st;
  doc.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'q') { clearTimeout(st); st = setTimeout(function () { search(t.value); }, 180); }
    if (t.dataset.note) { var n = store.get('notes', {}); if (t.value.trim()) n[t.dataset.note] = t.value; else delete n[t.dataset.note]; store.set('notes', n); $('[data-note-state]').textContent = 'Saved on this device. Nobody else can see it.'; }
  });
  doc.addEventListener('submit', function (e) { if (e.target.matches('[data-search]')) { e.preventDefault(); $('#q').blur(); search($('#q').value); } });
  doc.addEventListener('keydown', function (e) { if (e.target.matches('input,textarea') || $('dialog[open]')) return; var a = e.key === 'ArrowLeft' ? $('.datebar [rel=prev]') : e.key === 'ArrowRight' ? $('.datebar [rel=next]') : null; if (a) a.click(); });

  /* ── Start ── */
  theme(); html.style.setProperty('--scale', store.get('size', 1)); if (!html.dataset.lang) html.dataset.lang = store.get('lang', 'en');
  if (ONEPAGE) {
    var go = function () { var r = routeOfHash(location.hash); $$('dialog[open]').forEach(function (d) { d.close(); }); doc.body.dataset.page = r[0] === 'day' ? 'home' : r[0] === 'lesson' ? 'lessons' : r[0]; show(r).then(function () { window.scrollTo(0, 0); }); };
    window.addEventListener('hashchange', function () { if (location.hash !== '#main') go(); }); go();
  } else {
    if ('yo' in doc.body.dataset) DG.prefix = '/yo';
    if (doc.body.dataset.page === 'offline') { if (/^\/yo\//.test(location.pathname)) html.dataset.lang = 'yo'; show(routeOf(location.pathname)); }
    else if (doc.body.dataset.page === 'home') {
      if ('stale' in html.dataset || !$('#main .day')) show(['home']);
      else { enhance(); index().then(function () { DG.YEAR = DG.pickYear(TODAY); return day(DG.bookDay(TODAY).date); }).catch(function () {}); }   // already in the page; the month is fetched so tomorrow opens offline
    } else { enhance(); var rt = routeOf(location.pathname); if (rt[0] === 'day' || rt[0] === 'lesson') DG.YEAR = +rt[1].slice(0, 4); else { var hr = /^#m-(\d+)$/.exec(location.hash); freshen(rt[0] === 'calendar' ? ['calendar', hr ? hr[1] : ''] : rt); } }
    if ($('[data-month-panel]')) { var hm = /^#m-(\d+)$/.exec(location.hash); pickMonth(hm ? hm[1] : DG.parts(DG.bookDay(TODAY).date).m); var on = $('.months .is-on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 120; window.addEventListener('hashchange', function () { var h = /^#m-(\d+)$/.exec(location.hash); if (h) pickMonth(h[1]); }); }
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(function () {});
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden && doc.body.dataset.page === 'home' && DG.today() !== TODAY && !CFG.today) location.reload(); });
  }
})();

/* ── Main menu (same code on the church, hymns and Daily Grace sites) ── */
(function () {
  'use strict';
  function start() {
    var btns = Array.prototype.slice.call(document.querySelectorAll('.gm-btn'));
    var toggle = document.querySelector('.gm-toggle'), sheet = document.querySelector('.gm-sheet');
    function set(b, on) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); }
    function isOpen(b) { return b.getAttribute('aria-expanded') === 'true'; }
    function only(b) { btns.forEach(function (x) { set(x, x === b); }); }
    function setSheet(on) { if (toggle && sheet) { set(toggle, on); sheet.hidden = !on; } }

    btns.forEach(function (b) {
      var group = b.parentNode, timer, byHover = false;
      // A mouse opens a group by pointing at it; touch and keyboard use the button.
      group.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(timer); if (!isOpen(b)) { byHover = true; only(b); }
      });
      group.addEventListener('pointerleave', function (e) {
        if (e.pointerType === 'mouse') timer = setTimeout(function () { set(b, false); }, 180);
      });
      b.addEventListener('click', function () {
        // The click that follows pointing must not close what pointing just opened.
        if (byHover && isOpen(b)) { byHover = false; return; }
        byHover = false; only(isOpen(b) ? null : b);
      });
      group.addEventListener('focusout', function (e) { if (e.relatedTarget && !group.contains(e.relatedTarget)) set(b, false); });
    });

    if (toggle && sheet) {
      toggle.addEventListener('click', function () { setSheet(!isOpen(toggle)); });
      sheet.addEventListener('click', function (e) { if (e.target.closest('a')) setSheet(false); });
    }
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.gm-group')) only(null);
      if (!e.target.closest('.gm-sheet, .gm-toggle')) setSheet(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      btns.forEach(function (b) { if (isOpen(b)) { set(b, false); if (b.parentNode.contains(document.activeElement)) b.focus(); } });
      if (toggle && isOpen(toggle)) { setSheet(false); toggle.focus(); }
    });
  }
  window.gmStart = start; // used below when the menu is redrawn
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* ── The main menu follows the church site (same code on the hymns and Daily Grace sites) ──
   Pages are built with the menu; this looks at gbmfamily.org/api/site.json and redraws it when the
   church has changed it since. If that cannot be read, the built menu simply stays. */
(function () {
  'use strict';
  function clean(l) { return { label: String(l.label).trim(), footer: String(l.footer || l.label).trim(), url: l.url.replace(/^(https:\/\/[^/?#]+)$/, '$1/') }; }
  function ok(l) { return !!l && typeof l.label === 'string' && !!l.label.trim() && /^https:\/\/[^\s"<>]+$/.test(l.url); }
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k === 'text') n.textContent = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function follow(o) {
    if (!o || !Array.isArray(o.menu) || !o.menu.length || !ok(o.visit) || !o.menu.every(function (g) { return g && typeof g.label === 'string' && g.label.trim() && Array.isArray(g.links) && g.links.length && g.links.every(ok); })) return;
    var list = document.querySelector('.gm-list'), sheet = document.querySelector('.gm-sheet'), toggle = document.querySelector('.gm-toggle');
    if (!list || !sheet || !toggle) return;
    var mine = list.querySelector('[aria-current]'), home = mine ? mine.getAttribute('href') : '/', ours = location.origin + '/';
    var menu = o.menu.map(function (g) { return { label: g.label.trim(), links: g.links.map(clean) }; }), visit = clean(o.visit);
    var church = [].concat.apply([], menu.map(function (g) { return g.links; })).filter(function (l) { return l.url.indexOf('https://gbmfamily.org/') === 0; });

    var foot = document.querySelector('[data-church-links]');
    if (foot) {
      var old = Array.prototype.slice.call(foot.querySelectorAll('li:not([data-own])')), said = old.map(function (li) { return li.textContent.trim() + ' ' + li.firstChild.href; }).join('|');
      if (said !== church.map(function (l) { return l.footer + ' ' + l.url; }).join('|')) {
        church.forEach(function (l) { foot.insertBefore(el('li', {}, [el('a', { href: l.url, text: l.footer })]), old[0] || foot.firstChild); });
        old.forEach(function (li) { foot.removeChild(li); });
      }
    }

    var cta = list.querySelector('.gm-cta');
    var built = Array.prototype.map.call(list.querySelectorAll('.gm-group'), function (g) {
      return g.querySelector('.gm-btn').textContent.trim() + ':' + Array.prototype.map.call(g.querySelectorAll('a'), function (a) { return a.textContent.trim() + ' ' + (a.hasAttribute('aria-current') ? ours : a.href); }).join(',');
    }).join('|') + '|' + (cta ? cta.textContent.trim() + ' ' + cta.href : '');
    var now = menu.map(function (g) { return g.label + ':' + g.links.map(function (l) { return l.label + ' ' + l.url; }).join(','); }).join('|') + '|' + visit.label + ' ' + visit.url;
    // Never change a menu under someone's finger: the next page will have it
    if (built === now || document.querySelector('.gm [aria-expanded="true"], .gm-toggle[aria-expanded="true"]') || list.contains(document.activeElement)) return;

    var arrow = list.querySelector('.gm-btn svg');
    function links(g) { return g.links.map(function (l) { var a = l.url === ours ? { href: home, 'aria-current': 'true' } : { href: l.url }; a.text = l.label; return el('li', {}, [el('a', a)]); }); }
    function visitUs() { return el('a', { href: visit.url, 'class': 'gm-cta', text: visit.label }); }
    list.textContent = ''; sheet.textContent = '';
    menu.forEach(function (g, i) {
      var on = g.links.some(function (l) { return l.url === ours; }), b = el('button', { type: 'button', 'class': 'gm-btn' + (on ? ' is-on' : ''), 'aria-expanded': 'false', 'aria-controls': 'gm-' + (i + 1), text: g.label });
      if (arrow) b.appendChild(arrow.cloneNode(true));
      list.appendChild(el('li', { 'class': 'gm-group' }, [b, el('ul', { 'class': 'gm-drop', id: 'gm-' + (i + 1) }, links(g))]));
      sheet.appendChild(el('p', { text: g.label })); sheet.appendChild(el('ul', {}, links(g)));
    });
    list.appendChild(el('li', {}, [visitUs()])); sheet.appendChild(visitUs());
    toggle.parentNode.replaceChild(toggle.cloneNode(true), toggle); // a fresh button, so it is wired once
    window.gmStart();
  }
  function look() { if (window.fetch) fetch('https://gbmfamily.org/api/site.json').then(function (r) { return r.ok ? r.json() : null; }).then(follow).catch(function () {}); }
  if (document.readyState === 'complete') look(); else window.addEventListener('load', look);
})();
