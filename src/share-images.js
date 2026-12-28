/* Daily Grace: the picture WhatsApp, Facebook, X and others show when a link is shared (1200×630 JPEG, in English).
   One for every day, with its topic, and one for every Sunday School lesson. src/build.js runs this file and hands it the list.
   Uses headless Chrome over the DevTools protocol with Node's built-in WebSocket (Node 22+). No npm packages.
   Pictures are kept in .cache/share/ by a hash of what is drawn, so only changed topics are redrawn.
   Without Chrome it does nothing, and pages use the general picture, src/assets/img/share.jpg.
     node src/share-images.js --general   redraws that general picture */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const { spawn } = require('child_process');
const DG = require('./core/render.js');
const ROOT = path.resolve(__dirname, '..'), IMG = path.join(ROOT, 'src/assets/img'), FONTS = path.join(ROOT, 'src/assets/fonts');
const CANDIDATES = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].filter(Boolean);
const findChrome = () => CANDIDATES.find((p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
const data = (f, type) => 'data:' + type + ';base64,' + fs.readFileSync(f).toString('base64');

/* The page the pictures are taken of. It is opened once; only #card changes from picture to picture.
   Everything important stays in the middle, because WhatsApp sometimes crops the picture to a square. */
function page() {
  const fonts = fs.readFileSync(path.join(FONTS, 'fonts.css'), 'utf8').replace(/url\(([^)]+\.woff2)\)/g, (m, f) => 'url(' + data(path.join(FONTS, f.replace(/['"]/g, '')), 'font/woff2') + ')');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fonts}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1200px;height:630px;overflow:hidden}
#card{position:relative;width:1200px;height:630px;overflow:hidden;color:#fff;font-family:Inter,sans-serif;text-align:center;background:linear-gradient(180deg,#0b1a38 0%,#0c2c66 42%,#3b4a86 72%,#a4506a 94%)}
.dawn{position:absolute;left:0;bottom:-58px;width:1200px;height:420px;overflow:visible}
.in{position:absolute;inset:30px 70px auto}
.top{display:flex;align-items:center;justify-content:center;gap:18px;text-align:left}
.top b{display:block;font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:40px;line-height:1;letter-spacing:.08em;text-transform:uppercase}
.top small{display:block;margin-top:5px;font-size:21px;font-weight:500;color:rgba(255,255,255,.85)}
.top img{width:78px;height:78px;border-radius:50%;border:3px solid #fff;background:#fff;object-fit:cover}
.when{margin-top:16px;font-weight:600;font-size:30px;color:#ffd9a0}
.mid{height:238px;padding-top:8px;display:flex;flex-direction:column;align-items:center;justify-content:center}
h1{font-family:'Barlow Condensed',sans-serif;font-weight:700;line-height:1;text-wrap:balance;text-shadow:0 2px 24px rgba(11,26,56,.65)}
.ref{margin-top:16px;font-weight:600;font-size:32px;text-shadow:0 1px 14px rgba(11,26,56,.8)}
</style></head><body><div id="card"></div><script>
function draw(html){var c=document.getElementById('card');c.innerHTML=html;return document.fonts.ready.then(function(){
  var h=c.querySelector('h1'),m=c.querySelector('.mid'),s=108;h.style.fontSize=s+'px';
  while(s>44&&(h.offsetHeight>s*2.1||m.scrollHeight>m.clientHeight||h.scrollWidth>h.clientWidth)){s-=2;h.style.fontSize=s+'px';}
  return Promise.all([].map.call(c.querySelectorAll('img'),function(i){return i.decode()}))}).then(function(){return new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r)})})})}
</script></body></html>`;
}
const card = (j, logo) => DG.dawn(j.sun) + '<div class="in"><div class="top"><img src="' + logo + '" alt=""><div><b>' + DG.esc(j.kicker) + '</b><small>' + DG.esc(j.from) + '</small></div></div><p class="when">' + DG.esc(j.when) + '</p><div class="mid"><h1>' + DG.esc(j.title) + '</h1>' +
  (j.ref ? '<p class="ref">' + DG.esc(j.ref) + '</p>' : '') + '</div></div>';

async function shoot(todo) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-chrome-'));
  const proc = spawn(findChrome(), ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const wsUrl = await new Promise((res, rej) => {
      let buf = ''; const t = setTimeout(() => rej(new Error('Chrome did not start')), 30000);
      proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]); } });
      proc.on('error', rej); proc.on('exit', () => rej(new Error('Chrome closed')));
    });
    const ws = new WebSocket(wsUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('Chrome did not answer')); });
    let id = 0; const waits = {};
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waits[d.id]) { waits[d.id](d); delete waits[d.id]; } };
    const send = (method, params, sessionId) => new Promise((res, rej) => {
      const i = ++id, t = setTimeout(() => rej(new Error(method + ' took too long')), 30000);
      waits[i] = (d) => { clearTimeout(t); if (d.error) rej(new Error(method + ': ' + d.error.message)); else if (d.result.exceptionDetails) rej(new Error(d.result.exceptionDetails.text)); else res(d.result); };
      ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId }));
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId), logo = data(path.join(IMG, 'logo-240.jpg'), 'image/jpeg');
    await S('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    const { frameTree } = await S('Page.getFrameTree');
    await S('Page.setDocumentContent', { frameId: frameTree.frame.id, html: page() });
    for (const j of todo) {
      await S('Runtime.evaluate', { expression: 'draw(' + JSON.stringify(card(j, logo)) + ')', awaitPromise: true });
      const shot = await S('Page.captureScreenshot', { format: 'jpeg', quality: 84, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
      fs.writeFileSync(j.to, Buffer.from(shot.data, 'base64'));
    }
    ws.close();
  } finally {
    proc.kill(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome may still be closing */ }
  }
}

async function main() {
  if (process.argv.includes('--general')) {
    await shoot([{ sun: 183, kicker: 'Daily Grace', from: 'Grace Bible Mission', when: 'The daily devotional, in English and Yorùbá', title: 'Read today’s devotion', ref: 'A reading and a prayer for every day', to: path.join(IMG, 'share.jpg') }]);
    return console.log('Drew src/assets/img/share.jpg');
  }
  if (!findChrome()) return console.log('Share pictures: Chrome not found, so links use the general picture.');
  if (typeof WebSocket === 'undefined') return console.log('Share pictures: they need Node 22 or later, so links use the general picture.');
  const { outDir, jobs } = JSON.parse(fs.readFileSync(0, 'utf8')), cache = path.join(ROOT, '.cache/share');
  fs.mkdirSync(cache, { recursive: true }); fs.mkdirSync(outDir, { recursive: true });
  const look = crypto.createHash('md5').update(fs.readFileSync(__filename)).update(DG.dawn(1)).digest('hex');
  jobs.forEach((j) => { j.to = path.join(cache, j.name + '-' + crypto.createHash('md5').update(look + JSON.stringify(j)).digest('hex').slice(0, 16) + '.jpg'); });
  const todo = jobs.filter((j) => !fs.existsSync(j.to));
  if (todo.length) try { await shoot(todo); } catch (e) { console.log('Share pictures: ' + e.message + '. Links without one use the general picture.'); }
  let n = 0; jobs.forEach((j) => { if (fs.existsSync(j.to)) { fs.copyFileSync(j.to, path.join(outDir, j.name + '.jpg')); n++; } });
  const keep = new Set(jobs.map((j) => path.basename(j.to))); fs.readdirSync(cache).forEach((f) => { if (!keep.has(f)) fs.unlinkSync(path.join(cache, f)); });
  console.log(`Share pictures: ${n} of ${jobs.length} ready (${todo.length} to draw this time)`);
}
main().then(() => process.exit(0), (e) => { console.log('Share pictures: ' + e.message); process.exit(process.argv.includes('--general') ? 1 : 0); });
