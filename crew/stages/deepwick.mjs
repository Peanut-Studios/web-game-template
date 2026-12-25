// Later saves of Deepwick, played up to there by the game's own bot.
const upTo = (minutes) => async (page) => page.evaluate(async (max) => {
  const { Bot, playRun } = await import('./js/bot.js'); const g = __pw.game; const bot = new Bot({ seed: 3, skill: 0.7 }); let t = 0; let n = 0;
  while (t < max * 60 && !g.meta.won) { const run = g.startRun(3000 + n++); const emit = run.emit.bind(run); run.emit = (k, o) => { if (k === 'bossdown') g.bossDown(o.floor, o.boss); emit(k, o); }; playRun(run, bot); t += run.time + 14; g.endRun(); bot.shop(g); }
  __pw.act.home(); const { SaveStore } = await import('./js/save.js'); await new SaveStore({ key: 'deepwick.save.v1', db: 'deepwick' }).write(g.toJSON()); return n;
}, minutes);
export default [{ name: 'middle', about: 'about 25 minutes in', make: upTo(25) }, { name: 'late', about: 'about 60 minutes in', make: upTo(60) }];
