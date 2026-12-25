// Lets a tester play a game with their own eyes and hands: a real browser that stays open between commands.
//
//   node play.mjs "click 640 360" "wait 2"      do some things in the session of the current folder, then look
//   node play.mjs help                          every command
//
// The game's clock stands still between calls, so a tester can think as long as they like: time only passes while
// something is done or waited for. Each call ends with one picture, the text that changed, and any script error.
// crew/setup.mjs prepares the sessions. A tester never gets the game's source.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HELP = `Coordinates are pixels of the picture, from its top left corner.
Mouse     click X Y [times] | rclick X Y | dbl X Y | move X Y | down X Y | up | wheel DY
          drag X1 Y1 X2 Y2 [X3 Y3 ...] [slow]   press, move along the points, let go
          hold X Y SECONDS                      press and keep still
Finger    tap X Y                               only in a touch session
Keys      key NAME [times] | keys NAME+NAME SECONDS (held together) | press NAME | release NAME | type TEXT
          names: KeyW ArrowUp Space Enter Escape Digit1 ShiftLeft ...  (press and down stay held until release and up)
Time      wait SECONDS        let the game run
          film SECONDS N      let it run and take N pictures on the way, on one sheet (to see movement)
Look      shot                an extra picture right now
          zoom X Y W H        a sharp close-up of one part
          text                every word on the page with its place
          audit               covered, tiny or cut-off controls and text on this screen
Trouble   monkey SECONDS      wild random clicks, drags and keys
          reload | away SECONDS (tab hidden) | resize W H | back
Notes     note WORDS          keep a thought for your report, stamped with the time and the picture
          stats               how long you have played and how much you have clicked`;

const here = path.dirname(fileURLToPath(import.meta.url));

// ------------------------------------------------------------------ the session: one browser, one page
async function session(dir) {
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, '.session.json'), 'utf8')); const { serve } = await import('../tools/serve.mjs');
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serve(cfg.game); const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
  const [W, H] = cfg.size; let size = [W, H]; const opts = { viewport: { width: W, height: H }, hasTouch: !!cfg.touch, isMobile: !!cfg.touch, permissions: ['clipboard-read', 'clipboard-write'] };
  if (cfg.save) { const s = JSON.parse(fs.readFileSync(cfg.save, 'utf8')); for (const o of s.origins) o.origin = base; opts.storageState = s; }
  const ctx = await browser.newContext(opts); const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  fs.mkdirSync(path.join(dir, 'pictures'), { recursive: true });
  const st = { played: 0, clicks: 0, drags: 0, keys: 0, n: 0, started: Date.now() }; let errors = []; let dialogs = []; let last = []; let at = [0, 0]; let pic = '';
  page.on('pageerror', (e) => errors.push(`script error: ${String(e.stack || e).split('\n').slice(0, 2).join(' ').replaceAll(base, '')}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console error: ${m.text().replaceAll(base, '')}`); });
  page.on('dialog', (d) => { dialogs.push(`the browser asked: ${d.message()}`); d.accept().catch(() => {}); });
  await page.addInitScript(() => { window.__crew = { hidden: false }; for (const [k, v] of [['hidden', () => window.__crew.hidden], ['visibilityState', () => (window.__crew.hidden ? 'hidden' : 'visible')]]) Object.defineProperty(document, k, { get: v, configurable: true }); });
  // The clock runs freely while the page loads, then stands still. A page that waits for the clock while loading is pushed on.
  await page.clock.install();
  // A 3D game draws very slowly without a graphics card. With cfg.skip = 5 it is asked for a picture 12 times a second instead of 60; its rules still see all the time that passed.
  if (cfg.skip > 1) await page.addInitScript((n) => {
    const raf = window.requestAnimationFrame.bind(window); const cancel = window.cancelAnimationFrame.bind(window); const real = new Map(); let id = 0;
    window.requestAnimationFrame = (cb) => { const me = ++id; let left = n; const go = (t) => { if (--left > 0) real.set(me, raf(go)); else { real.delete(me); cb(t); } }; real.set(me, raf(go)); return me; };
    window.cancelAnimationFrame = (me) => { if (real.has(me)) { cancel(real.get(me)); real.delete(me); } };
  }, cfg.skip);
  const settle = async () => { await page.waitForLoadState('load').catch(() => {}); await new Promise((r) => { setTimeout(r, 1200); }); for (const ahead of [300, 1500, 6000, 20000]) { try { await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + ahead)); return; } catch (e) { if (!/to the past/.test(String(e)) || ahead === 20000) throw e; } } }; // a heavy page can be late
  await page.goto(`${base}/${cfg.query || ''}`); await settle(); await page.waitForSelector('body[data-ready]', { timeout: 15000 }).catch(() => {});

  // Small frames for the replay (crew/replay.py): one a second of game time and one per press. No model ever looks at them.
  const cdp = await ctx.newCDPSession(page); const film = path.join(dir, 'film'); fs.mkdirSync(film, { recursive: true }); let frames = 0; let filmed = -9; let pressed = false;
  const frame = async (always) => {
    if (cfg.film === false || (!always && st.played - filmed < 1)) return; filmed = st.played;
    try { const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: size[0], height: size[1], scale: 640 / size[0] } }); frames++; const f = `${String(frames).padStart(5, '0')}.jpg`; fs.writeFileSync(path.join(film, f), Buffer.from(r.data, 'base64')); fs.appendFileSync(path.join(dir, 'film.jsonl'), `${JSON.stringify({ f, t: +st.played.toFixed(2), x: at[0] / size[0], y: at[1] / size[1], down: pressed })}\n`); } catch { /* the page is loading */ }
  };
  const secs = (v, most = 600) => { const n = Number(v); if (!(n >= 0) || n > most) throw new Error(`seconds must be 0 to ${most}`); return n; };
  const num = (v, what) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`${what} must be a number, got ${v}`); return n; };
  // Moves the game's clock. A heavy game may need more real time than a tester should wait, so it stops after 75 s and says so.
  const run = async (s) => {
    const t0 = Date.now(); let left = Math.round(s * 1000);
    while (left > 0) { const step = Math.min(left, 500); await page.clock.runFor(step); left -= step; st.played += step / 1000; await frame(false); if (Date.now() - t0 > 75000) return `only ${(s - left / 1000).toFixed(1)} of ${s} seconds went by: this game is slow to run here, wait again for the rest`; }
    return '';
  };
  const snap = async () => { st.n++; pic = path.join(dir, 'pictures', `${String(st.n).padStart(4, '0')}.jpg`); await page.screenshot({ path: pic, type: 'jpeg', quality: 82, timeout: 20000 }); return pic; };
  const words = () => page.evaluate(() => {
    const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; const r = document.createRange();
    while ((n = w.nextNode())) {
      const t = n.textContent.replace(/\s+/g, ' ').trim(); const p = n.parentElement; if (!t || !p || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(p.tagName)) continue; if (!p.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      r.selectNodeContents(n); const b = r.getBoundingClientRect(); if (b.width < 1 || b.bottom < 0 || b.right < 0 || b.top > innerHeight || b.left > innerWidth) continue; out.push([t, Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]);
    }
    return out;
  });
  const audit = () => page.evaluate(() => {
    const out = []; const seen = new Set(); const name = (e) => (e.innerText || e.getAttribute('aria-label') || e.title || e.id || e.className || e.tagName).toString().replace(/\s+/g, ' ').trim().slice(0, 40); const add = (s) => { if (!seen.has(s)) { seen.add(s); out.push(s); } };
    const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0;
    const under = {}; const press = [...document.querySelectorAll('button, a[href], input, select, textarea, [role=button], [data-act], [tabindex]')].filter((e) => shown(e) && !e.disabled);
    for (const e of press) {
      const b = e.getBoundingClientRect(); const x = b.left + b.width / 2; const y = b.top + b.height / 2; const n = `"${name(e)}" at ${Math.round(x)},${Math.round(y)}`; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { add(`off the screen: ${n}`); continue; }
      const hit = document.elementFromPoint(x, y); if (hit && !e.contains(hit) && !hit.contains(e)) { (under[name(hit)] ||= []).push(n); continue; }
      if (Math.min(b.width, b.height) < 24) add(`small target (${Math.round(b.width)}x${Math.round(b.height)}): ${n}`); if (innerWidth === 1280 && innerHeight === 720 && ((x > 1147 && y < 94) || (x > 1240 && y > 680))) add(`itch.io's own buttons lie on top of this corner: ${n}`);
    }
    for (const [k, l] of Object.entries(under)) add(l.length > 3 ? `"${k}" lies over ${l.length} controls (normal for a window)` : `covered by "${k}": ${l.join('; ')}`);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      const e = n.parentElement; const t = n.textContent.trim(); if (!t || !e || !shown(e) || ['SCRIPT', 'STYLE'].includes(e.tagName)) continue; const k = e.offsetWidth ? e.getBoundingClientRect().width / e.offsetWidth : 1; const px = parseFloat(getComputedStyle(e).fontSize) * k;
      if (px < 11) add(`tiny text (${px.toFixed(1)} px): "${t.slice(0, 40)}"`); const s = getComputedStyle(e); if (s.overflowX !== 'visible' && s.overflowX !== 'auto' && s.overflowX !== 'scroll' && e.scrollWidth > e.clientWidth + 2) add(`text is cut off: "${t.slice(0, 40)}"`);
    }
    return out.slice(0, 40);
  });
  const strange = (list) => list.filter(([t]) => /\bNaN\b|\bundefined\b|\[object |\bInfinity\b|\$\{|\bnull\b/.test(t)).map(([t]) => `strange text on the page: "${t.slice(0, 80)}"`);
  const press = async (x, y, o = {}) => { at = [x, y]; await page.mouse.move(x, y); await page.mouse.down(o); await run(0.05); pressed = true; await frame(true); pressed = false; await page.mouse.up(o); st.clicks++; await run(0.12); };
  const sheet = async (shots) => { // several pictures on one sheet
    const p = await ctx.newPage(); const cols = shots.length > 4 ? 3 : 2; await p.setViewportSize({ width: cols * 640, height: Math.ceil(shots.length / cols) * Math.round((640 * size[1]) / size[0]) });
    await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},640px)">${shots.map((s) => `<img style="width:640px;display:block" src="data:image/jpeg;base64,${s.toString('base64')}">`).join('')}`); await p.waitForFunction(() => [...document.images].every((i) => i.complete)).catch(() => {});
    st.n++; const f = path.join(dir, 'pictures', `${String(st.n).padStart(4, '0')}-film.jpg`); await p.screenshot({ path: f, type: 'jpeg', quality: 80 }); await p.close(); return f;
  };

  const act = {
    async click([x, y, n = 1]) { for (let i = 0; i < Math.min(200, num(n)); i++) await press(num(x, 'X'), num(y, 'Y')); },
    async rclick([x, y]) { await press(num(x, 'X'), num(y, 'Y'), { button: 'right' }); },
    async dbl([x, y]) { at = [num(x), num(y)]; await page.mouse.dblclick(...at); st.clicks += 2; await run(0.15); },
    async move([x, y]) { at = [num(x, 'X'), num(y, 'Y')]; await page.mouse.move(...at, { steps: 6 }); await run(0.1); },
    async down([x, y]) { if (x !== undefined) { at = [num(x), num(y)]; await page.mouse.move(...at); } await page.mouse.down(); st.clicks++; await run(0.05); },
    async up() { await page.mouse.up(); await run(0.1); },
    async wheel([d]) { await page.mouse.wheel(0, num(d)); await run(0.2); },
    async drag(a) {
      const slow = a[a.length - 1] === 'slow'; if (slow) a.pop(); if (a.length < 4 || a.length % 2) throw new Error('drag needs pairs of X Y'); const p = []; for (let i = 0; i < a.length; i += 2) p.push([num(a[i]), num(a[i + 1])]);
      at = p[0]; await page.mouse.move(...p[0]); await page.mouse.down(); pressed = true; await run(0.05); await frame(true); for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1]; const [x1, y1] = p[i]; const n = Math.max(3, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (slow ? 12 : 30))); for (let k = 1; k <= n; k++) { await page.mouse.move(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n); await run(0.016); } at = p[i]; await frame(true); }
      pressed = false; await page.mouse.up(); st.drags++; await run(0.12);
    },
    async hold([x, y, s]) { at = [num(x), num(y)]; await page.mouse.move(...at); await page.mouse.down(); st.clicks++; const m = await run(secs(s)); await page.mouse.up(); await run(0.1); return m; },
    async tap([x, y]) { await page.touchscreen.tap(num(x), num(y)); st.clicks++; await run(0.15); },
    async key([k, n = 1]) { for (let i = 0; i < Math.min(100, num(n)); i++) { await page.keyboard.down(k); await run(0.05); await page.keyboard.up(k); st.keys++; await run(0.08); } },
    async keys([k, s]) { const l = k.split('+'); for (const c of l) await page.keyboard.down(c); st.keys += l.length; const m = await run(secs(s)); for (const c of l) await page.keyboard.up(c); await run(0.03); return m; },
    async press([k]) { await page.keyboard.down(k); st.keys++; await run(0.03); }, async release([k]) { await page.keyboard.up(k); await run(0.03); },
    async type(a) { await page.keyboard.type(a.join(' ')); st.keys += a.join(' ').length; await run(0.1); },
    async wait([s]) { return run(secs(s)); },
    async film([s, n]) { const k = Math.max(2, Math.min(9, Math.round(num(n)))); const shots = []; let m = ''; for (let i = 0; i < k; i++) { m = await run(secs(s) / k) || m; shots.push(await page.screenshot({ type: 'jpeg', quality: 75 })); } return `film (left to right, top to bottom, every ${(s / k).toFixed(2)} s): ${await sheet(shots)}${m ? `\n${m}` : ''}`; },
    async shot() { return `picture: ${await snap()}`; },
    async zoom([x, y, w, h]) { const c = await ctx.newCDPSession(page); const r = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 88, clip: { x: num(x), y: num(y), width: num(w), height: num(h), scale: Math.min(4, 1100 / num(w)) } }); st.n++; const f = path.join(dir, 'pictures', `${String(st.n).padStart(4, '0')}-zoom.jpg`); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); await c.detach(); return `close-up: ${f}`; },
    async text() { const l = await words(); return l.length ? l.map(([t, x, y]) => `${x},${y}  ${t}`).join('\n') : 'no text outside the drawing'; },
    async audit() { const l = await audit(); return l.length ? l.join('\n') : 'nothing to report on this screen'; },
    async monkey([s]) {
      const t0 = Date.now(); const end = secs(s, 300); let t = 0; let k = 0; const rnd = (n) => Math.floor(Math.random() * n); const KEYS = ['Space', 'Enter', 'Escape', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Digit1', 'Digit2', 'Digit3', 'KeyE', 'KeyR', 'KeyP', 'KeyM'];
      while (t < end && Date.now() - t0 < 75000) { const r = Math.random(); k++; if (r < 0.55) { await page.mouse.click(rnd(size[0]), rnd(size[1])); } else if (r < 0.75) { await page.mouse.move(rnd(size[0]), rnd(size[1])); await page.mouse.down(); await page.mouse.move(rnd(size[0]), rnd(size[1]), { steps: 5 }); await page.mouse.up(); } else if (r < 0.95) await page.keyboard.press(KEYS[rnd(KEYS.length)]); else { await page.mouse.click(rnd(size[0]), rnd(size[1]), { button: 'right' }); } const d = [0, 0.016, 0.1, 0.4][rnd(4)]; if (d) await run(d); t += d; const s2 = strange(await words()); for (const x of s2) if (!errors.includes(x)) errors.push(x); }
      return `${k} wild moves in ${t.toFixed(0)} seconds`;
    },
    async reload() { await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))).catch(() => {}); await page.clock.resume(); await page.reload(); await settle(); },
    async away([s]) { const set = (h) => page.evaluate((v) => { window.__crew.hidden = v; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event(v ? 'blur' : 'focus')); }, h); await set(true); const m = await run(secs(s)); await set(false); await run(0.2); return m; },
    async resize([w, h]) { size = [num(w), num(h)]; await page.setViewportSize({ width: size[0], height: size[1] }); await run(0.3); },
    async back() { await act.resize([W, H]); },
    async note(a) { fs.appendFileSync(path.join(dir, 'notes.md'), `- [${clockText()}, ${st.played.toFixed(1)} s, picture ${path.basename(pic)}] ${a.join(' ')}\n`); return 'noted'; },
    async stats() { return `played ${clockText()} of game time: ${st.clicks} clicks, ${st.drags} drags, ${st.keys} key presses`; },
    async save([f]) { await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))).catch(() => {}); fs.writeFileSync(f, JSON.stringify(await ctx.storageState({ indexedDB: true }))); return `saved to ${f}`; }, // for setup.mjs
  };
  const clockText = () => `${Math.floor(st.played / 60)}:${String(Math.floor(st.played % 60)).padStart(2, '0')}`;

  async function perform(lines) {
    const out = []; let failed = false; errors = []; dialogs = [];
    for (const line of lines) {
      const [name, ...args] = line.trim().split(/\s+/); if (!act[name]) { out.push(`${line}: no such command (see help)`); failed = true; break; }
      fs.appendFileSync(path.join(dir, 'moves.log'), `${clockText()} ${line}\n`);
      try { const r = await act[name](args); if (r) out.push(r); } catch (e) { out.push(`${line}: did not work: ${String(e.message || e).split('\n')[0]}`); failed = true; break; }
    }
    let list = []; try { list = await words(); } catch { /* the page is busy */ }
    const now = list.map(([t]) => t); const gone = new Set(last); const fresh = now.filter((t) => !gone.has(t)); last = now;
    if (fresh.length) out.push(`new words: ${fresh.join(' | ').slice(0, 1500)}`);
    out.push(...dialogs, ...strange(list), ...new Set(errors)); try { out.push(`picture: ${await snap()}`); } catch (e) { out.push(`no picture: ${String(e.message).split('\n')[0]}`); }
    out.push(`game time ${clockText()}`); fs.writeFileSync(path.join(dir, 'stats.json'), JSON.stringify(st)); for (const e of errors) fs.appendFileSync(path.join(dir, 'errors.log'), `${clockText()} ${e}\n`);
    return { out: out.join('\n'), failed };
  }

  let queue = Promise.resolve();
  const door = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => {
      if (req.url === '/close') { res.end('{"out":"closed"}'); browser.close().finally(() => process.exit(0)); return; }
      queue = queue.then(async () => { let r; try { r = await perform(JSON.parse(body)); } catch (e) { r = { out: `the session broke: ${e.message}`, failed: true }; } res.end(JSON.stringify(r)); });
    });
  });
  door.requestTimeout = 0; door.listen(0, '127.0.0.1', () => fs.writeFileSync(path.join(dir, '.door'), String(door.address().port)));
  // A forgotten session closes itself after two hours without a command.
  let heard = Date.now(); door.on('request', () => { heard = Date.now(); }); setInterval(() => { if (Date.now() - heard > 7200000) process.exit(0); }, 60000);
}

// ------------------------------------------------------------------ the command line
function ask(dir, url, body) {
  const port = Number(fs.readFileSync(path.join(dir, '.door'), 'utf8'));
  return new Promise((resolve, reject) => { const r = http.request({ host: '127.0.0.1', port, path: url, method: 'POST' }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve(JSON.parse(t))); }); r.on('error', reject); r.end(body); });
}

/** Opens a session: cfg = { game: folder of the web build, size: [w, h], touch, query, save }. */
export async function open(dir, cfg) {
  fs.mkdirSync(dir, { recursive: true }); fs.rmSync(path.join(dir, '.door'), { force: true }); fs.writeFileSync(path.join(dir, '.session.json'), JSON.stringify({ size: [1280, 720], ...cfg }));
  const log = fs.openSync(path.join(dir, '.session.log'), 'a'); spawn(process.execPath, [path.join(here, 'play.mjs'), '--session', path.resolve(dir)], { detached: true, stdio: ['ignore', log, log], cwd: here }).unref();
  for (let i = 0; i < 300; i++) { if (fs.existsSync(path.join(dir, '.door'))) return; await new Promise((r) => { setTimeout(r, 200); }); }
  throw new Error(`the session did not start: ${fs.readFileSync(path.join(dir, '.session.log'), 'utf8').slice(-600)}`);
}
export const send = (dir, lines) => ask(dir, '/', JSON.stringify(lines));
export const close = (dir) => ask(dir, '/close', '[]').catch(() => {});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  if (a[0] === '--session') await session(a[1]);
  else if (!a.length || a[0] === 'help') console.log(HELP);
  else {
    const dir = process.cwd(); if (!fs.existsSync(path.join(dir, '.door'))) { console.log('No game is open here. Run this in your own tester folder.'); process.exit(1); }
    const r = await send(dir, a).catch((e) => ({ out: `the game does not answer (${e.message})`, failed: true })); console.log(r.out); process.exitCode = r.failed ? 1 : 0;
  }
}
