/* Reads a year of Daily Grace out of plain text, as typed in Word or copied from the PDF, one language at a time.
   It relies on the layout the printed book has always had:

     Bible in One Year: Genesis 1-3
     Friday, January 1, 2027
     THE LIFE OF FAITH - 1 Timothy 6:11-16
     "Fight the good fight of faith..." - V.12.
     (the message)
     Emphasis: ...
     Prayer: ...

   and, for Sunday School, "JANUARY 3, 2027 – SUNDAY SCHOOL LESSON" with TOPIC, DEVOTIONAL READING and so on, then the same
   line again with the hymn (HOG:11) before the lesson itself. Whatever it is unsure of is reported, never guessed silently.
   Used by the console; needs render.js (DG). */
(function (root) {
  'use strict';
  var DG = root.DG || (typeof require !== 'undefined' ? require('./render.js') : null), fold = DG.fold;
  var EN_M = DG.MON.map(function (m) { return m.toLowerCase(); });
  var YO_M = [['kinni', 'kini', 'okinni', 'ikinni'], ['keji'], ['keta'], ['kerin'], ['karun un', 'karun'], ['kefa'], ['keje'], ['kejo'], ['kesan an', 'kesan'], ['kewaa', 'kewa'], ['kokanla'], ['kejila']];
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  function squash(s) { return fold(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function pad(n) { return ('0' + n).slice(-2); }
  function tidy(t) {
    return String(t || '').normalize('NFC').replace(/[\u00ad\u200b\ufeff]/g, '').replace(/\s+/g, ' ').replace(/ +([,;!?.](?=\s|$))/g, '$1').replace(/([(\[“]) +(?=\S)/g, '$1').trim();
  }
  function spaceDash(r) { return tidy(r).replace(/\s*[-–—]\s*(?=\d)/g, '–').replace(/[\s.–-]+$/, ''); }

  /* "Friday, January 1, 2027" or "Ọjọ́ Ẹtì, Oṣù Kínní 1, 2027" → 2027-01-01 (the whole line must be a date). */
  function dateLine(line, year) {
    var f = squash(line), m, mo = -1, d, y;
    if (f.length > 60 || !/\d/.test(f)) return null;
    if ((m = /^(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day )?([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?: (20\d\d))?$/.exec(f))) { mo = EN_M.indexOf(m[1]); d = +m[2]; y = m[3]; }
    else if ((m = /^(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day )?(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)(?: (20\d\d))?$/.exec(f))) { mo = EN_M.indexOf(m[2]); d = +m[1]; y = m[3]; }
    else if (/^ojo/.test(f)) {                             // "Ọjọ́ Ajé, Oṣù Kẹta 8, Ọdún 2027", "Ọjọ́bọ̀, Ọjọ́ 15, Oṣù Kẹrin, 2027" and the like
      y = (/\b(20\d\d)\b/.exec(f) || [])[1]; if (!y) return null;
      var left = f.replace(/\b20\d\d\b/, ' '); d = +(/\b(\d{1,2})\b/.exec(left) || [])[1] || 0; left = left.replace(/\b\d{1,2}\b/, ' ');
      left = left.replace(/\b(?:ojo ?(?:aiku|aje|isegun|ru|bo|eti|abameta)?|osu|odun|ti|o)\b/g, ' ');
      YO_M.forEach(function (a, i) { a.forEach(function (n) { if (new RegExp('^\\s*' + n + '\\s*$').test(left)) mo = i; }); });
      if (mo >= 0 && !d) return 'next';                    // no day number printed
    }
    if (mo < 0 || !d || d > 31) return null;
    var iso = (y || year) + '-' + pad(mo + 1) + '-' + pad(d);
    return DG.add(iso, 0) === iso ? iso : null;
  }
  /* "JANUARY 3, 2027 – SUNDAY SCHOOL LESSON – HOG:11." */
  function lessonLine(line, year) {
    var f = squash(line), m, mo = -1, d, y, hymn = /(?:hog|orin)\D{0,12}(\d{1,3})/i.exec(f);
    var caps = (line.match(/\p{Lu}/gu) || []).length, low = (line.match(/\p{Ll}/gu) || []).length;
    if (!/sunday school|ile eko ojo isinmi|eko ojo isinmi|eko ile eko/.test(f) || f.length > 130 || low > caps) return null;
    if ((m = /([a-z]+) (\d{1,2})(?: (20\d\d))? /.exec(f + ' ')) && EN_M.indexOf(m[1]) >= 0) { mo = EN_M.indexOf(m[1]); d = +m[2]; y = m[3]; }
    else YO_M.some(function (a, i) { return a.some(function (n) { var q = new RegExp('(?:osu )?' + n + ' (\\d{1,2})(?: (20\\d\\d))?').exec(f); if (q) { mo = i; d = +q[1]; y = q[2]; } return !!q; }); });
    if (mo < 0 || !d) return { date: null, hymn: hymn ? +hymn[1] : 0 };                 // the Yorùbá book spells the day out: placed by its order
    return { date: (y || year) + '-' + pad(mo + 1) + '-' + pad(d), hymn: hymn ? +hymn[1] : 0 };
  }

  /* TITLE - Book 1:2-3: split at the last dash that is followed by a Bible reference. */
  function splitTitle(t) {
    t = tidy(t).replace(/\s*[–—-]$/, '');
    var re = /\s+[–—-]+\s*|\s*[–—]\s*|-\s+/g, m, best = null;
    while ((m = re.exec(t))) { var r = spaceDash(t.slice(m.index + m[0].length)); if (m.index > 1 && /\d/.test(r) && DG.parseRefs(r)) { best = [t.slice(0, m.index), r]; break; } }
    if (!best) { m = /^(.{3,}?)[\s(]+((?:[1-3]\s*)?[^\d\s(]+\s+\d+\s*:\s*[\d\s,;:–-]+)\)?\.?$/.exec(t); if (m && DG.parseRefs(spaceDash(m[2]))) best = [m[1], spaceDash(m[2])]; }
    return best ? [tidy(best[0]).replace(/[\s:–—-]+$/, ''), best[1]] : [t, ''];
  }
  function para(lines) {                                  // wrapped lines back to running text; an empty line is a new paragraph
    var out = [], cur = '';
    lines.forEach(function (l) {
      var t = l.t.trim(); if (!t) { if (cur && l.hard) { out.push(cur); cur = ''; } return; }
      if (!cur) cur = t; else if (l.hard) { out.push(cur); cur = t; }
      else cur += (/\d[-–]$/.test(cur) && /^\d/.test(t)) || (/[a-z]-$/.test(cur) && /^[a-z]/.test(t)) ? t : ' ' + t;
    });
    if (cur) out.push(cur);
    return out.map(tidy).filter(Boolean).join('\n\n');
  }
  var LAB = {
    en: { emphasis: /^(?:[Ee]mphas[ie]s|EMPHAS[IE]S)(?:\s*[:;.\-–]\s*|\s+(?=[A-Z"“])|$)/, prayer: /^prayers?\s*[:;.\-–]\s*/i, bare: /^prayers?\s*(?:[:;.\-–]\s*|(?=[A-Z"“])|$)/i, plan: /^bibles? (?:in|for) (?:one|1) year\s*[:;.\-–]?\s*/i },
    yo: { emphasis: /^(?:[AaIi]t[eẹ]num[oọ]|[AI]TENUMO)(?:\s*[:;.\-–]\s*|\s+(?=[A-Z"“])|$)/, prayer: /^adura\s*[:;.\-–]\s*/i, bare: /^adura\s*(?:[:;.\-–]\s*|(?=[A-Z"“])|$)/i, plan: /^bibeli (?:ninu|ni|fun|kika|laarin)? ?(?:odun kan|odun)\s*[:;.\-–]?\s*/i }
  };
  /* Match a label whatever its tone marks, and return what follows it, marks kept. */
  function after(line, re) {
    var t = line.trim(), nfd = t.normalize('NFD'), flat = '', at = [];
    for (var i = 0; i < nfd.length; i++) if (!/[\u0300-\u036f]/.test(nfd[i])) { at.push(i); flat += nfd[i]; }
    var m = re.exec(flat); if (!m) return null;
    return m[0].length >= flat.length ? '' : nfd.slice(at[m[0].length]).normalize('NFC');
  }

  function readDay(date, lines, lang, warn) {
    var o = { title: '', scripture: '', key_verse: '', key_verse_ref: '', body: '', emphasis: '', prayer: '', bible_in_one_year: '' };
    var part = 'top', sec = { top: [], emphasis: [], prayer: [] };
    lines.forEach(function (l) {
      var a;
      ['emphasis', 'prayer'].some(function (k) { if (!sec[k].length && (a = after(l.t, k === 'prayer' && part === 'emphasis' ? LAB[lang].bare : LAB[lang][k])) !== null) { part = k; sec[k].push({ t: a }); return true; } return false; }) || sec[part].push(l);
    });
    o.emphasis = para(sec.emphasis); o.prayer = para(sec.prayer);
    var top = sec.top.filter(function (l) { return l.t.trim(); }), i = 0, head = [];
    while (i < top.length && head.length < 4 && !/^\s*[“”"‘'«]/.test(top[i].t)) { head.push(top[i].t.trim()); i++; if (splitTitle(head.join(' '))[1] && !(top[i] && /^\s*[\d:–-]+[\d\s:,;–-]*\.?\s*$/.test(top[i].t))) break; }
    if (head.length >= 4 && !splitTitle(head.join(' '))[1]) { i = 1; head = [top[0].t]; }
    var ts = splitTitle(head.join(' ')); o.title = ts[0]; o.scripture = ts[1];
    /* the key verse: from the opening quote to "V. 12" */
    var kv = [], rest = top.slice(i), VRE = /(?:[”"’».!?…:;)]|[–—-]\s)[\s–—.-]*[(\[]?((?:v|vs|verse|verses|ese|esẹ|ẹsẹ)\.?\s*\d*[a-c]?(?:\s*[-–,&]\s*\d+[a-c]?)*)[)\]]?[\s.,–—-]*(?:[(\[]?\s*(?:N?\s?KJV|NIV|NLT|E\s?SV|AMP\w*|GNB|MSG|TLB|NASB|BM)\s*[)\]]?)?[\s.]*$/iu;
    if (rest.length && /^\s*[“”"‘'«]/.test(rest[0].t)) {
      for (var j = 0; j < rest.length && j < 9; j++) {
        kv.push(rest[j].t.trim()); var all = kv.join(' '), bare = all.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if ((VRE.test(bare) && (/\d[^\d]*$/.test(bare.slice(-12)) || !/^\s*\d/.test((rest[j + 1] || { t: '' }).t))) || (/[”"’»]\s*[–—-]*\s*(?:[1-3]?\s*\p{L}[\p{L}\p{M}]+\s*\d+:\d+[\d–-]*)?\.?$/u.test(all) && !/^\s*[–—-]?\s*[(]?\s*(?:v|e)/i.test((rest[j + 1] || { t: '' }).t.normalize('NFD')) && !/[–—-]\s*$/.test(all))) break;
      }
      if (j < 9 && j < rest.length) {
        rest = rest.slice(j + 1); var s = tidy(kv.join(' ')), vm = /[\s–—-]+[(\[]?(?:V|v|Ẹ|E|ẹ|e)[\p{L}\p{M}]*\.?\s*\d*[^\p{L}]{0,14}(?:[(\[]?\s*[A-Z ]{2,5}\s*[)\]]?[\s.]*)?$/u.exec(s), q = vm ? vm.index - 1 : Math.max(s.lastIndexOf('”'), s.lastIndexOf('"'), s.lastIndexOf('»')); if (q < 1) q = s.length - 1;
        o.key_verse = tidy(s.slice(0, q + 1)).replace(/^”/, '“'); o.key_verse_ref = tidy(s.slice(q + 1)).replace(/^[\s.,–—-]+/, '').replace(/\.$/, '');
      } else warn(date, 'The key verse has no clear end, so it was left in the message.');
    } else warn(date, 'No key verse found after the title.');
    o.body = para(rest);
    if (!o.scripture) warn(date, 'No Bible passage found next to the title: “' + o.title.slice(0, 70) + '”.');
    if (!o.body) warn(date, 'No message text found.');
    if (!o.emphasis) warn(date, 'No Emphasis found.');
    if (!o.prayer) warn(date, 'No Prayer found.');
    return o;
  }

  var LL = {
    en: [['topic', /^topic\s*[:;.]?\s*/i], ['devotional_reading', /^devotional (?:reading|scripture)s?\s*[:;.]?\s*/i], ['background', /^background scriptures?\s*[:;.]?\s*/i], ['scripture', /^(?:s\w{0,2}ripture (?:lesson|reading)s?|lesson scripture)\s*[:;.]?\s*/i], ['memory_verse', /^memory verse\s*[:;.]?\s*/i], ['aims', /^lesson aims?\s*[:;.]?\s*/i]],
    yo: [['topic', /^ori[- ]*oro\s*[:;.]?\s*/i], ['devotional_reading', /^ibi kika fun isin\s*[:;.]?\s*/i], ['background', /^ibi kika fun ip\w+\s*[:;.]?\s*/i], ['scripture', /^ibi kika fun eko\s*[:;.]?\s*/i], ['memory_verse', /^ese? akosori\s*[:;.]?\s*/i], ['aims', /^ete eko\s*[:;.]?\s*/i]]
  };
  var LH = {
    en: [['introduction', /^introduction$/], ['outline', /^lesson outlin\w*$/], ['conclusion', /^conclusion$/], ['prayer', /^prayers?$/]],
    yo: [['introduction', /^oro isaaju$/], ['outline', /^alaye lori eko$/], ['conclusion', /^oro ipari$/], ['prayer', /^adura$/]]
  };
  function readLessonHead(lines, lang, o) {
    var cur = null, sec = {};
    lines.forEach(function (l) {
      var a = null, k = null;
      LL[lang].some(function (x) { if (!sec[x[0]] && (a = after(l.t, x[1])) !== null) { k = x[0]; return true; } return false; });
      if (k) { cur = k; sec[k] = [{ t: a }]; } else if (cur) sec[cur].push(l);
    });
    LL[lang].forEach(function (x) { if (x[0] !== 'aims' && sec[x[0]]) o[x[0]] = para(sec[x[0]]).replace(/\n\n/g, ' '); });
    ['devotional_reading', 'background', 'scripture'].forEach(function (k) { if (o[k]) o[k] = spaceDash(o[k]); });
    if (sec.aims) {
      var items = [], list = sec.aims.filter(function (l) { return l.t.trim(); }), numbered = list.some(function (l) { return /^\s*(?:\d+[.)]|[•➢▪-])\s*/.test(l.t); });
      list.forEach(function (l, i) { var m = /^\s*(?:\d+[.)]|[•➢▪-])\s*(.*)$/.exec(l.t); if (m) items.push(m[1]); else if (!numbered && i) items.push(l.t); else if (items.length) items[items.length - 1] += ' ' + l.t; });
      o.aims = items.map(tidy).filter(Boolean);
    }
  }
  function readLessonBody(lines, lang, o) {
    var cur = 'head', sec = { head: [] };
    lines.forEach(function (l) {
      var f = squash(l.t), k = null, a;
      LH[lang].some(function (x) { if (!sec[x[0]] && x[1].test(f)) { k = x[0]; return true; } return false; });
      if (k) { cur = k; sec[k] = []; return; }
      if (sec.conclusion && !sec.prayer && (a = after(l.t, LAB[lang].prayer)) !== null) { cur = 'prayer'; sec.prayer = [{ t: a }]; return; }
      sec[cur].push(l);
    });
    ['introduction', 'conclusion', 'prayer'].forEach(function (k) { if (sec[k]) o[k] = para(sec[k]); });
    if (!o.topic) o.topic = para(sec.head).replace(/\n\n/g, ' ');
    var pts = [];
    (sec.outline || []).forEach(function (l) {
      var m = /^\s*(I{1,3}|IV|VI{0,3}|IX|X|V)\s*(?:[.:)]\s*|\s+)(\S.*)$/.exec(l.t.replace(/^\s*I[iI]{1,2}\b/, function (z) { return z.toUpperCase(); }));
      if (m && ROMAN.indexOf(m[1]) === pts.length) { pts.push({ h: [m[2]], b: [] }); return; }
      var p = pts[pts.length - 1]; if (!p) return;
      if (!p.b.length && l.t.trim() && !splitTitle(p.h.join(' '))[1] && p.h.length < 3 && splitTitle(p.h.join(' ') + ' ' + l.t)[1]) p.h.push(l.t.trim()); else p.b.push(l);
    });
    o.outline = pts.map(function (p, i) { var t = splitTitle(p.h.join(' ')); return { n: ROMAN[i], title: t[0], scripture: t[1], body: subs(para(p.b)) }; });
  }
  /* "Solution to a Problem (v.12) - text": each such heading starts a new part. */
  function subs(text) {
    var out = [];
    text.split(/\n\n+/).filter(Boolean).forEach(function (p) {
      var re = /(^|[.!?”"’)]\s+)((?=\p{Lu})[^.!?()]{3,90}\((?:v|vs|vv|ẹsẹ|ẹsẹ̀|esẹ)\.?\s*\d+[^)]{0,14}\))\s*[-–—.:]?\s*/gu, m, last = 0, h = '';
      while ((m = re.exec(p))) { var at = m.index + m[1].length, t = p.slice(last, at).trim(); if (t || h) out.push({ h: h, t: t }); h = m[2]; last = re.lastIndex; }
      out.push({ h: h, t: p.slice(last).trim() });
    });
    return out;
  }

  /* text → {days: {date: fields}, lessons: {date: fields+hymn}, warnings: [{date, note}]}. hard: every line is a whole paragraph (Word). */
  function readBook(text, year, lang, hard) {
    var W = [], days = {}, lessons = {}, warn = function (d, n) { W.push({ date: d, note: n }); };
    var lines = String(text).replace(/\r\n?/g, '\n').replace(/\f/g, '\n').normalize('NFC').split('\n').filter(function (l) { return !/^\s*(?:\[\s*\d{1,3}\s*\]|\d{1,3})\s*$/.test(l); });   // page numbers
    var blocks = [], cur = null, plan = null, planLine = -9;
    lines.forEach(function (t, i) {
      var a = after(t, LAB[lang].plan), d, l;
      if (a !== null) { plan = a; planLine = i; cur = { kind: 'gap', lines: [] }; blocks.push(cur); blocks[blocks.length - 1].plan = plan; return; }
      if (planLine >= 0 && cur && cur.kind === 'gap' && t.trim() && !dateLine(t, year) && !lessonLine(t, year)) cur.plan += ' ' + t.trim();
      if ((l = lessonLine(t, year))) { cur = { kind: 'lesson', date: l.date, hymn: l.hymn, lines: [] }; blocks.push(cur); return; }
      if ((d = dateLine(t, year))) { cur = { kind: 'day', date: d, lines: [] }; blocks.push(cur); return; }
      if (cur) cur.lines.push({ t: t, hard: hard });
    });
    var first = blocks.filter(function (b) { return b.kind !== 'lesson'; })[0], before = !!first && first.kind === 'gap', lastDate = null, pending = null;
    var dayBlocks = blocks.filter(function (b) { return b.kind === 'day'; });
    blocks.forEach(function (b) {
      if (b.kind === 'gap') { var p = spaceDash(b.plan); if (before) pending = p; else if (lastDate && days[lastDate]) days[lastDate].bible_in_one_year = p; return; }
      if (b.kind === 'day') {
        if (lastDate) {                                    // the book runs in order: a date out of step with the days on both sides is a misprint
          var want = DG.add(lastDate, 1), nx = dayBlocks[dayBlocks.indexOf(b) + 1];
          if (b.date === 'next') { warn(want, 'The date is printed without a day number; placed on ' + DG.longDate(want, 'en') + ' by its order.'); b.date = want; }
          if (b.date !== want && (b.date <= lastDate || (nx && nx.date === DG.add(want, 1)))) { warn(want, 'The date is printed as ' + DG.longDate(b.date, 'en') + '; placed on ' + DG.longDate(want, 'en') + ' by its order.'); b.date = want; }
        }
        if (b.date === 'next') b.date = year + '-01-01';
        if (days[b.date]) warn(b.date, 'This date appears twice; the second was used.');
        days[b.date] = readDay(b.date, b.lines, lang, warn); if (pending) { days[b.date].bible_in_one_year = pending; pending = null; }
        lastDate = b.date;
      } else {
        var isHead = b.lines.some(function (l) { return after(l.t, LL[lang][5][1]) !== null || after(l.t, LL[lang][4][1]) !== null; });
        /* its place in the book: the lesson comes after its Sunday, the outline page (topic, aims) at the start of its week */
        var place = lastDate || (year + '-01-01'); if (isHead && lastDate) place = DG.add(lastDate, 1); place = DG.sundayOf(place);
        if (!b.date) b.date = place;
        else if (DG.dow(b.date) !== 0 || (b.date !== place && lessons[place] && !(isHead ? lessons[place].aims.length : lessons[place].outline.length))) { warn(place, 'This lesson is dated ' + DG.longDate(b.date, 'en') + '; placed on ' + DG.longDate(place, 'en') + ' by its order.'); b.date = place; }
        if (!b.hymn) b.lines.slice(0, 4).some(function (l) { var h = /\bHOG\s*[:.\-–]*\s*(\d{1,3})/i.exec(l.t); if (h) { b.hymn = +h[1]; l.t = l.t.replace(/[\s–—-]*\(?\bHOG.*$/i, ''); } return !!h; });
        var o = lessons[b.date] = lessons[b.date] || { hymn: 0, topic: '', devotional_reading: '', background: '', scripture: '', memory_verse: '', aims: [], introduction: '', outline: [], conclusion: '', prayer: '' };
        if (b.hymn) o.hymn = b.hymn;
        if (isHead) readLessonHead(b.lines, lang, o); else readLessonBody(b.lines, lang, o);
      }
    });
    var got = Object.keys(days).sort();
    for (var g = 1; g < got.length; g++) for (var x = DG.add(got[g - 1], 1); x < got[g]; x = DG.add(x, 1)) warn(x, 'This day was not found. If it is in the text, its date line could not be read, and its words are at the end of the day before.');
    Object.keys(days).forEach(function (d) { ['scripture', 'bible_in_one_year'].forEach(function (k) { if (days[d][k] && !DG.parseRefs(days[d][k])) warn(d, 'Bible reference not understood: “' + days[d][k] + '”.'); else if (!days[d][k] && k !== 'scripture') warn(d, 'No Bible in One Year reading found.'); }); });
    Object.keys(lessons).forEach(function (d) {
      var o = lessons[d], miss = [['topic', 'topic'], ['scripture', 'lesson scripture'], ['memory_verse', 'memory verse'], ['introduction', 'introduction'], ['conclusion', 'conclusion']].filter(function (k) { return !o[k[0]]; }).map(function (k) { return k[1]; });
      if (!o.aims.length) miss.push('aims'); if (!o.outline.length) miss.push('outline'); if (!o.hymn) miss.push('hymn number');
      if (miss.length) warn(d, 'Sunday School lesson: no ' + miss.join(', no ') + '.');
    });
    W.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { days: days, lessons: lessons, warnings: W };
  }

  /* A .docx is a zip with word/document.xml inside. Returns its text, one paragraph a line. Browser or Node 18+. */
  function docxText(buf) {
    var u = new Uint8Array(buf), v = new DataView(u.buffer, u.byteOffset, u.byteLength), e = u.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) return Promise.reject(new Error('This is not a Word (.docx) file. In Word, use Save As and choose Word Document (.docx).'));
    var n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true), dec = new TextDecoder();
    for (var i = 0; i < n; i++) {
      var nl = v.getUint16(p + 28, true), name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      if (name === 'word/document.xml') {
        var at = v.getUint32(p + 42, true), start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = u.slice(start, start + v.getUint32(p + 20, true));
        var out = v.getUint16(p + 10, true) === 0 ? Promise.resolve(data) : new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
        return out.then(function (x) {
          return dec.decode(x).replace(/<w:instrText[^>]*>[\s\S]*?<\/w:instrText>|<w:del [\s\S]*?<\/w:del>/g, '').replace(/<w:tab\/>/g, ' ').replace(/<w:br[^>]*>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, c) { return String.fromCodePoint(+c); }).replace(/&amp;/g, '&');
        });
      }
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return Promise.reject(new Error('This Word file has no text in it.'));
  }

  DG.importer = { readBook: readBook, docxText: docxText, dateLine: dateLine, lessonLine: lessonLine, splitTitle: splitTitle };
  if (typeof module !== 'undefined' && module.exports) module.exports = DG.importer;
})(typeof globalThis !== 'undefined' ? globalThis : this);
