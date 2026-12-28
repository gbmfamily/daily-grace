#!/usr/bin/env node
/* Daily Grace: build the static site and the public JSON API.
   node src/build.js            → _site/          (the real site: one page per day and per lesson)
   node src/build.js --preview  → _preview/       (the whole thing as one page with relative files, for showing people)
   NO_SHARE_IMAGES=1 node src/build.js   skips the pictures for shared links (a quicker build)
   Node 18+ (22+ for those pictures). No npm packages. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..'), PREVIEW = process.argv.includes('--preview'), OUT = path.join(ROOT, PREVIEW ? '_preview' : '_site');
const DG = require('./core/render.js'); require('./core/shell.js');
const { esc } = DG;
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const has = (p) => fs.existsSync(path.join(ROOT, p));
const site = read('data/site.json'), books = read('data/books.json');
DG.books = books; DG.site = site;

/* Every edition is a folder: data/2027/. One with "online": false in its book.json is still being prepared and stays off the site. */
const YEARS = fs.readdirSync(path.join(ROOT, 'data')).filter((d) => /^\d{4}$/.test(d) && has(`data/${d}/book.json`) && read(`data/${d}/book.json`).online !== false).map(Number).sort();
if (!YEARS.length) throw new Error('No edition is online: every data/<year>/book.json says "online": false.');
const F = ['title', 'scripture', 'key_verse', 'key_verse_ref', 'body', 'emphasis', 'prayer', 'bible_in_one_year'];
const LF = ['topic', 'devotional_reading', 'background', 'scripture', 'memory_verse', 'introduction', 'conclusion', 'prayer'];
const byDay = {}, byLes = {}, book = {}, notes = [];
/* One language can go up before the other: the day then shows the finished one, and says so. */
function settle(x, ready, fields, year) {
  const ok = ['en', 'yo'].filter((l) => x[l] && ready(x[l]));
  if (!ok.length) return null;
  const y = Object.assign({}, x, { year });
  if (ok.length === 1) { y.en = y.yo = x[ok[0]]; y.only = ok[0]; }
  ['en', 'yo'].forEach((l) => { y[l] = Object.assign({}, y[l]); fields.forEach((k) => { y[l][k] = y[l][k] || ''; }); });
  return y;
}
YEARS.forEach((year) => {                                  // later editions win where two books share a day (1 and 2 January)
  const D = `data/${year}/`; book[year] = read(D + 'book.json');
  let skipped = 0;
  read(D + 'days.json').days.forEach((x) => { const y = settle(x, (t) => t.title && t.body, F, year); if (y) { byDay[y.date] = y; if (!y.passages || !y.passages.length) { y.passages = DG.parseRefs(y.en.scripture) || undefined; } y.plan = y.plan || []; } else skipped++; });
  if (has(D + 'lessons.json')) read(D + 'lessons.json').lessons.forEach((l) => {
    const y = settle(l, (t) => t.topic && t.introduction, LF, year); if (!y) return;
    ['en', 'yo'].forEach((k) => { y[k].aims = y[k].aims || []; y[k].outline = y[k].outline || []; }); y.passages = y.passages || {}; byLes[y.date] = y;
  });
  if (skipped) notes.push(`${year}: ${skipped} days have no text yet and were left out`);
});
const days = Object.keys(byDay).sort().map((d) => byDay[d]), lessons = Object.keys(byLes).sort().map((d) => byLes[d]);
if (!days.length) throw new Error('No day has any text.');
DG.YEARS = YEARS; DG.DATES = {}; days.forEach((x) => { DG.DATES[x.date] = 1; });
DG.YEAR = DG.pickYear(DG.today()); const Y = DG.YEAR;
const BASE = site.siteUrl.replace(/\/$/, ''), TODAY = new Date().toISOString().slice(0, 10);
const write = (rel, c) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };
const J = (v) => JSON.stringify(v) + '\n';
fs.rmSync(OUT, { recursive: true, force: true });
const A = ['src/assets/css/site.css', 'src/assets/js/site.js', 'src/core/render.js', 'src/core/shell.js', 'src/build.js'].concat(YEARS.flatMap((y) => ['days', 'lessons', 'book'].map((f) => `data/${y}/${f}.json`).filter(has)));
const V = crypto.createHash('md5').update(A.map((f) => fs.readFileSync(path.join(ROOT, f))).join('')).digest('hex').slice(0, 8);

/* Hymns the lessons call for, and only those. The words come from the Hymns of Grace site at every build, so corrections made
   there arrive here too. data/hymns.json is a reserve copy for when that site cannot be reached. */
const numbers = [...new Set(lessons.map((l) => +l.hymn).filter(Boolean))].sort((a, b) => a - b), HYMNS = {};
if (numbers.length) {
  const good = (o) => o && Array.isArray(o.hymns) && o.hymns.length > 600 && o.hymns.every((h) => h.number && Array.isArray(h.stanzas));
  let all = null;
  if (!process.env.NO_HYMNS_SITE) try {
    all = JSON.parse(require('child_process').execFileSync(process.execPath, ['-e', 'fetch(process.argv[1],{signal:AbortSignal.timeout(25000)}).then(r=>{if(!r.ok)throw new Error(r.status);return r.text()}).then(t=>process.stdout.write(t)).catch(()=>{process.exitCode=1})', site.hymnsUrl + '/api/all.json'], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch (e) { all = null; }
  const live = good(all); if (!live) all = read('data/hymns.json');
  all.hymns.forEach((h) => { if (numbers.includes(h.number)) HYMNS[h.number] = { number: h.number, title: h.title, author: h.author || undefined, stanzas: h.stanzas, url: site.hymnsUrl + '/hymns/' + h.number + '/' }; });
  lessons.forEach((l) => { if (HYMNS[l.hymn] && !l.hymn_title) l.hymn_title = HYMNS[l.hymn].title; else if (l.hymn && !HYMNS[l.hymn]) notes.push(`${l.date}: hymn ${l.hymn} is not in Hymns of Grace`); });
  console.log(`Hymns: ${Object.keys(HYMNS).length} for the lessons, from ${live ? 'the Hymns of Grace site' : 'the reserve copy'}`);
}

const dayIx = (x) => ({ date: x.date, year: x.year, en: x.en.title, yo: x.yo.title, ref_en: x.en.scripture, ref_yo: x.yo.scripture, plan_en: x.en.bible_in_one_year, plan_yo: x.yo.bible_in_one_year, passages: x.passages, plan: x.plan });
const lesIx = (l) => ({ date: l.date, year: l.year, en: l.en.topic, yo: l.yo.topic, ref_en: l.en.scripture, ref_yo: l.yo.scripture, passages: l.passages.scripture, hymn: l.hymn });
const index = { name: site.name, name_yo: site.nameYo, years: YEARS, updated: TODAY, site: { siteUrl: BASE, hymnsUrl: site.hymnsUrl, churchUrl: site.churchUrl, email: site.email }, days: days.map(dayIx), lessons: lessons.map(lesIx), books, book };
const API = PREVIEW ? 'data/' : 'api/';
write(API + 'index.json', J(index));
const months = [...new Set(days.map((x) => x.date.slice(0, 7)))];
months.forEach((m) => write(API + 'months/' + m + '.json', J({ month: m, days: days.filter((x) => x.date.startsWith(m)) })));
lessons.forEach((l) => write(API + 'lessons/' + l.date + '.json', J(l)));
Object.values(HYMNS).forEach((h) => write(API + 'hymns/' + h.number + '.json', J(h)));
fs.cpSync(path.join(ROOT, 'data/bible'), path.join(OUT, API, 'bible'), { recursive: true });
fs.cpSync(path.join(ROOT, 'src/assets'), path.join(OUT, 'assets'), { recursive: true });
['render.js', 'shell.js'].forEach((f) => fs.copyFileSync(path.join(ROOT, 'src/core', f), path.join(OUT, 'assets/js', f)));

const PRE = `<script>try{var h=document.documentElement,g=function(k,d){var v=localStorage.getItem('dg.'+k);return v==null?d:JSON.parse(v)};h.dataset.lang=g('lang','en');h.style.setProperty('--scale',g('size',1));var t=g('theme','auto');if(t==='auto')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';h.dataset.theme=t}catch(e){document.documentElement.dataset.lang='en'}</script>`;

if (PREVIEW) {
  DG.linkMode = 'hash';
  write('index.html', `<!DOCTYPE html>
<html lang="en" data-lang="en"><head><meta charset="utf-8"><title>Daily Grace devotional</title>
<meta name="claude:search" content="A daily devotional website for a church, in English and Yoruba. Open today's reading, move by day or month, read the Bible passage in place, follow a one-year Bible plan, open Sunday School lessons and search the whole year. Sunrise header in navy, royal blue, red and green. Like Our Daily Bread or Open Heavens.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="assets/fonts/fonts.css"><link rel="stylesheet" href="assets/css/site.css">
${PRE.replace("if(t==='auto')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';h.dataset.theme=t", "if(t!=='auto')h.dataset.theme=t")}</head>
<body data-page="home">${DG.shell(site, 'home', '<div class="wrap loading">Opening today’s reading…</div>', 'assets/img/')}
<script>window.DG_CONFIG={onePage:true,keepTheme:true,api:'data/',bible:'data/bible/'}</script>
<script src="assets/js/packs.js"></script><script src="assets/js/render.js"></script><script>DG.linkMode='hash';DG.YEAR=${Y};DG.YEARS=${J(YEARS).trim()}</script><script src="assets/js/site.js"></script></body></html>
`);
  // A preview is published file by file, so its small data files travel in a few packs (see the fetch override above).
  const packs = { lessons: ['lessons/'], months: ['months/'], hymns: ['hymns/'] }, codes = Object.keys(books.en), where = {};
  for (let i = 0; i < codes.length; i += 8) ['kjv', 'oycb'].forEach((v) => { packs[v + i / 8] = codes.slice(i, i + 8).map((c) => 'bible/' + v + '/' + c + '.json'); });
  Object.keys(packs).forEach((n) => {
    const files = packs[n][0].endsWith('/') ? fs.readdirSync(path.join(OUT, 'data', packs[n][0])).map((f) => packs[n][0] + f) : packs[n], o = {};
    files.forEach((f) => { o['data/' + f] = JSON.parse(fs.readFileSync(path.join(OUT, 'data', f), 'utf8')); where['data/' + f] = n; });
    write('data/pack-' + n + '.json', J(o));
  });
  ['bible', 'lessons', 'months', 'hymns'].forEach((d) => fs.rmSync(path.join(OUT, 'data', d), { recursive: true }));
  fs.writeFileSync(path.join(OUT, 'assets/js/packs.js'), '(function(){var W=' + J(where) + ',P={},F=window.fetch;window.fetch=function(u,o){var n=W[u];if(!n)return F.call(window,u,o);P[n]=P[n]||F.call(window,"data/pack-"+n+".json").then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).catch(function(e){delete P[n];throw e});return P[n].then(function(d){return{ok:true,json:function(){return Promise.resolve(d[u])}}})}})();');
  console.log('Preview built → _preview'); process.exit(0);
}

/* The picture shown when a link is shared: the day's topic, or the lesson's, in English (src/share-images.js). */
const PICS = {}, shareDir = path.join(OUT, 'assets/share');
days.forEach((x) => { PICS['day' + x.date] = { name: x.date, sun: DG.dayOfYear(x.date), kicker: 'Daily Grace', from: site.church, when: DG.longDate(x.date, 'en'), title: DG.titleCase(x.en.title), ref: x.en.scripture }; });
lessons.forEach((l) => { PICS['lesson' + l.date] = { name: 'lesson-' + l.date, sun: DG.dayOfYear(l.date), kicker: 'Sunday School', from: 'Daily Grace, ' + site.church, when: DG.longDate(l.date, 'en'), title: DG.titleCase(l.en.topic), ref: l.en.scripture }; });
if (!process.env.NO_SHARE_IMAGES) require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'share-images.js')], { input: JSON.stringify({ outDir: shareDir, jobs: Object.values(PICS) }), stdio: ['pipe', 'inherit', 'inherit'], timeout: 900000 });
function picture(key) {
  const j = PICS[key], f = j && path.join(shareDir, j.name + '.jpg');
  if (!f || !fs.existsSync(f)) return { url: BASE + '/assets/img/share.jpg', alt: 'Daily Grace, the daily devotional of ' + site.church };
  return { url: BASE + '/assets/share/' + j.name + '.jpg?v=' + crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 6), alt: j.kicker + ', ' + j.when + ': ' + j.title };   // a new address when the topic changes, so WhatsApp fetches it again
}

function page(p) {
  const url = BASE + p.path, title = p.title ? p.title + ' · Daily Grace' : 'Daily Grace · Grace Bible Mission daily devotional', desc = p.description || site.description, pic = picture(p.pic);
  write(p.file || p.path.slice(1) + 'index.html', `<!DOCTYPE html>
<html lang="en" data-lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">${p.noindex ? '<meta name="robots" content="noindex">' : ''}
<meta name="theme-color" content="#0d1b2a"><meta property="og:type" content="${p.article ? 'article' : 'website'}"><meta property="og:site_name" content="Daily Grace"><meta property="og:title" content="${esc(p.title || 'Daily Grace')}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(pic.url)}"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(pic.alt)}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/img/favicon-32.png" sizes="32x32"><link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="/assets/fonts/fonts.css"><link rel="stylesheet" href="/assets/css/site.css?v=${V}">${PRE}
${p.ld ? `<script type="application/ld+json">${JSON.stringify(p.ld).replace(/</g, '\\u003c')}</script>` : ''}</head>
<body data-page="${p.page || ''}" data-year="${Y}">${DG.shell(site, p.tab, p.main)}
<script src="/assets/js/render.js?v=${V}" defer></script><script src="/assets/js/site.js?v=${V}" defer></script></body></html>
`);
}
const ix = (d) => index.days.find((x) => x.date === d);
const cut = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…';
page({ path: '/', page: 'home', tab: 'home', main: '<div class="wrap loading">Opening today’s reading…<noscript> <a href="/calendar/">Pick a day from the calendar</a>.</noscript></div>', ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Daily Grace', url: BASE + '/', inLanguage: ['en', 'yo'], publisher: { '@type': 'Organization', name: site.church, url: site.churchUrl } } });
page({ path: '/offline/', page: 'offline', noindex: true, main: '<div class="wrap loading">Opening the saved copy…</div>' });
days.forEach((x) => page({
  path: DG.path.day(x.date), pic: 'day' + x.date, tab: 'home', article: true, title: DG.titleCase(x.en.title) + ', ' + DG.longDate(x.date, 'en'), description: cut(x.en.scripture + '. ' + x.en.key_verse + ' ' + DG.plain(x.en.body), 190),
  main: DG.views.day(x, { prev: ix(DG.add(x.date, -1)), next: ix(DG.add(x.date, 1)), lesson: index.lessons.find((l) => l.date === DG.sundayOf(x.date)) }),
  ld: { '@context': 'https://schema.org', '@type': 'Article', headline: DG.titleCase(x.en.title), alternativeHeadline: DG.titleCase(x.yo.title), datePublished: x.date, inLanguage: ['en', 'yo'], url: BASE + DG.path.day(x.date), author: { '@type': 'Organization', name: site.church }, publisher: { '@type': 'Organization', name: site.church, url: site.churchUrl } }
}));
lessons.forEach((l, i) => page({ path: DG.path.lesson(l.date), pic: 'lesson' + l.date, tab: 'lessons', article: true, title: DG.titleCase(l.en.topic) + ', Sunday School ' + DG.longDate(l.date, 'en', true).replace('Sunday ', ''), description: cut('Sunday School lesson from ' + l.en.scripture + '. ' + l.en.introduction, 190), main: DG.views.lesson(l, { prev: index.lessons[i - 1], next: index.lessons[i + 1] }) }));
page({ path: '/calendar/', tab: 'calendar', title: 'Calendar', main: '<div class="calendar-page">' + DG.views.calendar(index, 1).replace(/(data-month-panel="\d+") hidden/g, '$1') + '</div>' });
page({ path: '/sunday-school/', tab: 'lessons', title: 'Sunday School lessons', main: DG.views.lessons(index) });
page({ path: '/bible-in-one-year/', tab: 'plan', title: 'Bible in One Year', main: DG.views.plan(index) });
page({ path: '/search/', tab: 'search', title: 'Search', main: DG.views.search() });
page({ path: '/about/', title: book[Y].en.theme || 'Theme of the year', main: DG.views.about(book[Y]) });
page({ path: '/app/', title: 'Keep it on your phone', main: DG.views.app() });
page({ path: '/404.html', file: '404.html', title: 'Not found', noindex: true, main: '<div class="wrap miss"><h1>That page is not here</h1><p><a href="/">Open today’s reading</a> or <a href="/calendar/">pick a day</a>.</p></div>' });

/* the console */
if (!PREVIEW && has('admin/index.html')) { fs.cpSync(path.join(ROOT, 'admin'), path.join(OUT, 'admin'), { recursive: true }); ['render.js', 'import.js'].forEach((f) => fs.copyFileSync(path.join(ROOT, 'src/core', f), path.join(OUT, 'admin', f))); const h = path.join(OUT, 'admin/index.html'); fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replace(/\.\.\/src\/core\//g, '').replace(/\.\.\/src\/assets\//g, '../assets/')); }

/* API extras */
const lesUrl = (l) => ({ date: l.date, en: l.en.topic, yo: l.yo.topic, url: BASE + DG.path.lesson(l.date) });
days.forEach((x) => { const l = byLes[DG.sundayOf(x.date)]; write('api/days/' + x.date + '.json', J(Object.assign({ url: BASE + DG.path.day(x.date) }, x, l ? { sunday_school: lesUrl(l) } : {}))); });
/* which lessons call for each hymn: the hymns site links back with this */
const byHymn = {}; lessons.forEach((l) => { if (HYMNS[l.hymn]) (byHymn[l.hymn] = byHymn[l.hymn] || []).push(lesUrl(l)); });
write('api/hymn-lessons.json', J({ updated: TODAY, hymns: byHymn }));
const ls = (d) => fs.readdirSync(path.join(OUT, d)).map((f) => '/' + d + '/' + f);
write('api/files.json', J({ core: ['/api/index.json', '/offline/', '/', '/search/', '/calendar/', '/sunday-school/', '/bible-in-one-year/', '/about/', '/app/'], years: Object.fromEntries(YEARS.map((y) => [y, [...new Set(days.filter((x) => x.year === y).map((x) => '/api/months/' + x.date.slice(0, 7) + '.json'))].concat([...new Set(lessons.filter((l) => l.year === y).flatMap((l) => ['/api/lessons/' + l.date + '.json'].concat(HYMNS[l.hymn] ? ['/api/hymns/' + l.hymn + '.json'] : [])))])])), bible: ls('api/bible/kjv').concat(ls('api/bible/oycb')) }));
const shell = ['/', '/offline/', '/api/index.json', '/assets/css/site.css?v=' + V, '/assets/js/render.js?v=' + V, '/assets/js/site.js?v=' + V, '/assets/img/logo-240.jpg', '/site.webmanifest'].concat(ls('assets/fonts'));
write('sw.js', fs.readFileSync(path.join(ROOT, 'src/sw.js'), 'utf8').replace('__VERSION__', V).replace('__SHELL__', JSON.stringify(shell)));
write('site.webmanifest', JSON.stringify({ id: '/', name: 'Daily Grace', short_name: 'Daily Grace', lang: 'en', start_url: '/?source=app', scope: '/', display: 'standalone', background_color: '#0d1b2a', theme_color: '#0d1b2a', description: site.description, icons: [['icon-192.png', '192x192', 'any'], ['icon-512.png', '512x512', 'any'], ['icon-maskable-512.png', '512x512', 'maskable']].map((i) => ({ src: '/assets/img/' + i[0], sizes: i[1], type: 'image/png', purpose: i[2] })) }, null, 2));
const urls = ['/', '/calendar/', '/sunday-school/', '/bible-in-one-year/', '/about/', '/app/'].concat(days.map((x) => DG.path.day(x.date)), lessons.map((l) => DG.path.lesson(l.date)));
write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map((u) => '<url><loc>' + BASE + u + '</loc></url>').join('\n') + '\n</urlset>\n');
write('robots.txt', 'User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ' + BASE + '/sitemap.xml\n'); write('CNAME', BASE.replace(/^https?:\/\//, '') + '\n'); write('.nojekyll', '');
notes.forEach((n) => console.log('Note: ' + n));
console.log(`Built ${days.length} days, ${lessons.length} lessons → _site (assets v${V})`);
