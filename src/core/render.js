/* Daily Grace: shared engine.
   Runs in Node (the build writes real pages with it) and in the browser (offline pages, today's page, the preview).
   No dependencies. Attaches itself to globalThis.DG. Every view returns the HTML that goes inside <main>. */
(function (root) {
  'use strict';

  /* YEAR is the edition being shown, YEARS every edition online, DATES the days they hold ({'2027-01-01': 1}). */
  var DG = { YEAR: 2027, YEARS: [2027], DATES: null, books: null, site: {} };

  /* ---------- text ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* Lower case, no accents or under-dots, no punctuation: "Ọkàn mi" -> "okan mi". */
  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[’'‘`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  /* The book prints titles in capitals. For lists, sharing and search engines: "The Life of Faith". */
  var SMALL = { and: 1, of: 1, the: 1, to: 1, 'in': 1, a: 1, an: 1, 'for': 1, on: 1, is: 1, by: 1, at: 1, from: 1, 'with': 1, or: 1, ati: 1 };
  function titleCase(s) {
    if (s !== s.toUpperCase()) return s;
    return s.toLowerCase().split(/(\s+|-)/).map(function (w, i) {
      if (!w.trim() || w === '-') return w;
      if (i && SMALL[w]) return w;
      if (/^(god|gods|god’s|lord|lord’s|jesus|christ)/.test(w)) return w.charAt(0).toUpperCase() + w.slice(1);
      return w.replace(/^([“‘"'(]*)(\S[\u0300-\u036f]*)/, function (m, q, c) { return q + c.toUpperCase(); });
    }).join('');
  }
  function T(en, yo) { return '<span class="ui"><span class="en">' + en + '</span><span class="yo" lang="yo">' + yo + '</span></span>'; }

  /* ---------- dates ---------- */
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MYO = ['Kínní', 'Kejì', 'Kẹta', 'Kẹrin', 'Karùn-ún', 'Kẹfà', 'Keje', 'Kẹjọ', 'Kẹsàn-án', 'Kẹwàá', 'Kọkànlá', 'Kejìlá'];
  var DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DYO = ['Ọjọ́ Àìkú', 'Ọjọ́ Ajé', 'Ọjọ́ Ìṣẹ́gun', 'Ọjọ́rú', 'Ọjọ́bọ̀', 'Ọjọ́ Ẹtì', 'Ọjọ́ Àbámẹ́ta'];
  function parts(d) { var p = d.split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function utc(d) { var p = parts(d); return new Date(Date.UTC(p.y, p.m - 1, p.d)); }
  function iso(t) { return t.toISOString().slice(0, 10); }
  function add(d, n) { var t = utc(d); t.setUTCDate(t.getUTCDate() + n); return iso(t); }
  function dow(d) { return utc(d).getUTCDay(); }
  function dayOfYear(d) { return Math.round((utc(d) - Date.UTC(parts(d).y, 0, 1)) / 864e5) + 1; }
  function sundayOf(d) { return add(d, (7 - dow(d)) % 7); }          // the Sunday School lesson a day leads up to
  function longDate(d, lang, noYear) {
    var p = parts(d), w = dow(d);
    if (lang === 'yo') return DYO[w] + ', Oṣù ' + MYO[p.m - 1] + ' ' + p.d + (noYear ? '' : ', ' + p.y);
    return DAY[w] + ' ' + p.d + ' ' + MON[p.m - 1] + (noYear ? '' : ' ' + p.y);
  }
  /* The church's day, not the phone's: Nigeria time. */
  function today(now) {
    try { return (now || new Date()).toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' }); }
    catch (e) { return iso(new Date((now || new Date()).getTime() + 36e5)); }
  }
  /* The edition for a calendar date: that year's book, else the latest one before it, else the first there is. */
  function pickYear(d) {
    var y = parts(d).y, ys = DG.YEARS.slice().sort(), best = ys[0];
    ys.forEach(function (q) { if (q <= y) best = q; });
    return best;
  }
  function has(d) { return DG.DATES ? !!DG.DATES[d] : d >= DG.YEAR + '-01-01' && d <= DG.YEAR + '-12-31'; }
  /* The day to show for a calendar date: the date itself when the book has it, else the same day in the book's year. */
  function bookDay(d) {
    if (has(d)) return { date: d, state: 'on' };
    if (d < DG.YEAR + '-01-01') return { date: DG.YEAR + '-01-01', state: 'before' };
    var md = d.slice(5) === '02-29' ? '02-28' : d.slice(5);
    md = DG.YEAR + '-' + md;
    if (!has(md) && DG.DATES) md = Object.keys(DG.DATES).sort().filter(function (q) { return q <= md; }).pop() || Object.keys(DG.DATES).sort()[0];
    return { date: md, state: 'after' };
  }

  /* ---------- addresses ----------
     Real site: /2027/01/01/. Preview (one page): #day-2027-01-01. */
  var P = {
    home: function () { return '/'; },
    day: function (d) { return '/' + d.replace(/-/g, '/') + '/'; },
    calendar: function (m) { return '/calendar/' + (m ? '#m-' + m : ''); },
    lessons: function () { return '/sunday-school/'; },
    lesson: function (d) { return '/sunday-school/' + d + '/'; },
    plan: function () { return '/bible-in-one-year/'; },
    search: function () { return '/search/'; },
    about: function () { return '/about/'; },
    app: function () { return '/app/'; }
  };
  DG.linkMode = 'path';
  /* '/yo' on the Yorùbá pages (/yo/2027/01/01/), so their links lead to other Yorùbá pages. */
  DG.prefix = '';
  var IN_YO = { home: 1, day: 1, calendar: 1, lessons: 1, lesson: 1, about: 1 };
  function href(kind, arg) {
    if (DG.linkMode === 'path') return (IN_YO[kind] ? DG.prefix : '') + P[kind](arg);
    if (kind === 'home') return '#today';
    if (kind === 'day') return '#day-' + arg;
    if (kind === 'lesson') return '#lesson-' + arg;
    if (kind === 'calendar') return '#calendar' + (arg ? '-' + arg : '');
    return '#' + ({ lessons: 'sunday-school', plan: 'bible-plan' }[kind] || kind);
  }

  /* ---------- Bible references ---------- */
  var ENALIAS = { psalms: 'PSA', psalm: 'PSA', ps: 'PSA', gen: 'GEN', ex: 'EXO', exo: 'EXO', lev: 'LEV', num: 'NUM', deut: 'DEU', josh: 'JOS', isa: 'ISA', is: 'ISA', jer: 'JER', lam: 'LAM', lamentation: 'LAM', ezek: 'EZK', dan: 'DAN', prov: 'PRO', proverb: 'PRO', matt: 'MAT', mt: 'MAT', mk: 'MRK', lk: 'LUK', jn: 'JHN', rom: 'ROM', '1 cor': '1CO', '2 cor': '2CO', gal: 'GAL', eph: 'EPH', phil: 'PHP', col: 'COL', '1 thess': '1TH', '2 thess': '2TH', '1 tim': '1TI', '2 tim': '2TI', heb: 'HEB', jas: 'JAS', '1 pet': '1PE', '2 pet': '2PE', rev: 'REV', revelations: 'REV', 'song of songs': 'SNG', 'song of solomon': 'SNG', '1 sam': '1SA', '2 sam': '2SA', '1 chron': '1CH', '2 chron': '2CH', '1 kgs': '1KI', '2 kgs': '2KI' };
  var ALIAS = null;
  function aliases() {
    if (ALIAS) return ALIAS;
    ALIAS = {};
    var b = DG.books; if (!b) return ALIAS;
    Object.keys(b.aliases_yo || {}).forEach(function (k) { ALIAS[k] = b.aliases_yo[k]; });
    Object.keys(b.yo).forEach(function (c) { ALIAS[fold(b.yo[c])] = c; });
    Object.keys(ENALIAS).forEach(function (k) { ALIAS[k] = ENALIAS[k]; });
    Object.keys(b.en).forEach(function (c) { ALIAS[fold(b.en[c])] = c; });
    return ALIAS;
  }
  function bookBefore(text) {
    var words = text.trim().split(/\s+/).slice(-4), a = aliases();
    for (var i = 0; i < words.length; i++) {
      if (/[,;:.!?”"]$/.test(words.slice(i, -1).join(' '))) continue;
      var k = fold(words.slice(i).join(' ').replace(/^[(“"‘[]+/, ''));
      if (a[k]) return a[k];
    }
    return null;
  }
  function refAttr(list) { return list.map(function (r) { return r.join('.'); }).join('|'); }
  /* Escapes the text, turns _x_ into italics and makes "Psalm 37:17; 40:2" tappable. */
  function rich(text) {
    var s = String(text || ''), out = '', last = 0, book = null, m;
    var re = /(\d{1,3})\s?:\s?(\d{1,3})[a-c]?(?:\s?[-–]\s?(\d{1,3})(?::(\d{1,3}))?[a-c]?)?/g;
    while ((m = re.exec(s))) {
      var gap = s.slice(last, m.index), b = bookBefore(gap);
      if (!b && book && /^(?:\s*,\s*\d+(?:[-–]\d+)?)*\s*[;,]\s*(?:and\s+|àti\s+)?$/.test(gap)) b = book;
      var ch = b && DG.books && DG.books.chapters[b];
      if (b && ch && +m[1] <= ch) {
        var c1 = +m[1], v1 = +m[2], c2 = m[4] ? +m[3] : c1, v2 = m[4] ? +m[4] : m[3] ? +m[3] : v1;
        if (c2 < c1 || c2 > ch || (c1 === c2 && v2 < v1)) { c2 = c1; v2 = v1; }
        out += esc(gap) + '<button type="button" class="ref" data-ref="' + [b, c1, v1, c2, v2].join('.') + '">' + esc(m[0]) + '</button>';
        book = b;
      } else { out += esc(gap + m[0]); if (gap.length > 60) book = null; }
      last = re.lastIndex;
    }
    out += esc(s.slice(last));
    return out.replace(/(^|[\s(“"‘[])_([^_]+)_(?=$|[\s).,;:!?”"’\]—–-])/g, '$1<em>$2</em>');
  }
  function paras(t) { return String(t || '').split(/\n\n+/).filter(Boolean).map(function (p) { return '<p>' + rich(p) + '</p>'; }).join(''); }
  function plain(t) { return String(t || '').replace(/(^|\s)_|_(?=\s|$|[.,;])/g, '$1'); }

  /* A whole reference line, as typed in the book, to passages: "Psalm 145:1, 10–21" → [['PSA',145,1,145,1],['PSA',145,10,145,21]].
     Whole chapters have verse 0. Returns null when any part is not understood, so the console can say so. */
  function parseRefs(text) {
    if (!DG.books) return null;
    var a = aliases(), out = [], code = null, ch = 0, verses = false;
    var bits = String(text || '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s*-\s*/g, '-').replace(/\s*:\s*/g, ':').replace(/\.\s*$/, '').split(/\s*[;,]\s*|\s+(?:and|&|àti)\s+/).filter(Boolean);
    for (var i = 0; i < bits.length; i++) {
      var span = /^(\d?\s*[^\d-]+?)-\s*(\d?\s*[^\d-]+)$/.exec(bits[i].trim());           // "2 John - Jude"
      if (span && a[fold(span[1])] && a[fold(span[2])]) {
        var all = Object.keys(DG.books.en), x = all.indexOf(a[fold(span[1])]), y = all.indexOf(a[fold(span[2])]); if (y < x) return null;
        all.slice(x, y + 1).forEach(function (k) { out.push([k, 1, 0, DG.books.chapters[k], 0]); }); code = null; continue;
      }
      var m = /^(.*?[^\d\s:.-])\.?\s*((?:\d[\d:a-c-]*)?)$/i.exec(bits[i].trim()), num = bits[i].trim();
      if (m) { var c = a[fold(m[1])]; if (!c) { if (/^\d+[a-c]?(?:-\d+[a-c]?)?$/.test(num)) c = null; else return null; } if (c) { code = c; num = m[2]; ch = 0; verses = false; } }
      if (!code) return null;
      num = num.replace(/[a-c]/gi, '');
      var max = DG.books.chapters[code], q;
      if (!num) { out.push([code, 1, 0, max, 0]); continue; }
      if ((q = /^(\d+):(\d+)(?:-(?:(\d+):)?(\d+))?$/.exec(num))) { ch = +q[1]; verses = true; var c2 = q[3] ? +q[3] : ch; out.push([code, ch, +q[2], c2, q[4] ? +q[4] : +q[2]]); ch = c2; }
      else if ((q = /^(\d+)(?:-(\d+)(?::(\d+))?)?$/.exec(num))) {
        if (max === 1 && !(+q[1] === 1 && !q[2])) { verses = true; ch = 1; }
        if (verses) out.push([code, ch, +q[1], ch, q[2] ? +q[2] : +q[1]]);
        else out.push(q[3] ? [code, +q[1], 1, +q[2], +q[3]] : [code, +q[1], 0, q[2] ? +q[2] : +q[1], 0]);
      } else return null;
      var r = out[out.length - 1]; if (r[1] < 1 || r[3] > max || r[3] < r[1] || (r[1] === r[3] && r[4] < r[2])) return null;
    }
    return out.length ? out : null;
  }

  /* Verses for one passage list, from loaded books: {CODE: {chapters:[[..]]}} */
  function versesHtml(list, books) {
    var out = '', multi = list.length > 1 || list[0][1] !== list[0][3] || !list[0][2];
    list.forEach(function (r) {
      var b = books[r[0]]; if (!b) return;
      for (var c = r[1]; c <= r[3]; c++) {
        var vs = b.chapters[c - 1] || [], from = c === r[1] && r[2] ? r[2] : 1, to = c === r[3] && r[4] ? r[4] : vs.length;
        if (multi) out += '<h4>' + esc(b.name) + ' ' + c + '</h4>';
        out += '<p>' + vs.slice(from - 1, to).map(function (v, i) { return v ? '<sup>' + (from + i) + '</sup>' + esc(v) : ''; }).filter(Boolean).join(' ') + '</p>';
      }
    });
    return out;
  }

  /* ---------- icons and art ---------- */
  function svg(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; }
  var I = DG.I = {
    sun: svg('<path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 4v4M4.2 10.2 7 13M19.8 10.2 17 13"/>'),
    cal: svg('<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    school: svg('<path d="M12 6.5C10 5 7 4.5 3.5 4.8v13.5c3.5-.3 6.5.2 8.5 1.7 2-1.5 5-2 8.5-1.7V4.8C17 4.5 14 5 12 6.5zM12 6.5V20"/>'),
    plan: svg('<path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6h9M12 12h9M12 18h9"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    prev: svg('<path d="m15 18-6-6 6-6"/>'), next: svg('<path d="m9 18 6-6-6-6"/>'),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'), down: svg('<path d="m6 9 6 6 6-6"/>'),
    check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    share: svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
    copy: svg('<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>'),
    music: svg('<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'),
    phone: svg('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10.5 18.5h3"/>'),
    church: svg('<path d="M12 2v6M9 5h6M5 22V12l7-4 7 4v10M9 22v-5a3 3 0 0 1 6 0v5"/>'),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    pen: svg('<path d="M4 20l1-4L16 5l3 3L8 19z"/>')
  };
  /* Sunrise over the hills, in the church colours. "My Year of Shining Brighter": the sun stands a little higher every day of the year. */
  function dawn(day) {
    var t = Math.min(1, Math.max(0, (day - 1) / 364)), y = Math.round(268 - t * 66), r = Math.round(46 + t * 8);
    return '<svg class="dawn" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
      '<defs><radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="760" cy="' + y + '" r="430"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".95"/><stop offset=".16" stop-color="#ff9a5c" stop-opacity=".8"/><stop offset=".5" stop-color="#e84118" stop-opacity=".34"/><stop offset="1" stop-color="#e84118" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="h1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23508f"/><stop offset="1" stop-color="#12356e"/></linearGradient>' +
      '<linearGradient id="h2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f8f1a"/><stop offset="1" stop-color="#2b4d1c"/></linearGradient></defs>' +
      '<g class="sun"><rect x="-900" y="-900" width="3000" height="1320" fill="url(#glow)"/>' +
      '<g class="rays" stroke="#ffd9a0" stroke-opacity=".28" stroke-width="3" stroke-linecap="round">' + [-80, -60, -40, -20, 0, 20, 40, 60, 80].map(function (a) {
        var q = a * Math.PI / 180, a1 = r + 22, a2 = r + 58 + (a % 40 ? 0 : 26);
        return '<path d="M' + (760 + Math.sin(q) * a1).toFixed(1) + ' ' + (y - Math.cos(q) * a1).toFixed(1) + 'L' + (760 + Math.sin(q) * a2).toFixed(1) + ' ' + (y - Math.cos(q) * a2).toFixed(1) + '"/>';
      }).join('') + '</g>' +
      '<circle cx="760" cy="' + y + '" r="' + r + '" fill="#fff1d6"/></g>' +
      '<path d="M0 316C150 262 292 270 430 306S700 338 860 292s240-34 340-6v134H0z" fill="url(#h1)"/>' +
      '<g transform="translate(486 262)"><path d="M0 74V42l26-20 26 20v32z" fill="#0d1b2a"/><path d="M52 74V50h54v24z" fill="#0d1b2a"/><path d="M52 50l6-12h42l6 12z" fill="#16304f"/><path d="M24.5 0h3v7h6v3h-6v13h-3V10h-6V7h6z" fill="#fff1d6"/><path d="M21 74V58a5 5 0 0 1 10 0v16z" fill="#ffb877"/><path d="M62 56h7v9h-7zM76 56h7v9h-7zM90 56h7v9h-7z" fill="#ffb877"/></g>' +
      '<path d="M0 352c180-42 330-22 520-6s360 12 680-34v108H0z" fill="url(#h2)"/><path d="M0 392c260-34 520-10 760-14s320-14 440-24v66H0z" fill="#1d3513"/></svg>';
  }

  /* ---------- pieces ---------- */
  function pair(en, yo, cls) {
    return '<div class="pair' + (cls ? ' ' + cls : '') + '"><div class="en">' + en + '</div><div class="yo" lang="yo">' + yo + '</div></div>';
  }
  function week(date) {
    var start = add(date, -((dow(date) + 6) % 7)), out = '';
    for (var i = 0; i < 7; i++) {
      var d = add(start, i), ok = has(d), w = dow(d);
      var inner = '<small>' + '<span class="ui"><span class="en">' + DAY[w].slice(0, 3) + '</span><span class="yo" lang="yo">' + DYO[w].replace(/^Ọjọ́ /, '') + '</span></span></small><b>' + parts(d).d + '</b>';
      out += ok ? '<a href="' + href('day', d) + '" data-day="' + d + '"' + (d === date ? ' class="is-on" aria-current="page"' : '') + ' aria-label="' + longDate(d, 'en') + '">' + inner + '</a>' : '<span class="off">' + inner + '</span>';
    }
    return '<nav class="week" aria-label="This week">' + out + '</nav>';
  }

  /* ---------- day ---------- */
  function dayView(day, opts) {
    opts = opts || {};
    var d = day.date, p = parts(d), e = day.en, y = day.yo, prev = add(d, -1), next = add(d, 1), sun = sundayOf(d), les = opts.lesson;
    var hasPrev = !!opts.prev, hasNext = !!opts.next;
    var ref = day.passages ? refAttr(day.passages) : '';
    function verse(q) { return '<blockquote><p>' + esc(q.key_verse) + '</p>' + (q.key_verse_ref ? '<cite>' + esc(/\p{L}{4,}.*\d+[:]/u.test(q.key_verse_ref) ? q.key_verse_ref : q.scripture + ' · ' + q.key_verse_ref) + '</cite>' : '<cite>' + esc(q.scripture) + '</cite>') + '</blockquote>'; }
    var notice = opts.state === 'before' ? '<p class="notice">' + T('Daily Grace ' + DG.YEAR + ' begins on ' + longDate(d, 'en', true) + '. This is day one, ready for you.', 'Oore Ọ̀fẹ́ Ojoojúmọ́ ' + DG.YEAR + ' yóò bẹ̀rẹ̀ ní ' + longDate(d, 'yo', true) + '.') + '</p>'
      : opts.state === 'after' ? '<p class="notice">' + T('This is the ' + DG.YEAR + ' reading for today’s date.', 'Èyí ni kíkà ' + DG.YEAR + ' fún ọjọ́ òní.') + '</p>' : '';
    return '<article class="day" data-date="' + d + '">' +
      '<header class="hero">' + dawn(dayOfYear(d)) + '<div class="wrap hero-in">' + notice +
      '<div class="datebar">' + (hasPrev ? '<a class="round" href="' + href('day', prev) + '" rel="prev" aria-label="Previous day">' + I.prev + '</a>' : '<span class="round off">' + I.prev + '</span>') +
      '<a class="date" href="' + href('calendar', p.m) + '"><b>' + p.d + '</b><span><span class="ui"><span class="en">' + DAY[dow(d)] + '</span><span class="yo" lang="yo">' + DYO[dow(d)] + '</span></span><span class="ui"><span class="en">' + MON[p.m - 1] + ' ' + p.y + '</span><span class="yo" lang="yo">Oṣù ' + MYO[p.m - 1] + ' ' + p.y + '</span></span></span></a>' +
      (hasNext ? '<a class="round" href="' + href('day', next) + '" rel="next" aria-label="Next day">' + I.next + '</a>' : '<span class="round off">' + I.next + '</span>') + '</div>' +
      '<h1><span class="en">' + esc(e.title) + '</span><span class="yo" lang="yo">' + esc(y.title) + '</span></h1>' +
      '</div></header>' +
      '<div class="wrap">' + week(d) +
      (day.only ? '<p class="only">' + (day.only === 'en' ? T('The Yorùbá text for this day is not ready yet.', 'Èdè Yorùbá fún ọjọ́ yìí kò tíì ṣetán.') : T('The English text for this day is not ready yet.', 'Èdè Gẹ̀ẹ́sì fún ọjọ́ yìí kò tíì ṣetán.')) + '</p>' : '') +
      (e.key_verse || y.key_verse ? pair(verse(e), verse(y), 'verse') : '') +
      (ref ? '<section class="passage"><button type="button" class="open" data-passage="' + ref + '" aria-expanded="false">' + I.school + '<span><small>' + T('Today’s reading', 'Bíbélì kíkà tòní') + '</small><span class="en">' + esc(e.scripture) + '</span><span class="yo" lang="yo">' + esc(y.scripture) + '</span></span>' + I.down + '</button><div class="passage-body" hidden></div></section>' : '') +
      pair(paras(e.body), paras(y.body), 'body') +
      (e.emphasis || y.emphasis ? '<section class="emph"><h2>' + T('Emphasis', 'Àtẹnumọ́') + '</h2>' + pair(paras(e.emphasis), paras(y.emphasis)) + '</section>' : '') +
      (e.prayer || y.prayer ? '<section class="pray"><h2>' + T('Prayer', 'Àdúrà') + '</h2>' + pair(paras(e.prayer), paras(y.prayer)) + '</section>' : '') +
      '<div class="doing"><button type="button" class="btn done" data-done="' + d + '" aria-pressed="false">' + I.check + '<span class="off-l">' + T('I have read this', 'Mo ti kà á') + '</span><span class="on-l">' + T('Read. Well done', 'O ti kà á. O ṣeun') + '</span></button>' +
      '<button type="button" class="btn line" data-share-day="' + d + '">' + I.share + T('Share', 'Pín in') + '</button></div>' +
      (day.plan && day.plan.length ? '<section class="oneyear"><button type="button" class="tick" data-plan="' + d + '" aria-pressed="false" aria-label="Mark this Bible reading as done">' + I.check + '</button><div><h2>' + T('Bible in One Year', 'Bíbélì ní Ọdún Kan') + '</h2><p><span class="en">' + esc(e.bible_in_one_year) + '</span><span class="yo" lang="yo">' + esc(y.bible_in_one_year) + '</span></p></div><button type="button" class="btn small" data-ref="' + refAttr(day.plan) + '">' + T('Read', 'Kà á') + '</button></section>' : '') +
      '<section class="note"><label for="note">' + I.pen + T('My notes', 'Àkọsílẹ̀ mi') + '</label><textarea id="note" data-note="' + d + '" rows="3" placeholder="What is God saying to you today?"></textarea><small data-note-state>Only on this device. Nobody else can see it.</small></section>' +
      (les ? lessonCard(les, dow(d) === 0) : '') +
      '<nav class="after">' + (hasPrev && opts.prev ? '<a href="' + href('day', prev) + '" rel="prev">' + I.prev + '<span><small>' + longDate(prev, 'en', true) + '</small><span class="en">' + esc(titleCase(opts.prev.en)) + '</span><span class="yo" lang="yo">' + esc(titleCase(opts.prev.yo)) + '</span></span></a>' : '<span></span>') +
      (hasNext && opts.next ? '<a href="' + href('day', next) + '" rel="next"><span><small>' + longDate(next, 'en', true) + '</small><span class="en">' + esc(titleCase(opts.next.en)) + '</span><span class="yo" lang="yo">' + esc(titleCase(opts.next.yo)) + '</span></span>' + I.next + '</a>' : '') + '</nav>' +
      '</div></article>';
  }
  function lessonCard(l, now) {
    return '<a class="lesson-card" href="' + href('lesson', l.date) + '"><small>' + (now ? T('Sunday School today', 'Ilé-Ẹ̀kọ́ Ọjọ́ Ìsinmi lónìí') : T('Sunday School, ' + longDate(l.date, 'en', true).replace('Sunday ', ''), 'Ilé-Ẹ̀kọ́ Ọjọ́ Ìsinmi, Oṣù ' + MYO[parts(l.date).m - 1] + ' ' + parts(l.date).d)) + '</small><strong><span class="en">' + esc(l.en) + '</span><span class="yo" lang="yo">' + esc(l.yo) + '</span></strong><span class="en">' + esc(l.ref_en) + '</span><span class="yo" lang="yo">' + esc(l.ref_yo) + '</span>' + I.arrow + '</a>';
  }

  /* ---------- plain page top ---------- */
  function top(en, yo, sub) {
    return '<header class="top"><div class="wrap"><h1>' + T(en, yo) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div></header>';
  }

  /* Shown only once there is more than one edition. */
  function years() {
    if (DG.YEARS.length < 2) return '';
    return '<nav class="years" aria-label="Edition">' + DG.YEARS.map(function (y) { return '<button type="button" data-year="' + y + '" aria-pressed="' + (y === DG.YEAR) + '">' + y + '</button>'; }).join('') + '</nav>';
  }

  /* ---------- calendar ---------- */
  function calendarView(index, month) {
    month = month || 1;
    var tabs = MON.map(function (m, i) { return '<a href="' + href('calendar', i + 1) + '" data-month="' + (i + 1) + '"' + (i + 1 === month ? ' class="is-on"' : '') + '><span class="ui"><span class="en">' + m.slice(0, 3) + '</span><span class="yo" lang="yo">' + MYO[i] + '</span></span></a>'; }).join('');
    return top('Calendar', 'Kàlẹ́ńdà', T('Every day of ' + DG.YEAR + '. Pick a date, or read down the month.', 'Gbogbo ọjọ́ inú ọdún ' + DG.YEAR + '.')) +
      '<div class="wrap">' + years() + '<nav class="months scroll"aria-label="Months">' + tabs + '</nav>' +
      MON.map(function (m, i) { return monthHtml(index, i + 1, i + 1 !== month); }).join('') + '</div>';
  }
  function monthHtml(index, m, hidden) {
    var pre = DG.YEAR + '-' + ('0' + m).slice(-2), days = index.days.filter(function (x) { return x.date.slice(0, 7) === pre; });
    var lead = (dow(pre + '-01') + 6) % 7, grid = '';
    for (var i = 0; i < 7; i++) grid += '<i>' + 'MTWTFSS'.charAt(i) + '</i>';
    for (i = 0; i < lead; i++) grid += '<span></span>';
    days.forEach(function (x) { grid += '<a href="' + href('day', x.date) + '" data-day="' + x.date + '"' + (dow(x.date) === 0 ? ' class="sun"' : '') + ' aria-label="' + longDate(x.date, 'en') + ': ' + esc(titleCase(x.en)) + '">' + parts(x.date).d + '</a>'; });
    return '<section class="month" id="m-' + m + '" data-month-panel="' + m + '"' + (hidden ? ' hidden' : '') + '><div class="grid-wrap"><h2>' + T(MON[m - 1], 'Oṣù ' + MYO[m - 1]) + '</h2><div class="cal">' + grid + '</div></div>' +
      '<ul class="rows">' + days.map(function (x) { return dayRow(x, index); }).join('') + '</ul></section>';
  }
  function dayRow(x) {
    return '<li><a class="row" href="' + href('day', x.date) + '" data-day="' + x.date + '"><span class="num"><b>' + parts(x.date).d + '</b><small>' + DAY[dow(x.date)].slice(0, 3) + '</small></span><span class="what"><strong><span class="en">' + esc(titleCase(x.en)) + '</span><span class="yo" lang="yo">' + esc(titleCase(x.yo)) + '</span></strong><small><span class="en">' + esc(x.ref_en) + '</span><span class="yo" lang="yo">' + esc(x.ref_yo) + '</span></small></span></a></li>';
  }

  /* ---------- Sunday School ---------- */
  function lessonsView(index) {
    var byM = {}, all = index.lessons.filter(function (l) { return !l.year || l.year === DG.YEAR; });
    all.forEach(function (l) { var k = l.date.slice(0, 7); (byM[k] = byM[k] || []).push(l); });
    return top('Sunday School', 'Ilé-Ẹ̀kọ́ Ọjọ́ Ìsinmi', T(all.length + ' lessons, one for each Sunday, with the hymn to sing.', 'Ẹ̀kọ́ ' + all.length + ', ọ̀kan fún ọjọ́ ìsinmi kọ̀ọ̀kan.')) +
      '<div class="wrap">' + years() + '<div data-next-lesson></div>' + Object.keys(byM).map(function (k) {
        var m = +k.slice(5);
        return '<section class="lm"><h2>' + T(MON[m - 1] + (k.slice(0, 4) == DG.YEAR ? '' : ' ' + k.slice(0, 4)), 'Oṣù ' + MYO[m - 1]) + '</h2><ul class="rows">' + byM[k].map(function (l) {
          return '<li><a class="row" href="' + href('lesson', l.date) + '"><span class="num"><b>' + parts(l.date).d + '</b><small>' + MON[m - 1].slice(0, 3) + '</small></span><span class="what"><strong><span class="en">' + esc(titleCase(l.en)) + '</span><span class="yo" lang="yo">' + esc(titleCase(l.yo)) + '</span></strong><small><span class="en">' + esc(l.ref_en) + '</span><span class="yo" lang="yo">' + esc(l.ref_yo) + '</span></small></span></a></li>';
        }).join('') + '</ul></section>';
      }).join('') + '</div>';
  }
  function lessonView(l, opts) {
    opts = opts || {};
    var e = l.en, y = l.yo, p = parts(l.date), hy = l.hymn;
    function refBtn(k, en, yo) {
      var a = l.passages && l.passages[k] && l.passages[k].length ? l.passages[k] : null;
      if (!e[k] && !y[k]) return '';
      return '<div><dt>' + T(en, yo) + '</dt><dd>' + (a ? '<button type="button" class="ref" data-ref="' + refAttr(a) + '">' : '<span>') + '<span class="en">' + esc(e[k]) + '</span><span class="yo" lang="yo">' + esc(y[k] || e[k]) + '</span>' + (a ? '</button>' : '</span>') + '</dd></div>';
    }
    function point(q) {
      return '<h3><b>' + esc(q.n) + '</b><span>' + esc(q.title) + (q.scripture ? '<small>' + rich(q.scripture) + '</small>' : '') + '</span></h3>' + q.body.map(function (b) { return '<p>' + (b.h ? '<strong>' + rich(b.h) + '.</strong> ' : '') + rich(b.t) + '</p>'; }).join('');
    }
    var pts = '';
    if (e.outline.length === y.outline.length) e.outline.forEach(function (q, i) { pts += pair(point(q), point(y.outline[i]), 'body point'); });
    else pts = pair(e.outline.map(point).join(''), y.outline.map(point).join(''), 'body point');
    return '<article class="lesson" data-lesson="' + l.date + '"><header class="hero">' + dawn(dayOfYear(l.date)) + '<div class="wrap hero-in"><p class="kick"><a href="' + href('lessons') + '">' + T('Sunday School', 'Ilé-Ẹ̀kọ́ Ọjọ́ Ìsinmi') + '</a> · ' + T(p.d + ' ' + MON[p.m - 1] + ' ' + p.y, 'Oṣù ' + MYO[p.m - 1] + ' ' + p.d + ', ' + p.y) + '</p>' +
      '<h1><span class="en">' + esc(e.topic) + '</span><span class="yo" lang="yo">' + esc(y.topic) + '</span></h1></div></header><div class="wrap">' +
      '<dl class="facts">' + refBtn('scripture', 'Lesson', 'Ẹ̀kọ́') + refBtn('devotional_reading', 'Devotional reading', 'Fún ìsìn') + refBtn('background', 'Background', 'Fún ìpalẹ̀mọ́') + '</dl>' +
      pair('<blockquote><p>' + rich(e.memory_verse) + '</p><cite>Memory verse</cite></blockquote>', '<blockquote><p>' + rich(y.memory_verse) + '</p><cite>Ẹsẹ àkọ́sórí</cite></blockquote>', 'verse') +
      (hy ? '<a class="hymn" href="' + esc(DG.site.hymnsUrl || 'https://hymns.gbmfamily.org') + '/hymns/' + hy + '/" data-hymn="' + hy + '">' + I.music + '<span><small>' + T('Hymn to sing, Hymns of Grace', 'Orin, Hymns of Grace') + '</small><strong>' + hy + (l.hymn_title ? '. <span class="en">' + esc(l.hymn_title.en || l.hymn_title.yo) + '</span><span class="yo" lang="yo">' + esc(l.hymn_title.yo || l.hymn_title.en) + '</span>' : '') + '</strong></span>' + I.arrow + '</a>' : '') +
      '<section class="aims"><h2>' + T('By the end of this lesson', 'Ète ẹ̀kọ́') + '</h2>' + pair('<ol>' + e.aims.map(function (a) { return '<li>' + rich(a) + '</li>'; }).join('') + '</ol>', '<ol>' + y.aims.map(function (a) { return '<li>' + rich(a) + '</li>'; }).join('') + '</ol>') + '</section>' +
      '<h2 class="part">' + T('Introduction', 'Ọ̀rọ̀ ìṣáájú') + '</h2>' + pair(paras(e.introduction), paras(y.introduction), 'body') +
      '<h2 class="part">' + T('Lesson outline', 'Àlàyé lórí ẹ̀kọ́') + '</h2>' + pts +
      '<h2 class="part">' + T('Conclusion', 'Ọ̀rọ̀ ìparí') + '</h2>' + pair(paras(e.conclusion), paras(y.conclusion), 'body') +
      (e.prayer || y.prayer ? '<section class="pray"><h2>' + T('Prayer', 'Àdúrà') + '</h2>' + pair(paras(e.prayer), paras(y.prayer)) + '</section>' : '') +
      '<div class="doing"><button type="button" class="btn line" data-share-lesson="' + l.date + '">' + I.share + T('Share this lesson', 'Pín ẹ̀kọ́ yìí') + '</button></div>' +
      '<nav class="after">' + (opts.prev ? '<a href="' + href('lesson', opts.prev.date) + '" rel="prev">' + I.prev + '<span><small>' + longDate(opts.prev.date, 'en', true) + '</small><span class="en">' + esc(titleCase(opts.prev.en)) + '</span><span class="yo" lang="yo">' + esc(titleCase(opts.prev.yo)) + '</span></span></a>' : '<span></span>') + (opts.next ? '<a href="' + href('lesson', opts.next.date) + '" rel="next"><span><small>' + longDate(opts.next.date, 'en', true) + '</small><span class="en">' + esc(titleCase(opts.next.en)) + '</span><span class="yo" lang="yo">' + esc(titleCase(opts.next.yo)) + '</span></span>' + I.next + '</a>' : '') + '</nav></div></article>';
  }

  /* ---------- a hymn, shown over the lesson ---------- */
  function hymnView(h) {
    var has = { en: h.stanzas.some(function (s) { return s.en && s.en.length; }), yo: h.stanzas.some(function (s) { return s.yo && s.yo.length; }) };
    function side(l) {                                                  // a hymn the book has in one language only is shown in that one, and says so
      var g = has[l] ? l : l === 'en' ? 'yo' : 'en';
      return { l: g, name: (h.title && (h.title[g] || h.title.yo || h.title.en)) || '', note: g === l ? '' : '<p class="hymn-only">' + (l === 'en' ? 'The hymn book has this one in Yorùbá only.' : 'Èdè Gẹ̀ẹ́sì nìkan ni orin yìí wà.') + '</p>' };
    }
    var E = side('en'), Y = side('yo');
    function lines(s, x) { var t = s[x.l] || []; return t.length ? '<p lang="' + x.l + '">' + t.map(function (q) { return '<span class="sung">' + esc(q) + '</span>'; }).join(' ') + '</p>' : ''; }
    function head(x) { return '<h3 lang="' + x.l + '">' + esc(x.name) + '</h3>' + x.note; }
    return '<div class="hymn-text' + (E.l === Y.l ? ' only-' + E.l : '') + '">' + pair(head(E), head(Y)) + h.stanzas.map(function (s) {
      var r = s.type !== 'verse';
      return '<section class="stanza' + (r ? ' refrain' : '') + '"><b class="st-n">' + (r ? T('Refrain', 'Ègbè') : esc(s.number || '')) + '</b>' + pair(lines(s, E), lines(s, Y)) + '</section>';
    }).join('') + (h.author ? '<p class="credit">' + esc(h.author) + '</p>' : '') + '</div>';
  }

  /* ---------- Bible in One Year ---------- */
  function planView(index) {
    return top('Bible in One Year', 'Bíbélì ní Ọdún Kan', T('The whole Bible, a few chapters a day. Tap a reading to open it here.', 'Gbogbo Bíbélì, orí díẹ̀ lójoojúmọ́. Tẹ kíkà kan láti ṣí i.')) +
      '<div class="wrap">' + years() + '<div class="progress" data-progress><div><i></i></div><p></p></div>' + MON.map(function (m, i) {
        var pre = DG.YEAR + '-' + ('0' + (i + 1)).slice(-2);
        return '<details class="pm" id="p-' + (i + 1) + '" data-plan-month="' + (i + 1) + '"><summary>' + T(m, 'Oṣù ' + MYO[i]) + '<small data-plan-count></small>' + I.down + '</summary><ul>' + index.days.filter(function (x) { return x.date.slice(0, 7) === pre && x.plan && x.plan.length; }).map(function (x) {
          return '<li><button type="button" class="tick" data-plan="' + x.date + '" aria-pressed="false" aria-label="Done: ' + esc(x.plan_en) + '">' + I.check + '</button><button type="button" class="go" data-ref="' + refAttr(x.plan) + '"><small>' + parts(x.date).d + ' ' + m.slice(0, 3) + '</small><span class="en">' + esc(x.plan_en) + '</span><span class="yo" lang="yo">' + esc(x.plan_yo) + '</span></button></li>';
        }).join('') + '</ul></details>';
      }).join('') + '</div>';
  }

  /* ---------- search, about, app ---------- */
  function searchView() {
    return top('Search', 'Wá a', '') + '<div class="wrap"><form class="find" role="search" data-search><label class="sr" for="q">Search Daily Grace</label>' + I.search + '<input id="q" type="search" placeholder="Words, a Bible passage or a date" autocomplete="off" enterkeyhint="search"></form>' +
      '<p class="tips" data-tips>' + ['forgiveness', 'Psalm 23', '14 February', 'ìgbàgbọ́', 'Holy Spirit'].map(function (q) { return '<button type="button" data-try="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</p><div data-results aria-live="polite"></div></div>';
  }
  function aboutView(book) {
    function sign(b) { return !b.signed ? '' : '<p class="sign"><b>' + esc(b.signed) + '</b><br>' + esc(b.role) + '</p>'; }
    var e = book.en, y = book.yo;
    return '<header class="hero theme">' + dawn(365) + '<div class="wrap hero-in"><p class="kick">' + T(DG.YEAR + (e.theme_ref ? ' · ' + esc(e.theme_ref) : ''), DG.YEAR + (y.theme_ref ? ' · ' + esc(y.theme_ref) : '')) + '</p><h1><span class="en">' + esc(e.theme || 'Daily Grace ' + DG.YEAR) + '</span><span class="yo" lang="yo">' + esc(y.theme || 'Oore Ọ̀fẹ́ Ojoojúmọ́ ' + DG.YEAR) + '</span></h1></div></header><div class="wrap">' + years() +
      '<h2 class="part">' + T(esc(e.confession_title || 'Confession'), esc(y.confession_title || 'Ìjẹ́wọ́')) + '</h2>' + pair(paras(e.confession) + sign(e), paras(y.confession) + sign(y), 'body') +
      '<h2 class="part" id="foreword">' + T('Foreword', 'Ọ̀rọ̀ àkọ́sọ') + '</h2>' + pair(paras(e.foreword) + sign(e), paras(y.foreword) + sign(y), 'body') +
      '<h2 class="part">' + T('The printed book', 'Ìwé títẹ̀') + '</h2><div class="body"><p>Daily Grace is also printed every year, in English and in Yorùbá. Ask at your assembly for a copy' + (DG.site.email ? ', or write to <a href="mailto:' + esc(DG.site.email) + '">' + esc(DG.site.email) + '</a>' : '') + '.</p><p class="credit">Bible text: King James Version (public domain). Yorùbá: Biblica® Open Yoruba Contemporary Bible™ © 2009, 2017 Biblica, Inc., used under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, free at open.bible. Some key verses in the book are quoted from other translations.</p></div></div>';
  }
  function appView() {
    return top('Keep it on your phone', 'Fi í sórí fóònù rẹ', T('Daily Grace opens like an app, and works without data once it is saved.', 'Oore Ọ̀fẹ́ Ojoojúmọ́ ń ṣiṣẹ́ láìsí dátà lẹ́yìn tí o bá ti fi í pamọ́.')) +
      '<div class="wrap app"><section><h2>1. ' + T('Put it on your home screen', 'Fi í sójú fóònù rẹ') + '</h2><button type="button" class="btn done" data-install-btn>' + I.phone + 'Install the app</button><p data-install-help hidden></p></section>' +
      '<section><h2>2. ' + T('Save the year for offline', 'Fi ọdún náà pamọ́') + '</h2><p>Every devotion and Sunday School lesson of the year, in both languages, about 3 MB.</p><label class="chk"><input type="checkbox" id="with-bible" checked> Save the Bible too, English and Yorùbá (about 10 MB more)</label><button type="button" class="btn done" data-save-all>' + 'Save for offline</button><div class="progress" data-save hidden><div><i></i></div><p></p></div></section></div>';
  }

  DG.esc = esc; DG.fold = fold; DG.titleCase = titleCase; DG.plain = plain; DG.rich = rich; DG.href = href; DG.path = P;
  DG.MON = MON; DG.MYO = MYO; DG.DAY = DAY; DG.DYO = DYO; DG.parts = parts; DG.add = add; DG.dow = dow; DG.longDate = longDate; DG.today = today; DG.bookDay = bookDay; DG.pickYear = pickYear; DG.sundayOf = sundayOf; DG.dayOfYear = dayOfYear;
  DG.versesHtml = versesHtml; DG.refAttr = refAttr; DG.parseRefs = parseRefs; DG.lessonCard = lessonCard; DG.T = T; DG.dawn = dawn;
  DG.bookFor = function (name) { return aliases()[fold(name)] || null; };
  DG.views = { day: dayView, calendar: calendarView, lessons: lessonsView, lesson: lessonView, hymn: hymnView, plan: planView, search: searchView, about: aboutView, app: appView };
  root.DG = DG;
  if (typeof module !== 'undefined' && module.exports) module.exports = DG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
