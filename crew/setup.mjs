// Prepares a playtest: one folder per tester with their brief and their own open games.
// Usage: node crew/setup.mjs <game repo> <run folder> [--testers newcomer,skeptic | all] [--ref commit] [--calls 45] [--skip 5]
//        --skip 5 is for 3D games: fewer pictures a second, because there is no graphics card here
//        node crew/setup.mjs --close <run folder>
// Later saves for the long hauler and others come from <game repo>/tests/stages.mjs, or crew/stages/<repo name>.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { open, send, close } from './play.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)); const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
export const HUNTERS = ['newcomer', 'skeptic', 'detective', 'tired-hands', 'long-hauler', 'breaker'];
export const AUDIENCE = ['idle-fan', 'scroller', 'commenter'];
export const STANDARD = ['newcomer', 'detective', 'breaker', 'long-hauler', 'idle-fan', 'commenter'];
const LATER = { 'long-hauler': ['middle', 'late'], breaker: ['late'], skeptic: ['middle'], 'tired-hands': ['middle'], detective: ['middle'] };
const subs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name));

const shut = opt('close');
if (shut) { for (const t of subs(shut)) for (const s of subs(t)) if (fs.existsSync(path.join(s, '.door'))) { await close(s); fs.rmSync(path.join(s, '.door')); } console.log('all games closed'); process.exit(0); }

const who = (opt('testers') || STANDARD.join(',')).replace(/^all$/, [...HUNTERS, ...AUDIENCE].join(',')).split(','); const ref = opt('ref'); const calls = opt('calls', '45'); const skip = Number(opt('skip', '1')); const [repo, out] = args.map((a) => path.resolve(a));
if (!repo || !out) { console.log('Usage: node crew/setup.mjs <game repo> <run folder> [--testers a,b | all] [--ref commit] [--calls 45]'); process.exit(1); }
const name = path.basename(repo); const hidden = path.join(out, '.build'); fs.rmSync(hidden, { recursive: true, force: true }); fs.mkdirSync(hidden, { recursive: true });
execFileSync('bash', ['-c', 'git -C "$1" archive "$2" game itch | tar -x -C "$3"', '-', repo, ref || 'HEAD', hidden]);
const game = path.join(hidden, 'game'); const version = execFileSync('git', ['-C', repo, 'log', '-1', '--format=%h %s', ref || 'HEAD'], { encoding: 'utf8' }).trim();

// The shop page as a player sees it.
let store = `# ${name}\n`; const pj = path.join(hidden, 'itch', 'page.json'); const title = (/<title>([^<]*)/.exec(fs.readFileSync(path.join(game, 'index.html'), 'utf8')) || [])[1] || name;
if (fs.existsSync(pj)) { const p = JSON.parse(fs.readFileSync(pj, 'utf8')); store = `# ${title}\n\n*${p.tagline}*\n\nGenre: ${p.genre}. Tags: ${(p.tags || []).join(', ')}. Free, plays in the browser.\n\n${p.description}\n`; }
const cover = path.join(hidden, 'itch', 'cover.png');

const later = {}; const file = [path.join(repo, 'tests', 'stages.mjs'), path.join(here, 'stages', `${name}.mjs`)].find((f) => fs.existsSync(f));
if (file && who.some((t) => LATER[t])) {
  const { chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright'); const { serve } = await import('../tools/serve.mjs'); const server = await serve(game); const browser = await chromium.launch();
  for (const s of (await import(file)).default) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }); const page = await ctx.newPage(); page.on('pageerror', (e) => console.log(`  ${s.name}: ${e}`)); await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForSelector('body[data-ready]', { timeout: 20000 }).catch(() => {});
    const made = await s.make(page); await page.waitForTimeout(500); const f = path.join(hidden, `${s.name}.json`); fs.writeFileSync(f, JSON.stringify(await ctx.storageState({ indexedDB: true }))); later[s.name] = { file: f, about: s.about }; await ctx.close(); console.log(`later save "${s.name}" (${s.about})${made ? `: ${made}` : ""}`);
  }
  await browser.close(); server.close();
}

const md = (f) => fs.readFileSync(path.join(here, 'testers', f), 'utf8');
const prepare = async (t) => {
  const dir = path.join(out, t); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); const scores = AUDIENCE.includes(t); const games = [['fresh', null], ...(LATER[t] || []).filter((s) => later[s]).map((s) => [s, later[s]])];
  await Promise.all(games.map(([s, l]) => open(path.join(dir, s), { game, skip, save: l ? l.file : null })));
  fs.writeFileSync(path.join(dir, 'store.md'), store); if (fs.existsSync(cover)) fs.copyFileSync(cover, path.join(dir, 'cover.png'));
  const list = games.map(([s, l]) => (l ? `\`${s}/\` (a saved game, ${l.about}, played by somebody else)` : '`fresh/` (a new player)')).join(' and ');
  const text = (md('_everyone.md') + '\n' + md(`${t}.md`) + (scores ? md('_scale.md') : '')).replaceAll('{DIR}', dir).replaceAll('{FIRST}', path.join(dir, 'fresh')).replaceAll('{PLAY}', path.join(here, 'play.mjs')).replaceAll('{SESSIONS}', list).replaceAll('{CALLS}', calls).replaceAll('{TESTER}', t).replaceAll('{SCORES}', scores ? md('_scores.md').trimEnd() : '');
  fs.writeFileSync(path.join(dir, 'BRIEF.md'), text); const r = await send(path.join(dir, 'fresh'), ['shot']); console.log(`${t}: ${games.map(([s]) => s).join(', ')} ready${r.failed ? ' BUT THE FIRST PICTURE FAILED' : ''}`);
};
const line = [...who]; await Promise.all([0, 1, 2, 3].map(async () => { while (line.length) await prepare(line.shift()); }));
fs.writeFileSync(path.join(out, 'run.json'), JSON.stringify({ game: name, title, version, testers: who, started: new Date().toISOString() }, null, 1)); console.log(`${title} (${version}): give each tester their BRIEF.md`);
