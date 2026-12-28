/* Daily Grace Console.
   A static app: it reads and writes the GitHub repository straight from the browser with a fine-grained token kept in this
   browser's localStorage. Unpublished work is kept in IndexedDB (a whole imported year is too big for localStorage).
   One publish = one commit. No server, no framework. Needs config.js, render.js (DG) and import.js (DG.importer). */
(function () {
  'use strict';
  var CFG = window.DG_ADMIN, DG = window.DG, esc = DG.esc, fold = DG.fold;
  var P = CFG.prefix || 'dgadmin.', API = CFG.api || 'https://api.github.com';
  var DF = ['title', 'scripture', 'key_verse', 'key_verse_ref', 'body', 'emphasis', 'prayer', 'bible_in_one_year'];
  var LF = ['topic', 'devotional_reading', 'background', 'scripture', 'memory_verse', 'aims', 'introduction', 'outline', 'conclusion', 'prayer'];
  var BF = ['theme', 'theme_ref', 'confession_title', 'confession', 'foreword', 'signed', 'role'];

  /* ── Storage ─────────────────────────────────────────── */
  var ls = {
    get: function (k) { try { return localStorage.getItem(P + k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(P + k, v); } catch (e) { /* private mode */ } },
    del: function (k) { try { localStorage.removeItem(P + k); } catch (e) { /* ignore */ } }
  };
  var idb = (function () {
    var db = null;
    function open() { return db || (db = new Promise(function (ok, no) { var r = indexedDB.open('dgadmin', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; })); }
    function tx(mode, f) { return open().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = function () { ok(q.result); }; t.onerror = t.onabort = function () { no(t.error); }; }); }); }
    return { get: function (k) { return tx('readonly', function (s) { return s.get(k); }); }, set: function (k, v) { return tx('readwrite', function (s) { return s.put(v, k); }); } };
  })();
  function repoCfg() {
    var o = {}; try { o = JSON.parse(ls.get('repo') || '{}'); } catch (e) { o = {}; }
    return { owner: o.owner || CFG.owner, repo: o.repo || CFG.repo, branch: o.branch || CFG.branch };
  }

  /* ── State ─────────────────────────────────────────────
     Every piece of text has an id: 2027/d/2027-01-01 (a day), 2027/l/2027-01-03 (a lesson), 2027/book (theme, foreword).
     S.pub holds what is published, S.draft.items what was changed here and not published yet. */
  function emptyDraft() { return { items: {}, done: {}, flags: {}, years: {} }; }
  var S = { token: ls.get('token'), repo: repoCfg(), tree: {}, version: null, years: [], pub: {}, review: {}, draft: emptyDraft(), year: 0, page: 'home', id: null, side: 'days', q: '', tab: 'edit' };
  var saveTimer;
  function saveDraft(now) {
    clearTimeout(saveTimer);
    var go = function () { return idb.set('draft', JSON.parse(JSON.stringify(S.draft))).catch(function () { toast('This browser could not save your unpublished work. Publish it before you close this page.', 'bad'); }); };
    if (now) return go(); saveTimer = setTimeout(go, 300);
  }
  var canon = JSON.stringify;
  function item(id) { return S.draft.items[id] || S.pub[id] || null; }
  function setItem(id, v) { if (S.pub[id] && canon(S.pub[id]) === canon(v)) delete S.draft.items[id]; else S.draft.items[id] = v; saveDraft(); }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function ids(kind, year) {
    var pre = (year || S.year) + '/' + kind + '/', o = {};
    [S.pub, S.draft.items].forEach(function (m) { Object.keys(m).forEach(function (k) { if (k.indexOf(pre) === 0) o[k] = 1; }); });
    return Object.keys(o).sort();
  }
  function flagKey(f) { return [f.date, f.lang, f.kind, f.note].join('|'); }
  function flags(year, all) {                               // open points to check; "all" also gives those already put right
    var y = year || S.year, list = (S.review[y] || []).concat(S.draft.flags[y] || []);
    return list.filter(function (f) { return !S.draft.done[y + '|' + flagKey(f)] && (all || !f.fixed); });
  }
  function dayReady(t) { return !!(t && t.title && t.body); }
  function lessonReady(t) { return !!(t && t.topic && t.introduction); }
  function changes() {
    var items = Object.keys(S.draft.items).filter(function (id) { return !S.pub[id] || canon(S.pub[id]) !== canon(S.draft.items[id]); }).sort();
    var done = Object.keys(S.draft.done), years = Object.keys(S.draft.years);
    var blank = items.filter(function (id) { return S.draft.years[id.slice(0, 4)] && !S.pub[id] && !touched(id); });
    var real = items.filter(function (id) { return blank.indexOf(id) < 0; });
    return { items: real, done: done, years: years, count: real.length + done.length + years.length };
  }
  function touched(id) { var x = S.draft.items[id]; if (/\/book$/.test(id)) return BF.some(function (k) { return x.en[k] || x.yo[k]; }); return ['en', 'yo'].some(function (l) { return x[l] && Object.keys(x[l]).some(function (k) { return k !== 'bible_in_one_year' && x[l][k] && x[l][k].length; }); }); }

  /* ── GitHub ──────────────────────────────────────────── */
  function gh(method, path, body) {
    var url = path.indexOf('http') === 0 ? path : API + '/repos/' + S.repo.owner + '/' + S.repo.repo + path;
    return fetch(url, {
      method: method,
      headers: { Authorization: 'Bearer ' + S.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.message || ('GitHub said ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function b64ToText(b64) {
    var bin = atob(b64.replace(/\n/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  function bufToB64(buf) {
    var bytes = new Uint8Array(buf), s = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  function textToB64(t) { return bufToB64(new TextEncoder().encode(t)); }
  function friendly(e) {
    if (e.status === 401) return 'GitHub did not accept the key. It may be mistyped or expired. Make a new one and paste it again.';
    if (e.status === 403) return 'The key is not allowed to do this. Check it has Contents: Read and write (and Workflows: Read and write for installing).';
    if (e.status === 404) return 'Repository ' + S.repo.owner + '/' + S.repo.repo + ' was not found. Check the name, and that the key has this repository selected.';
    if (e.status === 409) return 'The repository is empty.';
    if (e.status === 422) return 'GitHub refused the change: ' + e.message;
    if (e.message === 'Failed to fetch') return 'Could not reach GitHub. Check the internet connection.';
    return e.message || String(e);
  }

  function readFile(treeMap, path) {
    var sha = treeMap[path];
    if (!sha) return Promise.resolve(null);
    return gh('GET', '/git/blobs/' + sha).then(function (b) { return b64ToText(b.content); });
  }
  function loadRepo() {
    return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).then(function (ref) {
      return gh('GET', '/git/commits/' + ref.object.sha);
    }).then(function (c) { return gh('GET', '/git/trees/' + c.tree.sha + '?recursive=1'); }).then(function (tree) {
      var map = {}; tree.tree.forEach(function (t) { if (t.type === 'blob') map[t.path] = t.sha; });
      var years = Object.keys(map).map(function (p) { return (/^data\/(\d{4})\/days\.json$/.exec(p) || [])[1]; }).filter(Boolean).sort();
      var J = function (p) { return readFile(map, p).then(function (t) { return t ? JSON.parse(t) : null; }); };
      return Promise.all([J('site-version.json'), J('data/books.json')].concat(years.map(function (y) { return Promise.all(['days', 'lessons', 'book', 'review'].map(function (f) { return J('data/' + y + '/' + f + '.json'); })); }))).then(function (r) {
        var d = { tree: map, version: r[0] || { version: '0.0.0', installed: [] }, books: r[1], years: years.map(Number), pub: {}, review: {} };
        years.forEach(function (y, i) {
          var q = r[i + 2];
          ((q[0] || {}).days || []).forEach(function (x) { d.pub[y + '/d/' + x.date] = x; });
          ((q[1] || {}).lessons || []).forEach(function (x) { d.pub[y + '/l/' + x.date] = x; });
          d.pub[y + '/book'] = q[2] || { year: +y, online: false, en: {}, yo: {} };
          d.review[y] = (q[3] || {}).flags || [];
        });
        return d;
      });
    });
  }
  function applyLoaded(d) {
    S.tree = d.tree; S.version = d.version; S.pub = d.pub; S.review = d.review; S.years = d.years;
    if (d.books) DG.books = d.books;
    Object.keys(S.draft.items).forEach(function (id) { if (S.pub[id] && canon(S.pub[id]) === canon(S.draft.items[id])) delete S.draft.items[id]; });
    Object.keys(S.draft.done).forEach(function (k) { var y = k.slice(0, 4), f = k.slice(5); if (!(S.review[y] || []).concat(S.draft.flags[y] || []).some(function (x) { return flagKey(x) === f; })) delete S.draft.done[k]; });
    Object.keys(S.draft.years).forEach(function (y) { if (S.years.indexOf(+y) >= 0) delete S.draft.years[y]; });
    var all = allYears(); DG.YEARS = all; if (all.indexOf(S.year) < 0) S.year = all.length ? DG.pickYear(DG.today()) : 0;
    saveDraft();
  }
  function allYears() { return S.years.concat(Object.keys(S.draft.years).map(Number)).filter(function (y, i, a) { return a.indexOf(y) === i; }).sort(); }

  /* Commit files in one go: blobs -> tree -> commit -> move the branch. */
  function commitFiles(files, message, deletions) {
    return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).then(function (ref) {
      var parent = ref.object.sha;
      return gh('GET', '/git/commits/' + parent).then(function (pc) {
        var entries = [];
        var chain = Promise.resolve();
        files.forEach(function (f) {
          chain = chain.then(function () {
            if (f.base64) return gh('POST', '/git/blobs', { content: f.base64, encoding: 'base64' }).then(function (b) { entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', sha: b.sha }); });
            if (f.content.length > 400000) return gh('POST', '/git/blobs', { content: f.content, encoding: 'utf-8' }).then(function (b) { entries.push({ path: f.path, mode: '100644', type: 'blob', sha: b.sha }); });
            entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', content: f.content });
          });
        });
        return chain.then(function () {
          (deletions || []).forEach(function (p) { entries.push({ path: p, mode: '100644', type: 'blob', sha: null }); });
          return gh('POST', '/git/trees', { base_tree: pc.tree.sha, tree: entries });
        }).then(function (tree) {
          return gh('POST', '/git/commits', { message: message, tree: tree.sha, parents: [parent] });
        }).then(function (commit) {
          return gh('PATCH', '/git/refs/heads/' + encodeURIComponent(S.repo.branch), { sha: commit.sha }).then(function () { return commit.sha; });
        });
      });
    });
  }

  /* ── UI helpers ─────────────────────────────────────── */
  var app = document.getElementById('app');
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function toast(msg, kind) {
    var t = document.createElement('div'); t.className = 'toast' + (kind ? ' toast--' + kind : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.classList.add('out'); }, 3800); setTimeout(function () { t.remove(); }, 4300);
  }
  function busy(on, msg) {
    var b = $('#busy');
    if (!on) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'busy'; document.body.appendChild(b); }
    b.innerHTML = '<div class="busy-card"><span class="spin"></span><p>' + esc(msg || 'Working…') + '</p></div>';
  }
  var LOGO = '<img src="' + (document.querySelector('link[rel=icon]').getAttribute('href').replace('favicon-32.png', 'logo-240.jpg')) + '" alt="" class="brand-logo">';


  /* ── Connect screen ─────────────────────────────────── */
  function viewConnect(err) {
    var r = S.repo;
    app.innerHTML = '<div class="connect"><div class="connect-card">' + LOGO +
      '<h1>Daily Grace <span>Console</span></h1><p class="muted">Correct any day or lesson on ' + esc(CFG.siteUrl.replace(/^https?:\/\//, '')) + ', and add new years. Changes go live about two minutes after you publish.</p>' +
      (err ? '<p class="alert alert--bad">' + esc(err) + '</p>' : '') +
      '<form id="cf"><label>GitHub key<input id="tok" type="password" autocomplete="off" placeholder="github_pat_…" required></label>' +
      '<p class="help">A fine-grained personal access token for <b>' + esc(r.owner + '/' + r.repo) + '</b> with <b>Contents: Read and write</b>. It is kept only in this browser. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Make a key</a></p>' +
      '<details><summary>Repository settings</summary><div class="grid3"><label>Owner<input id="ro" value="' + esc(r.owner) + '"></label><label>Repository<input id="rr" value="' + esc(r.repo) + '"></label><label>Branch<input id="rb" value="' + esc(r.branch) + '"></label></div></details>' +
      '<button class="btn btn--red btn--wide" type="submit">Connect</button></form></div>' +
      '<p class="connect-foot"><a href="' + esc(CFG.siteUrl) + '/">Open Daily Grace</a> · <a href="https://gbmfamily.org/">gbmfamily.org</a></p></div>';
    $('#cf').addEventListener('submit', function (e) {
      e.preventDefault(); S.token = $('#tok').value.trim();
      var nr = { owner: $('#ro').value.trim(), repo: $('#rr').value.trim(), branch: $('#rb').value.trim() || 'main' };
      if (nr.owner !== CFG.owner || nr.repo !== CFG.repo || nr.branch !== CFG.branch) ls.set('repo', JSON.stringify(nr)); else ls.del('repo');
      S.repo = nr; connect(true);
    });
  }
  function connect(fresh) {
    busy(true, 'Connecting to GitHub…');
    gh('GET', '').then(function (repo) {
      if (!repo.permissions || !repo.permissions.push) throw new Error('This key can read the repository but not change it. Give it Contents: Read and write.');
      if (fresh) ls.set('token', S.token);
      busy(true, 'Loading Daily Grace…');
      return gh('GET', '/git/ref/heads/' + encodeURIComponent(S.repo.branch)).catch(function (e) {
        if (e.status !== 409 && e.status !== 404) throw e;
        busy(true, 'Starting the empty repository…');
        return gh('PUT', '/contents/site-version.json', { message: 'Start repository', content: textToB64(JSON.stringify({ version: '0.0.0', installed: [] }, null, 2) + '\n'), branch: S.repo.branch });
      });
    }).then(function () { return Promise.all([loadRepo(), idb.get('draft').catch(function () { return null; })]); }).then(function (r) {
      if (r[1] && r[1].items) S.draft = Object.assign(emptyDraft(), r[1]);
      applyLoaded(r[0]); busy(false); if (!S.years.length) S.page = 'updates'; fromHash(); render();
    }).catch(function (e) {
      busy(false); if (e.status === 401) { ls.del('token'); S.token = null; }
      viewConnect(friendly(e));
    });
  }
  function disconnect() { ls.del('token'); S.token = null; viewConnect(); }

  /* ── Moving around ───────────────────────────────────── */
  function go(page, id) { S.page = page; S.id = id || null; S.tab = 'edit'; var h = id ? '#' + id : page === 'home' ? '' : '#' + page; history.replaceState(null, '', h || location.pathname); render(); window.scrollTo(0, 0); }
  function fromHash() {
    var h = decodeURIComponent(location.hash.slice(1)), m = /^(\d{4})\/(?:([dl])\/\d{4}-\d\d-\d\d|book)$/.exec(h);
    if (m && item(h)) { S.year = +m[1]; S.page = 'item'; S.id = h; } else if (['editions', 'import', 'updates', 'check'].indexOf(h) >= 0) S.page = h;
  }
  function nice(id) { var p = id.split('/'); return p[1] === 'book' ? p[0] + ' theme and foreword' : (p[1] === 'l' ? 'Lesson, ' : '') + DG.longDate(p[2], 'en', true); }

  function render() {
    var ch = changes(), n = ch.count;
    app.innerHTML = '<header class="top"><a class="top-brand" href="#" id="home">' + LOGO + '<span>Daily Grace <small>Console</small></span></a><div class="top-right">' +
      '<button class="pill pill--ghost' + (S.page === 'editions' || S.page === 'import' ? ' pill--cur' : '') + '" data-go="editions">Editions</button>' +
      '<button class="pill' + (n ? ' pill--on' : '') + '" id="pub"' + (n ? '' : ' disabled') + '>' + (n ? 'Publish ' + n : 'All published') + '</button>' +
      '<details class="menu"><summary aria-label="Menu">⋯</summary><div class="menu-list"><a href="' + esc(CFG.siteUrl) + '/" target="_blank" rel="noopener">Open Daily Grace</a>' +
      '<a href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Build status (Actions)</a>' +
      '<button data-go="updates">Updates' + (S.version && S.version.version !== '0.0.0' ? ' <small>(' + esc(S.version.version) + ')</small>' : '') + '</button><button id="reload">Reload from GitHub</button>' +
      (n ? '<button id="discard" class="danger">Discard all unpublished changes</button>' : '') + '<button id="out">Disconnect this browser</button></div></details></div></header>' +
      '<div class="shell' + (S.page !== 'home' ? ' has-current' : '') + '"><aside class="side" id="side"></aside><main class="main" id="main"></main></div>';
    if (S.year) renderSide(); else $('.shell').classList.add('has-current');
    renderMain();
  }
  function renderSide() {
    var side = $('#side'), q = fold(S.q), open = flags(), kinds = { d: 'days', l: 'lessons' }, byDate = {};
    open.forEach(function (f) { byDate[f.date] = 1; });
    var ys = allYears(), list = ids(S.side === 'lessons' ? 'l' : 'd');
    if (S.side === 'check') list = ids('d').concat(ids('l')).filter(function (id) { var d = id.slice(7), les = id[5] === 'l'; return open.some(function (f) { return f.date === d && /^lesson/.test(f.kind) === les; }); }).sort(function (a, b) { return a.slice(7) < b.slice(7) ? -1 : 1; });
    void kinds;
    var today = DG.today(), rows = list.map(function (id) {
      var x = item(id), d = x.date, les = id[5] === 'l', en = les ? x.en && x.en.topic : x.en && x.en.title, yo = les ? x.yo && x.yo.topic : x.yo && x.yo.title, p = DG.parts(d);
      if (q && fold([en, yo, x.en && x.en.scripture, DG.longDate(d, 'en'), p.d + ' ' + DG.MON[p.m - 1]].join(' ')).indexOf(q) < 0) return '';
      var ok = les ? [lessonReady(x.en), lessonReady(x.yo)] : [dayReady(x.en), dayReady(x.yo)];
      return '<li><a href="#' + id + '" data-id="' + id + '" class="' + (S.id === id ? 'on' : '') + (d === today ? ' now' : '') + '"><span class="n">' + p.d + '<small>' + DG.MON[p.m - 1].slice(0, 3) + '</small></span><span class="t"><b>' + esc(en || yo ? DG.titleCase(en || yo) : 'Empty') + '</b><small>' + (les ? 'Sunday School' : DG.DAY[DG.dow(d)]) + (ok[0] && ok[1] ? '' : ok[0] ? ' · no Yorùbá yet' : ok[1] ? ' · no English yet' : ' · no text yet') + '</small></span>' +
        (S.draft.items[id] ? '<i class="dot dot--blue" title="Not published yet"></i>' : S.side !== 'check' && open.some(function (f) { return f.date === d && /^lesson/.test(f.kind) === les; }) ? '<i class="dot dot--red" title="Something to check"></i>' : '') + '</a></li>';
    }).join('');
    side.innerHTML = '<div class="side-head">' + (ys.length > 1 ? '<label class="yr">Edition <select id="yr">' + ys.map(function (y) { return '<option' + (y === S.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label>' : '') +
      '<div class="tabs"><button data-side="days" class="' + (S.side === 'days' ? 'on' : '') + '">Days</button><button data-side="lessons" class="' + (S.side === 'lessons' ? 'on' : '') + '">Lessons</button><button data-side="check" class="' + (S.side === 'check' ? 'on' : '') + '">To check <b>' + open.length + '</b></button></div>' +
      '<input id="sq" type="search" placeholder="Find a date, title or passage" value="' + esc(S.q) + '" aria-label="Find"></div><ul class="hl">' + (rows || '<li class="more">' + (S.side === 'check' && !q ? 'Nothing left to check.' : 'Nothing found.') + '</li>') + '</ul>';
    var cur = $('.hl .on', side) || (S.side === 'days' && $('.hl .now', side)); if (cur && matchMedia('(min-width: 861px)').matches) { var ul = $('.hl', side); ul.scrollTop = cur.offsetTop - ul.offsetTop - 120; }
  }

  function renderMain() {
    var m = $('#main');
    if (S.page === 'item' && S.id && item(S.id)) return S.id[5] === 'd' ? viewDay(m) : S.id[5] === 'l' ? viewLesson(m) : viewBook(m);
    if (S.page === 'editions') return viewEditions(m);
    if (S.page === 'import') return viewImport(m);
    if (S.page === 'updates') return viewUpdates(m);
    viewHome(m);
  }
  function stats(y) {
    var ds = ids('d', y).filter(function (id) { return id.slice(7, 11) === String(y); }), l = ids('l', y), c = function (a, f, g) { return a.filter(function (id) { return f(item(id)[g]); }).length; };
    return { n: ds.length, en: c(ds, dayReady, 'en'), yo: c(ds, dayReady, 'yo'), ln: l.length, len: c(l, lessonReady, 'en'), lyo: c(l, lessonReady, 'yo') };
  }
  function viewHome(m) {
    if (!S.year) { m.innerHTML = '<div class="dash"><h1>Welcome</h1><p class="muted">Install the site first, from Updates.</p></div>'; return; }
    var st = stats(S.year), today = DG.today(), id = S.year + '/d/' + today, f = flags(), n = changes().items.length;
    if (!item(id)) id = S.year + '/d/' + S.year + '-01-01';
    var x = item(id) || { en: {}, yo: {} };
    m.innerHTML = '<div class="dash"><h1>Daily Grace ' + S.year + '</h1><div class="cards"><a class="card card--link" data-id="' + id + '" href="#' + id + '"><small>' + (id.slice(7) === today ? 'Today' : 'Day one') + '</small><b>' + esc(DG.titleCase((x.en || {}).title || (x.yo || {}).title || 'Empty')) + '</b></a>' +
      '<button class="card card--red card--link" data-side="check"><span class="big">' + f.length + '</span><span>to check against the book</span></button><div class="card card--blue"><span class="big">' + n + '</span><span>changed, not published yet</span></div></div>' +
      '<p class="muted">English: ' + st.en + ' of ' + st.n + ' days, ' + st.len + ' of ' + st.ln + ' lessons. Yorùbá: ' + st.yo + ' of ' + st.n + ' days, ' + st.lyo + ' of ' + st.ln + ' lessons.</p>' +
      '<div class="row"><button class="btn btn--navy" data-id="' + S.year + '/book">Theme and foreword</button><button class="btn btn--ghost" data-go="editions">Add or fill another year</button></div>' +
      (f.length ? '<h2>To check</h2><p class="muted">Found while copying the printed book. Open one, compare it with the book, correct it if needed, then tick it.</p><ul class="revlist">' + f.slice(0, 12).map(flagRow).join('') + '</ul>' + (f.length > 12 ? '<div class="row"><button class="btn btn--ghost" data-side="check">See all ' + f.length + '</button></div>' : '') : '') + '</div>';
  }
  function flagRow(f) { var id = S.year + (/^lesson/.test(f.kind) ? '/l/' : '/d/') + f.date, p = DG.parts(f.date); return '<li><a href="#' + id + '" data-id="' + id + '"><span class="n">' + p.d + '<small>' + DG.MON[p.m - 1].slice(0, 3) + '</small></span><span><small>' + ({ en: 'English', yo: 'Yorùbá', both: 'Both languages' }[f.lang] || '') + (f.page ? ', book page ' + f.page : '') + '</small>' + esc(f.note) + '</span></a></li>'; }

  /* ── Editing a day ───────────────────────────────────── */
  var YO_KEYS = ['ẹ', 'Ẹ', 'ọ', 'Ọ', 'ṣ', 'Ṣ', 'à', 'á', 'è', 'é', 'ì', 'í', 'ò', 'ó', 'ù', 'ú', 'ń', 'ǹ', '\u0300', '\u0301'];
  function keysHtml() { return '<div class="yokeys" aria-label="Yorùbá letters">' + YO_KEYS.map(function (k) { return '<button type="button" data-key="' + k + '" title="' + (k === '\u0300' ? 'Low tone mark, after a letter' : k === '\u0301' ? 'High tone mark, after a letter' : k) + '">' + (/[\u0300\u0301]/.test(k) ? '◌' + k : k) + '</button>'; }).join('') + '</div>'; }
  function field(label, key, x, rows, hint) {
    var one = function (l, name) { var v = (x[l] || {})[key] || ''; return '<label class="f"><span>' + name + '</span>' + (rows ? '<textarea data-f="' + l + '.' + key + '" rows="' + rows + '" lang="' + l + '">' + esc(v) + '</textarea>' : '<input data-f="' + l + '.' + key + '" lang="' + l + '" value="' + esc(v) + '">') + '</label>'; };
    return '<div class="fld"><h3>' + label + '</h3><div class="two">' + one('en', 'English') + one('yo', 'Yorùbá') + '</div>' + (hint || '') + '</div>';
  }
  function refState(text, stored) {
    var r = DG.parseRefs(text), n = function (l) { return l.map(function (q) { return DG.books.en[q[0]].replace('Psalms', 'Psalm') + ' ' + q[1] + (q[2] ? ':' + q[2] : '') + (q[3] !== q[1] ? '–' + q[3] + (q[4] ? ':' + q[4] : '') : q[4] !== q[2] ? '–' + q[4] : ''); }).join('; '); };
    if (!text && !stored) return '<span class="bad">No passage yet, so there is nothing to open.</span>';
    if (r) return '<span class="ok">Opens ' + esc(n(r)) + ' in the Bible.</span>';
    return '<span class="bad">This reference is not understood.' + (stored && stored.length ? ' It still opens ' + esc(n(stored)) + '.' : '') + ' Write it like Psalm 23:1–6.</span>';
  }
  function head(id, sub) {
    var kind = id[5], list = ids(kind), i = list.indexOf(id), d = id.slice(7);
    return '<div class="ed-head"><button class="back" id="back" aria-label="Back to the list">←</button><div class="ed-titles"><b>' + (kind === 'b' ? 'Theme and foreword ' + S.year : (kind === 'l' ? 'Sunday School, ' : '') + DG.longDate(d, 'en')) + '</b><small>' + sub + '</small></div>' +
      (kind === 'b' ? '' : '<div class="ed-nav"><button data-id="' + (list[i - 1] || '') + '"' + (i > 0 ? '' : ' disabled') + ' aria-label="Before">‹</button><button data-id="' + (list[i + 1] || '') + '"' + (i < list.length - 1 ? '' : ' disabled') + ' aria-label="Next">›</button></div>') + '</div>' + flagBox(id) +
      '<div class="ed-tabs"><button data-tab="edit" class="on">Edit</button><button data-tab="preview">Preview</button><button class="danger-link" id="undo"' + (S.draft.items[id] && S.pub[id] ? '' : ' hidden') + '>Undo my changes</button></div>';
  }
  function flagBox(id) {
    if (id[5] === 'b') return '';
    var les = id[5] === 'l', fs = flags(S.year, true).filter(function (f) { return f.date === id.slice(7) && /^lesson/.test(f.kind) === les; }); if (!fs.length) return '';
    return '<div class="review"><b>From the printed book</b>' + fs.map(function (f) { return '<label class="check"><input type="checkbox" data-done="' + esc(flagKey(f)) + '"> <span>' + (f.fixed ? '<em>Corrected already.</em> ' : '') + esc(f.note) + (f.page ? ' <small>(' + ({ en: 'English', yo: 'Yorùbá' }[f.lang] || 'both books') + ', page ' + f.page + ')</small>' : '') + '</span></label>'; }).join('') + '<small>Tick a line once you have checked it.</small></div>';
  }
  function viewDay(m) {
    var id = S.id, x = item(id);
    m.innerHTML = '<div class="ed">' + head(id, 'Edits are kept in this browser until you publish.') + '<div id="edit">' +
      field('Title', 'title', x) + field('Bible passage', 'scripture', x, 0, '<p class="ref" id="r1">' + refState((x.en || {}).scripture || (x.yo || {}).scripture, x.passages) + '</p>') +
      field('Key verse', 'key_verse', x, 4) + field('Key verse number', 'key_verse_ref', x) + field('Message', 'body', x, 14, '<p class="muted small">Leave an empty line to start a new paragraph. _Underscores_ make italics.</p>') +
      field('Emphasis', 'emphasis', x, 4) + field('Prayer', 'prayer', x, 4) + field('Bible in One Year', 'bible_in_one_year', x, 0, '<p class="ref" id="r2">' + refState((x.en || {}).bible_in_one_year || (x.yo || {}).bible_in_one_year, x.plan) + '</p>') +
      '</div><div id="preview" hidden></div>' + keysHtml() + '</div>';
  }
  function readDayForm() {
    var id = S.id, x = copy(item(id)); x.en = x.en || {}; x.yo = x.yo || {};
    $$('[data-f]', $('#main')).forEach(function (el) { var p = el.dataset.f.split('.'); x[p[0]][p[1]] = clean(el.value); });
    var was = item(id), ref = function (k, to) { var t = x.en[k] || x.yo[k], o = (was.en || {})[k] || (was.yo || {})[k]; if (t !== o) { var r = DG.parseRefs(t); if (r) x[to] = r; else if (!t) x[to] = []; } };
    ref('scripture', 'passages'); ref('bible_in_one_year', 'plan');
    $('#r1').innerHTML = refState(x.en.scripture || x.yo.scripture, x.passages); $('#r2').innerHTML = refState(x.en.bible_in_one_year || x.yo.bible_in_one_year, x.plan);
    return x;
  }
  function clean(s) { return String(s).normalize('NFC').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim(); }

  /* ── Editing a lesson ────────────────────────────────── */
  function bodyText(b) { return (b || []).map(function (q) { return (q.h ? '# ' + q.h + '\n' : '') + q.t; }).join('\n\n'); }
  function textBody(t) { return clean(t).split(/\n\s*\n/).filter(function (p) { return p.trim(); }).map(function (p) { var h = /^#\s*(.+)(?:\n|$)/.exec(p.trim()); return h ? { h: h[1].trim(), t: p.trim().slice(h[0].length).replace(/\s*\n\s*/g, ' ') } : { h: '', t: p.trim().replace(/\s*\n\s*/g, ' ') }; }); }
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  function pointHtml(x, i) {
    var e = ((x.en || {}).outline || [])[i] || {}, y = ((x.yo || {}).outline || [])[i] || {}, col = function (l, name, q) { return '<div><label class="f"><span>' + name + ' heading</span><input data-pt="' + l + '.title" lang="' + l + '" value="' + esc(q.title || '') + '"></label><label class="f"><span>Passage</span><input data-pt="' + l + '.scripture" lang="' + l + '" value="' + esc(q.scripture || '') + '"></label><label class="f"><span>Text</span><textarea data-pt="' + l + '.body" lang="' + l + '" rows="10">' + esc(bodyText(q.body)) + '</textarea></label></div>'; };
    return '<div class="stz" data-point><div class="stz-head"><b class="grow">Point ' + ROMAN[i] + '</b><button type="button" data-ptdel aria-label="Remove point ' + ROMAN[i] + '">×</button></div><div class="two">' + col('en', 'English', e) + col('yo', 'Yorùbá', y) + '</div></div>';
  }
  function viewLesson(m) {
    var id = S.id, x = item(id), view = copy(x); ['en', 'yo'].forEach(function (l) { view[l] = view[l] || {}; view[l].aims = (view[l].aims || []).join('\n'); });
    var n = Math.max(((x.en || {}).outline || []).length, ((x.yo || {}).outline || []).length);
    m.innerHTML = '<div class="ed">' + head(id, 'Edits are kept in this browser until you publish.') + '<div id="edit">' +
      field('Topic', 'topic', view) + '<div class="fld"><h3>Hymn</h3><label class="f f--s"><span>Number in Hymns of Grace</span><input id="hymn" inputmode="numeric" value="' + (x.hymn || '') + '"></label></div>' +
      field('Lesson passage', 'scripture', view, 0, '<p class="ref" data-r="scripture"></p>') + field('Devotional reading', 'devotional_reading', view, 0, '<p class="ref" data-r="devotional_reading"></p>') + field('Background', 'background', view, 0, '<p class="ref" data-r="background"></p>') +
      field('Memory verse', 'memory_verse', view, 3) + field('Aims', 'aims', view, 5, '<p class="muted small">One aim on each line, without numbers.</p>') + field('Introduction', 'introduction', view, 10) +
      '<div class="fld"><h3>Outline</h3><p class="muted small">Start a paragraph with # to give it its own heading, for example: # Solution to a Problem (v.12)</p><div id="pts">' + Array.apply(null, Array(n)).map(function (_, i) { return pointHtml(x, i); }).join('') + '</div><button type="button" class="btn btn--ghost btn--sm" id="ptadd">Add a point</button></div>' +
      field('Conclusion', 'conclusion', view, 8) + field('Prayer', 'prayer', view, 4) + '</div><div id="preview" hidden></div>' + keysHtml() + '</div>';
    lessonRefs(x);
  }
  function lessonRefs(x) { $$('[data-r]').forEach(function (p) { var k = p.dataset.r; p.innerHTML = refState((x.en || {})[k] || (x.yo || {})[k], (x.passages || {})[k]); }); }
  function readLessonForm() {
    var was = item(S.id), x = copy(was); x.en = x.en || {}; x.yo = x.yo || {}; x.passages = x.passages || {};
    $$('[data-f]', $('#main')).forEach(function (el) { var p = el.dataset.f.split('.'); x[p[0]][p[1]] = p[1] === 'aims' ? el.value.split('\n').map(clean).filter(Boolean) : clean(el.value); });
    var pts = $$('[data-point]');
    ['en', 'yo'].forEach(function (l) {
      x[l].outline = pts.map(function (el, i) { var g = function (k) { return $('[data-pt="' + l + '.' + k + '"]', el).value; }; return { n: ROMAN[i], title: clean(g('title')), scripture: clean(g('scripture')), body: textBody(g('body')) }; }).filter(function (q) { return q.title || q.body.length; });
    });
    var h = parseInt($('#hymn').value, 10); if (h) { if (h !== was.hymn) { x.hymn = h; delete x.hymn_title; } } else { delete x.hymn_title; x.hymn = 0; }
    ['scripture', 'devotional_reading', 'background'].forEach(function (k) { var t = x.en[k] || x.yo[k], o = (was.en || {})[k] || (was.yo || {})[k]; if (t !== o) { var r = DG.parseRefs(t); if (r) x.passages[k] = r; else if (!t) delete x.passages[k]; } });
    lessonRefs(x); return x;
  }

  /* ── Theme and foreword ──────────────────────────────── */
  function viewBook(m) {
    var x = item(S.id);
    m.innerHTML = '<div class="ed">' + head(S.id, 'The Theme of the year page.') + '<div id="edit">' + field('Theme', 'theme', x) + field('Theme passage', 'theme_ref', x) + field('Confession heading', 'confession_title', x) + field('Confession', 'confession', x, 12) + field('Foreword', 'foreword', x, 14) + field('Signed by', 'signed', x) + field('Office', 'role', x) + '</div><div id="preview" hidden></div>' + keysHtml() + '</div>';
  }
  function readBookForm() { var x = copy(item(S.id)); x.en = x.en || {}; x.yo = x.yo || {}; $$('[data-f]', $('#main')).forEach(function (el) { var p = el.dataset.f.split('.'); x[p[0]][p[1]] = clean(el.value); }); return x; }

  var formTimer;
  function keep() {
    clearTimeout(formTimer); if (S.page !== 'item' || !S.id || !$('#edit')) return;
    setItem(S.id, S.id[5] === 'd' ? readDayForm() : S.id[5] === 'l' ? readLessonForm() : readBookForm());
    var n = changes().count, b = $('#pub'); b.disabled = !n; b.classList.toggle('pill--on', !!n); b.textContent = n ? 'Publish ' + n : 'All published';
    $('#undo').hidden = !(S.draft.items[S.id] && S.pub[S.id]);
  }

  /* ── Preview: the site's own page in a frame ─────────── */
  var pvLang = 'both';
  function preview() {
    keep(); var x = item(S.id), box = $('#preview'), k = S.id[5], base = new URL(document.querySelector('link[rel=icon]').getAttribute('href').replace(/img\/.*$/, ''), location.href).href, y = copy(x), html;
    DG.YEAR = S.year; DG.DATES = {}; ids('d').forEach(function (i) { DG.DATES[i.slice(7)] = 1; });
    var F = k === 'd' ? DF : k === 'l' ? LF : BF;
    ['en', 'yo'].forEach(function (l) { y[l] = y[l] || {}; F.forEach(function (f) { y[l][f] = y[l][f] || (f === 'aims' || f === 'outline' ? [] : ''); }); }); if (k !== 'b') y.passages = y.passages || (k === 'l' ? {} : undefined); y.plan = y.plan || [];
    if (k === 'd' && y.passages && !y.passages.length) delete y.passages;
    html = k === 'd' ? DG.views.day(y, {}) : k === 'l' ? DG.views.lesson(y, {}) : DG.views.about(y);
    box.innerHTML = '<div class="pv-lang">' + [['en', 'English'], ['yo', 'Yorùbá'], ['both', 'Both']].map(function (l) { return '<button data-pv="' + l[0] + '" class="' + (pvLang === l[0] ? 'on' : '') + '">' + l[1] + '</button>'; }).join('') + '</div><iframe title="Preview" sandbox="allow-same-origin"></iframe>';
    $('iframe', box).srcdoc = '<!DOCTYPE html><html lang="en" data-lang="' + pvLang + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="' + base + 'fonts/fonts.css"><link rel="stylesheet" href="' + base + 'css/site.css"><body style="pointer-events:none"><main>' + html + '</main></body></html>';
  }

  /* ── Editions ────────────────────────────────────────── */
  function viewEditions(m) {
    var ys = allYears(), next = Math.max.apply(null, ys.concat([+DG.today().slice(0, 4)])) + 1;
    m.innerHTML = '<div class="dash"><button class="back" id="back" aria-label="Back">←</button><h1>Editions</h1><p class="muted">Each year is its own edition. A new one stays hidden until you put it online, so you can fill it slowly. When a new year begins, the site moves to that year’s edition by itself, and the older ones stay open to read.</p>' + ys.slice().reverse().map(function (y) {
      var s = stats(y), b = item(y + '/book') || {}, on = b.online !== false, bar = function (name, a, n) { return '<div class="bar-row"><span>' + name + '</span><i><b style="width:' + (n ? Math.round(a / n * 100) : 0) + '%"></b></i><small>' + a + ' of ' + n + '</small></div>'; };
      return '<section class="box"><div class="box-head"><h3 class="yrh">' + y + '</h3><span class="tag ' + (on ? 'tag--on' : '') + '">' + (on ? (S.draft.items[y + '/book'] && !(S.pub[y + '/book'] || {}).online ? 'Goes online when you publish' : 'Online') : 'Hidden, being prepared') + '</span></div>' +
        bar('Days in English', s.en, s.n) + bar('Days in Yorùbá', s.yo, s.n) + bar('Lessons in English', s.len, s.ln) + bar('Lessons in Yorùbá', s.lyo, s.ln) +
        '<div class="row"><button class="btn btn--navy btn--sm" data-yopen="' + y + '">Open</button><button class="btn btn--ghost btn--sm" data-yimport="' + y + '">Fill from a Word file</button><button class="btn btn--ghost btn--sm" data-yonline="' + y + '">' + (on ? 'Take offline' : 'Put online') + '</button></div></section>';
    }).join('') + '<section class="box"><h3>Add an edition</h3><p class="muted">Makes an empty page for every day and every Sunday. The Bible in One Year plan is copied from the latest edition, so you only change it if it changes.</p><div class="row"><label class="f f--s"><span>Year</span><input id="ny" inputmode="numeric" value="' + next + '"></label><button class="btn btn--red" id="nyadd">Add this year</button></div></section></div>';
  }
  function addYear(y) {
    if (!(y >= 2020 && y <= 2100)) return toast('Type a year, for example 2028.', 'bad');
    if (allYears().indexOf(y) >= 0) return toast(y + ' is already here.', 'bad');
    var from = allYears().filter(function (q) { return q < y; }).pop() || allYears()[0], d = y + '-01-01', E = function (F) { var o = {}; F.forEach(function (k) { o[k] = k === 'aims' || k === 'outline' ? [] : ''; }); return o; };
    S.draft.years[y] = 1; S.draft.items[y + '/book'] = { year: y, online: false, en: E(BF), yo: E(BF) };
    for (; d <= y + '-12-31'; d = DG.add(d, 1)) {
      var o = from && item(from + '/d/' + from + d.slice(4)), x = { date: d, en: E(DF), yo: E(DF), passages: [], plan: o ? copy(o.plan || []) : [] };
      if (o) ['en', 'yo'].forEach(function (l) { x[l].bible_in_one_year = (o[l] || {}).bible_in_one_year || ''; });
      S.draft.items[y + '/d/' + d] = x;
      if (DG.dow(d) === 0) S.draft.items[y + '/l/' + d] = { date: d, hymn: 0, en: E(LF), yo: E(LF), passages: {} };
    }
    S.year = y; DG.YEARS = allYears(); saveDraft(); render(); toast(y + ' added. It is hidden until you put it online.', 'good');
  }

  /* ── Filling an edition from a Word file ─────────────── */
  var I = null;
  function viewImport(m) {
    m.innerHTML = '<div class="dash"><button class="back" id="back" aria-label="Back">←</button><h1>Fill ' + S.year + ' from a Word file</h1><p class="muted">The console reads the book the way it has always been typed: the date, the title and passage, the key verse, the message, Emphasis and Prayer, with the Sunday School lessons in between. One language at a time. Nothing changes until you have seen what it found.</p>' +
      '<section class="box"><div class="pv-lang" role="group" aria-label="Language of the file"><button data-il="en" class="' + (S.il !== 'yo' ? 'on' : '') + '">English</button><button data-il="yo" class="' + (S.il === 'yo' ? 'on' : '') + '">Yorùbá</button></div>' +
      '<label class="filepick"><input type="file" id="ifile" accept=".docx,.txt"><span class="btn btn--navy">Choose the Word file…</span><span class="muted" id="iname"></span></label>' +
      '<details><summary>Or paste the text (one day, or the whole book)</summary><textarea id="itext" rows="8" placeholder="Saturday, January 1, ' + S.year + '…"></textarea><div class="row"><button class="btn btn--ghost btn--sm" id="iread">Read this text</button></div><p class="muted small">Only have the PDF? Open it, select everything, copy, and paste it here.</p></details></section><div id="ires"></div></div>';
  }
  function runImport(text, hard) {
    var lang = S.il === 'yo' ? 'yo' : 'en'; busy(true, 'Reading…');
    setTimeout(function () {
      try {
        var r = DG.importer.readBook(text, S.year, lang, hard), out = {}, ok = function (d) { return d.slice(0, 4) === String(S.year) || (d > S.year + '-12-31' && d <= (S.year + 1) + '-01-07'); };
        ['days', 'lessons'].forEach(function (k) { Object.keys(r[k]).forEach(function (d) { if (!ok(d)) { out[d.slice(0, 4)] = (out[d.slice(0, 4)] || 0) + 1; delete r[k][d]; } }); });
        r.warnings = r.warnings.filter(function (w) { return ok(w.date); }); I = { r: r, lang: lang, out: out }; showImport();
      } catch (e) { $('#ires').innerHTML = '<p class="alert alert--bad">' + esc(e.message) + '</p>'; }
      busy(false);
    }, 30);
  }
  function showImport() {
    var r = I.r, lang = I.lang, d = Object.keys(r.days).sort(), l = Object.keys(r.lessons).sort(), full = 0;
    d.forEach(function (x) { var o = item(S.year + '/d/' + x); if (o && dayReady(o[lang])) full++; }); l.forEach(function (x) { var o = item(S.year + '/l/' + x); if (o && lessonReady(o[lang])) full++; });
    I.full = full; var other = Object.keys(I.out);
    if (!d.length && !l.length) { $('#ires').innerHTML = '<p class="alert alert--bad">No day of ' + S.year + ' was found.' + (other.length ? ' The dates in this file are for ' + other.join(', ') + '. Open that edition first.' : ' Each day must start with its date on its own line, for example: Saturday, January 1, ' + S.year + '.') + '</p>'; return; }
    $('#ires').innerHTML = '<section class="box"><h3>Found in ' + (lang === 'yo' ? 'Yorùbá' : 'English') + '</h3><p><b>' + d.length + '</b> day' + (d.length === 1 ? '' : 's') + (d.length ? ', ' + DG.longDate(d[0], 'en') + (d.length > 1 ? ' to ' + DG.longDate(d[d.length - 1], 'en') : '') : '') + '. <b>' + l.length + '</b> Sunday School lesson' + (l.length === 1 ? '' : 's') + '.</p>' +
      (full ? '<label class="check"><input type="checkbox" id="iover"> <span>' + full + ' of these already have ' + (lang === 'yo' ? 'Yorùbá' : 'English') + ' text. Tick to replace them. Otherwise only the empty ones are filled.</span></label>' : '') +
      (r.warnings.length ? '<p><b>' + r.warnings.length + '</b> thing' + (r.warnings.length === 1 ? '' : 's') + ' to check. They will be added to your To check list.</p><ul class="wlist">' + r.warnings.slice(0, 40).map(function (w) { return '<li><b>' + esc(DG.longDate(w.date, 'en', true)) + '</b> ' + esc(w.note) + '</li>'; }).join('') + (r.warnings.length > 40 ? '<li>and ' + (r.warnings.length - 40) + ' more</li>' : '') + '</ul>' : '<p class="alert alert--good">Nothing looked wrong.</p>') +
      (d.length ? '<details open><summary>The first day, as it was read</summary><div class="sample"><b>' + esc(r.days[d[0]].title) + '</b><small>' + esc(r.days[d[0]].scripture) + '</small><p><i>' + esc(r.days[d[0]].key_verse) + '</i> ' + esc(r.days[d[0]].key_verse_ref) + '</p><p>' + esc(r.days[d[0]].body.slice(0, 260)) + '…</p></div></details>' : '') +
      '<div class="row"><button class="btn btn--red" id="iadd">Add to ' + S.year + '</button></div></section>';
  }
  function addImport() {
    var over = $('#iover') && $('#iover').checked, lang = I.lang, n = 0, took = {};
    var put = function (kind, src, F, ready) {
      Object.keys(src).forEach(function (d) {
        var id = S.year + '/' + kind + '/' + d, x = item(id) ? copy(item(id)) : { date: d, en: {}, yo: {}, passages: kind === 'l' ? {} : [], plan: kind === 'd' ? [] : undefined }, v = src[d];
        if (ready(x[lang]) && !over) return; took[kind + d] = 1; n++;
        x[lang] = x[lang] || {}; F.forEach(function (k) { if (v[k] && v[k].length) x[lang][k] = v[k]; else if (x[lang][k] === undefined) x[lang][k] = k === 'aims' || k === 'outline' ? [] : ''; });
        var other = lang === 'en' ? 'yo' : 'en', lead = lang === 'en' || !(x[other] || {}).scripture;    // the English reference decides what opens; Yorùbá fills in when there is none
        if (kind === 'd') { x.passages = (lead && DG.parseRefs(v.scripture)) || x.passages; x.plan = ((lang === 'en' || !(x.plan || []).length) && DG.parseRefs(v.bible_in_one_year)) || x.plan || []; }
        else { x.passages = x.passages || {}; if (v.hymn && v.hymn !== x.hymn) { x.hymn = v.hymn; delete x.hymn_title; } ['scripture', 'devotional_reading', 'background'].forEach(function (k) { var r = DG.parseRefs(v[k]); if (r && (lead || !x.passages[k])) x.passages[k] = r; }); }
        S.draft.items[id] = x; if (S.pub[id] && canon(S.pub[id]) === canon(x)) delete S.draft.items[id];
      });
    };
    put('d', I.r.days, DF, dayReady); put('l', I.r.lessons, LF, lessonReady);
    var have = {}; flags(S.year, true).forEach(function (f) { have[flagKey(f)] = 1; });
    var fl = I.r.warnings.filter(function (w) { return took['d' + w.date] || took['l' + w.date]; }).map(function (w) { return { date: w.date, lang: lang, kind: /lesson/i.test(w.note) ? 'lesson-import' : 'import', note: w.note }; }).filter(function (f) { return !have[flagKey(f)]; });
    S.draft.flags[S.year] = (S.draft.flags[S.year] || []).concat(fl);
    saveDraft(true); I = null; go('editions'); toast(n + ' filled in. Look through them, then publish.', 'good');
  }

  /* ── Updates: install code changes from a .gbmd file ── */
  var FORMAT = 'gbm-dailygrace-update';
  function isContent(p) { return /^data\/\d{4}\//.test(p); }   // the text belongs to the console and is never overwritten by default
  function bytesOf(f) {
    if (f.encoding === 'base64') { var bin = atob(f.content), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
    return new TextEncoder().encode(f.content);
  }
  function blobSha(bytes) {            // same as `git hash-object`
    var head = new TextEncoder().encode('blob ' + bytes.length + '\0');
    var all = new Uint8Array(head.length + bytes.length); all.set(head); all.set(bytes, head.length);
    return crypto.subtle.digest('SHA-1', all).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function cmpVer(a, b) {
    a = String(a || '0').split('.').map(Number); b = String(b || '0').split('.').map(Number);
    for (var i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
    return 0;
  }
  function md(s) {
    var out = [], list = false;
    String(s || '').split(/\n/).forEach(function (line) {
      var t = esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
      if (/^\s*[-*] /.test(line)) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + t.replace(/^\s*[-*] /, '') + '</li>'); return; }
      if (list) { out.push('</ul>'); list = false; }
      if (/^#{1,3} /.test(line)) out.push('<h4>' + t.replace(/^#+ /, '') + '</h4>');
      else if (line.trim()) out.push('<p>' + t + '</p>');
    });
    if (list) out.push('</ul>');
    return out.join('');
  }
  var STATUS = {
    'new': ['New', true], same: ['Already up to date', false], update: ['Update', true],
    conflict: ['You changed this since (kept unless you tick it)', false], content: ['Your text (kept unless you tick it)', false],
    remove: ['Remove', true]
  };
  var U = null; // the update file being looked at

  function analyse(pkg) {
    var paths = Object.keys(pkg.files);
    return Promise.all(paths.map(function (p) {
      var f = pkg.files[p];
      return blobSha(bytesOf(f)).then(function (sha) {
        var cur = S.tree[p];
        var st = cur === undefined ? 'new' : cur === sha ? 'same' : (f.base && cur !== f.base ? 'conflict' : 'update');
        if (st === 'update' && isContent(p) && !f.base) st = 'content';
        return { path: p, status: st, pick: STATUS[st][1] };
      });
    })).then(function (rows) {
      (pkg.delete || []).forEach(function (p) { if (S.tree[p] !== undefined) rows.push({ path: p, status: 'remove', pick: true }); });
      rows.sort(function (a, b) { return a.path < b.path ? -1 : 1; });
      return rows;
    });
  }

  function showPkg(root) {
    var pkg = U.pkg, v = S.version || { version: '0.0.0' };
    var installed = cmpVer(v.version, '0.0.0') > 0;
    var older = installed && !pkg.full && cmpVer(pkg.version, v.version) <= 0;
    var needs = pkg.requires && cmpVer(v.version, pkg.requires) < 0 && !pkg.full;
    var box = $('#upkg', root);
    box.innerHTML = '<div class="upkg"><div class="upkg-head"><span class="ver">' + esc(pkg.version) + '</span><div><b>' + esc(pkg.title || 'Update') + '</b><small>' + (pkg.full ? 'Whole site · ' : '') + 'made ' + esc(pkg.created ? new Date(pkg.created).toLocaleString() : '') + '</small></div></div>' +
      (pkg.notes ? '<div class="notes">' + md(pkg.notes) + '</div>' : '') +
      (needs ? '<p class="alert alert--bad">This update needs version ' + esc(pkg.requires) + ' or later first. Install the updates in between, in order.</p>' : '') +
      (older ? '<p class="alert alert--warn">This is not newer than what is installed (' + esc(v.version) + '). You may already have it. Installing again is safe and can repair files.</p>' : '') +
      '<ul class="ufiles">' + U.rows.map(function (r, i) {
        return '<li class="st-' + r.status + '"><label><input type="checkbox" data-ui="' + i + '"' + (r.pick ? ' checked' : '') + (r.status === 'same' ? ' disabled' : '') + '><code>' + esc(r.path) + '</code><span class="ust">' + STATUS[r.status][0] + '</span></label></li>';
      }).join('') + '</ul>' +
      '<div class="row"><button class="btn btn--red" id="ugo"' + (needs ? ' disabled' : '') + '>Install</button><span class="muted" id="ucount"></span></div></div>';
    function count() { var n = U.rows.filter(function (r) { return r.pick; }).length; $('#ucount', box).textContent = n + ' file' + (n === 1 ? '' : 's') + ' will change'; }
    count();
    $$('[data-ui]', box).forEach(function (c) { c.addEventListener('change', function () { U.rows[+c.dataset.ui].pick = c.checked; count(); }); });
    $('#ugo', box).addEventListener('click', install);
  }
  function viewUpdates(m) {
    var v = S.version || { version: '0.0.0', installed: [] }, none = cmpVer(v.version, '0.0.0') === 0, drafts = changes().count;
    m.innerHTML = '<div class="upd">' + (S.year ? '<button class="back" id="back" aria-label="Back">←</button>' : '') + '<h1>Updates</h1><p class="muted">' + (none ? 'Nothing installed yet. Choose the install file (<code>daily-grace-install-….gbmd</code>) to put the whole site in place.' : 'Installed version <b>' + esc(v.version) + '</b>.') + '</p>' +
      (drafts ? '<p class="alert alert--bad">You have ' + drafts + ' unpublished change' + (drafts > 1 ? 's' : '') + '. Publish or discard them before installing an update.</p>' : '') +
      '<label class="filepick"><input type="file" id="ufile" accept=".gbmd,.json"' + (drafts ? ' disabled' : '') + '><span class="btn btn--navy">' + (none ? 'Choose the install file…' : 'Open an update file…') + '</span><span id="uname" class="muted"></span></label><div id="upkg"></div>' +
      (v.installed && v.installed.length ? '<h2>History</h2><ul class="hist">' + v.installed.slice().reverse().map(function (i) { return '<li><b>' + esc(i.version) + '</b> ' + esc(i.title || '') + '<small>' + esc(new Date(i.installedAt).toLocaleString()) + ' · ' + (i.files || 0) + ' file' + (i.files === 1 ? '' : 's') + '</small></li>'; }).join('') + '</ul>' : '') +
      (S.year ? '<h2>A copy of the text</h2><p class="muted">Every edition in one file, with your unpublished edits, to keep or to send to the developer.</p><button class="btn btn--ghost" id="ucopy">Download a copy</button>' : '') + '</div>';
  }
  function openUpdate(file) {
    var root = $('#main'); $('#uname').textContent = file.name;
    file.text().then(function (t) {
      var pkg; try { pkg = JSON.parse(t); } catch (e) { throw new Error('This is not an update file.'); }
      if (!pkg || pkg.format !== FORMAT || !pkg.files) throw new Error('This is not a Daily Grace update file' + (pkg && pkg.format ? ' (it is a “' + pkg.format + '” file, for another site)' : '') + '.');
      busy(true, 'Checking ' + Object.keys(pkg.files).length + ' files…');
      return analyse(pkg).then(function (rows) { busy(false); U = { pkg: pkg, rows: rows }; showPkg(root); });
    }).catch(function (e) { busy(false); $('#upkg').innerHTML = '<p class="alert alert--bad">' + esc(e.message) + '</p>'; });
  }
  function install() {
    var pkg = U.pkg, picked = U.rows.filter(function (r) { return r.pick; }), v = S.version || { version: '0.0.0', installed: [] };
    var nv = { version: cmpVer(pkg.version, v.version) > 0 ? pkg.version : v.version, installed: (v.installed || []).concat([{ version: pkg.version, title: pkg.title || '', installedAt: new Date().toISOString(), files: picked.length }]) };
    var files = picked.filter(function (r) { return r.status !== 'remove'; }).map(function (r) { var f = pkg.files[r.path]; return f.encoding === 'base64' ? { path: r.path, base64: f.content, mode: f.mode } : { path: r.path, content: f.content, mode: f.mode }; });
    files.push({ path: 'site-version.json', content: JSON.stringify(nv, null, 2) + '\n' });
    busy(true, 'Installing ' + pkg.version + ' (' + picked.length + ' files)…');
    commitFiles(files, 'Install update ' + pkg.version + ': ' + (pkg.title || ''), picked.filter(function (r) { return r.status === 'remove'; }).map(function (r) { return r.path; })).then(function () { U = null; return loadRepo(); }).then(function (d) {
      applyLoaded(d); busy(false); render();
      $('#main').innerHTML = '<div class="upd"><h1>Installed ' + esc(nv.version) + '</h1><p>The change is on GitHub. The site rebuilds now.</p><ol class="steps">' + (nv.installed.length === 1 ? '<li>On GitHub open the repository, then <b>Settings → Pages</b>, and set Source to <b>GitHub Actions</b>, if that is not done yet.</li>' : '') +
        '<li>Open <b>Actions</b> and wait for the green tick, about two minutes. If a run failed, open it and choose <b>Re-run all jobs</b>.</li><li>Then refresh this page so the console updates itself too.</li></ol><div class="row"><a class="btn btn--navy" href="https://github.com/' + esc(S.repo.owner + '/' + S.repo.repo) + '/actions" target="_blank" rel="noopener">Open Actions</a><button class="btn btn--red" data-go="home">Done</button></div></div>';
    }).catch(function (e) { busy(false); toast('Not installed: ' + (/workflow/i.test(e.message) ? 'the key needs Workflows: Read and write. Edit the key on GitHub, then try again.' : friendly(e)), 'bad'); });
  }

  /* ── Publish ─────────────────────────────────────────── */
  function filesFor(year, latest, only) {                   // rebuild a year's files from the latest on GitHub plus the edits made here
    var take = function (kind) { var o = {}, pre = year + '/' + kind + '/'; Object.keys(latest.pub).forEach(function (id) { if (id.indexOf(pre) === 0) o[id] = latest.pub[id]; }); Object.keys(S.draft.items).forEach(function (id) { if (id.indexOf(pre) === 0) o[id] = S.draft.items[id]; }); return Object.keys(o).sort().map(function (k) { return o[k]; }); };
    var dir = 'data/' + year + '/', out = [], J = function (n, v) { out.push({ path: dir + n + '.json', content: JSON.stringify(v, null, 1) + '\n' }); };
    if (only.d) J('days', { year: +year, days: take('d') });
    if (only.l) J('lessons', { year: +year, lessons: take('l') });
    if (only.b) out.push({ path: dir + 'book.json', content: JSON.stringify(S.draft.items[year + '/book'] || latest.pub[year + '/book'], null, 2) + '\n' });
    if (only.f) J('review', { year: +year, flags: (latest.review[year] || []).concat(S.draft.flags[year] || []).filter(function (f) { return !S.draft.done[year + '|' + flagKey(f)]; }) });
    return out;
  }
  function publishDialog() {
    keep(); var ch = changes(); if (!ch.count) return;
    var byY = {}; ch.items.forEach(function (id) { (byY[id.slice(0, 4)] = byY[id.slice(0, 4)] || []).push(id); });
    var parts = Object.keys(byY).map(function (y) { var a = byY[y]; return a.length > 4 ? a.length + ' pages of ' + y : a.map(nice).join('; '); }), msg = (ch.years.length ? 'Add the ' + ch.years.join(', ') + ' edition' + (parts.length || ch.done.length ? '; ' : '') : '') + (parts.length ? 'Edit ' + parts.join('; ') : '') + (ch.done.length ? (parts.length ? '; ' : '') + ch.done.length + ' checked' : '');
    var d = document.createElement('div'); d.className = 'modal';
    d.innerHTML = '<div class="modal-card"><h2>Publish</h2>' + (ch.years.length ? '<p><b>New edition:</b> ' + ch.years.join(', ') + ((item(ch.years[0] + '/book') || {}).online === false ? ', hidden for now' : '') + '</p>' : '') +
      Object.keys(byY).map(function (y) { return '<p><b>' + y + ':</b> ' + byY[y].slice(0, 8).map(function (id) { return esc(nice(id)); }).join('; ') + (byY[y].length > 8 ? ' and ' + (byY[y].length - 8) + ' more' : '') + '</p>'; }).join('') + (ch.done.length ? '<p><b>Checked:</b> ' + ch.done.length + '</p>' : '') +
      '<label class="f"><span>Note for the history (optional)</span><input id="pm" value="' + esc(msg.slice(0, 180)) + '"></label><p class="muted">Live in about two minutes.</p><div class="row"><button class="btn btn--red" id="pgo">Publish now</button><button class="btn btn--ghost" id="pno">Cancel</button></div></div>';
    document.body.appendChild(d); $('#pno', d).focus();
    $('#pno', d).addEventListener('click', function () { d.remove(); });
    $('#pgo', d).addEventListener('click', function () { var m = $('#pm', d).value.trim() || msg; d.remove(); publish(m); });
  }
  function publish(message) {
    busy(true, 'Publishing…');
    loadRepo().then(function (latest) {
      var need = {}, mark = function (y, k) { (need[y] = need[y] || {})[k] = 1; }, ch = changes();
      ch.items.forEach(function (id) { mark(id.slice(0, 4), id[5]); }); ch.done.forEach(function (k) { mark(k.slice(0, 4), 'f'); }); Object.keys(S.draft.flags).forEach(function (y) { if (S.draft.flags[y].length) mark(y, 'f'); });
      ch.years.forEach(function (y) { ['d', 'l', 'b', 'f'].forEach(function (k) { mark(y, k); }); });
      var files = []; Object.keys(need).forEach(function (y) { files = files.concat(filesFor(y, latest, need[y])); });
      return commitFiles(files, message);
    }).then(function () { S.draft = emptyDraft(); return saveDraft(true); }).then(loadRepo).then(function (d) {
      applyLoaded(d); busy(false); render(); toast('Published. The site updates in about two minutes.', 'good');
    }).catch(function (e) { busy(false); toast('Not published: ' + friendly(e) + ' Your changes are still saved here.', 'bad'); });
  }
  function download(name, text) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); }

  /* ── One set of listeners ────────────────────────────── */
  var lastField = null;
  app.addEventListener('focusin', function (e) { if (e.target.matches('#edit input, #edit textarea')) lastField = e.target; });
  app.addEventListener('mousedown', function (e) { if (e.target.closest('[data-key]')) e.preventDefault(); });
  app.addEventListener('input', function (e) {
    if (e.target.id === 'sq') { S.q = e.target.value; var p = e.target.selectionStart; renderSide(); var i = $('#sq'); i.focus(); try { i.setSelectionRange(p, p); } catch (x) { /* search box */ } return; }
    if (e.target.closest('#edit')) { clearTimeout(formTimer); formTimer = setTimeout(keep, 350); }
  });
  app.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'yr') { S.year = +t.value; go('home'); }
    else if (t.dataset.done !== undefined) { var k = S.year + '|' + t.dataset.done; if (t.checked) S.draft.done[k] = 1; else delete S.draft.done[k]; saveDraft(); keep(); renderSide(); }
    else if (t.id === 'ufile' && t.files[0]) openUpdate(t.files[0]);
    else if (t.id === 'ifile' && t.files[0]) {
      var f = t.files[0]; $('#iname').textContent = f.name;
      (/\.docx$/i.test(f.name) ? f.arrayBuffer().then(DG.importer.docxText).then(function (x) { return [x, true]; }) : f.text().then(function (x) { return [x, false]; })).then(function (r) { runImport(r[0], r[1]); }).catch(function (x) { $('#ires').innerHTML = '<p class="alert alert--bad">' + esc(x.message) + '</p>'; });
    }
  });
  app.addEventListener('click', function (e) {
    var t = e.target.closest('button,a'), o; if (!t) return; o = t.dataset;
    if (o.id) { e.preventDefault(); keep(); go('item', o.id); }
    else if (t.id === 'home' || o.go) { e.preventDefault(); keep(); go(o.go || 'home'); }
    else if (t.id === 'back') { keep(); go('home'); }
    else if (o.side) { S.side = o.side; S.q = ''; if (S.page === 'home' && o.side === 'check' && !t.closest('.tabs')) { S.page = 'home'; var a = $('#side'); renderSide(); a.scrollIntoView(); } else renderSide(); }
    else if (o.tab) { S.tab = o.tab; $$('[data-tab]').forEach(function (b) { b.classList.toggle('on', b === t); }); $('#edit').hidden = S.tab !== 'edit'; $('#preview').hidden = S.tab !== 'preview'; $('.yokeys').hidden = S.tab !== 'edit'; if (S.tab === 'preview') preview(); }
    else if (o.pv) { pvLang = o.pv; preview(); }
    else if (o.key) { if (lastField) { lastField.focus(); lastField.setRangeText(o.key, lastField.selectionStart, lastField.selectionEnd, 'end'); lastField.dispatchEvent(new Event('input', { bubbles: true })); } else toast('Tap the box you are typing in first.'); }
    else if (t.id === 'undo') { if (confirm('Put this page back to what is published?')) { clearTimeout(formTimer); delete S.draft.items[S.id]; saveDraft(); render(); } }
    else if (t.id === 'ptadd') { var n = $$('[data-point]').length; if (n < ROMAN.length) $('#pts').insertAdjacentHTML('beforeend', pointHtml({}, n)); }
    else if ('ptdel' in o) { if (confirm('Remove this point from both languages?')) { t.closest('[data-point]').remove(); $$('[data-point]').forEach(function (q, i) { $('.grow', q).textContent = 'Point ' + ROMAN[i]; }); keep(); } }
    else if (o.yopen) { S.year = +o.yopen; go('home'); }
    else if (o.yimport) { S.year = +o.yimport; go('import'); }
    else if (o.yonline) { var b = copy(item(o.yonline + '/book')), s = stats(+o.yonline), on = b.online !== false; if (!on && !s.en && !s.yo) return toast('Fill in some days first.', 'bad'); if (!on && (s.en < s.n || s.yo < s.n) && !confirm('Some days are not filled in yet (English ' + s.en + ', Yorùbá ' + s.yo + ' of ' + s.n + '). Empty days are left out of the site. Put it online anyway?')) return; if (on && allYears().filter(function (y) { return (item(y + '/book') || {}).online !== false; }).length < 2) return toast('This is the only edition online, so it has to stay.', 'bad'); b.online = !on; setItem(o.yonline + '/book', b); render(); }
    else if (t.id === 'nyadd') addYear(parseInt($('#ny').value, 10));
    else if (o.il) { S.il = o.il; $$('[data-il]').forEach(function (b2) { b2.classList.toggle('on', b2 === t); }); $('#ires').innerHTML = ''; $('#ifile').value = ''; $('#iname').textContent = ''; }
    else if (t.id === 'iread') runImport($('#itext').value, false);
    else if (t.id === 'iadd') addImport();
    else if (t.id === 'pub') publishDialog();
    else if (t.id === 'reload') { busy(true, 'Reloading…'); loadRepo().then(function (d) { applyLoaded(d); busy(false); render(); toast('Up to date with GitHub.'); }).catch(function (x) { busy(false); toast(friendly(x), 'bad'); }); }
    else if (t.id === 'discard') { if (confirm('Throw away every unpublished change in this browser?')) { S.draft = emptyDraft(); if (S.years.indexOf(S.year) < 0) S.year = DG.pickYear(DG.today()); DG.YEARS = S.years; if (S.years.indexOf(S.year) < 0) S.year = S.years[0] || 0; saveDraft(); go('home'); } }
    else if (t.id === 'out') disconnect();
    else if (t.id === 'ucopy') { var files = []; allYears().forEach(function (y) { files = files.concat(filesFor(y, S, { d: 1, l: 1, b: 1, f: 1 })); }); var o2 = {}; files.forEach(function (f) { o2[f.path] = f.content; }); download('daily-grace-text-' + DG.today() + '.json', JSON.stringify({ format: 'gbm-dailygrace-backup', created: new Date().toISOString(), files: o2 })); }
  });
  window.addEventListener('beforeunload', function () { keep(); saveDraft(true); });
  window.addEventListener('hashchange', function () { if (S.years.length) { keep(); fromHash(); render(); } });
  if (S.token) connect(false); else viewConnect();
})();
