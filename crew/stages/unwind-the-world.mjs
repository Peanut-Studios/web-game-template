// Later saves of Unwind the World, played up to there by the game's own bot.
const upTo = (minutes) => async (page) => page.evaluate(async (max) => {
  const { Game } = await import('./js/logic.js'); const { Bot, apply } = await import('./js/bot.js'); const { SAVE_KEY } = await import('./js/data.js'); const g = new Game(7); const bot = new Bot({ seed: 7 });
  while (g.time < max * 60 && !g.done) { g.step(0.25); for (const a of bot.decide(g, 0.25)) apply(g, a); g.drain(); }
  localStorage.setItem(SAVE_KEY, JSON.stringify(g.toSave(Date.now()))); return g.layer;
}, minutes);
export default [{ name: 'middle', about: 'about 15 minutes in', make: upTo(15) }, { name: 'late', about: 'about 35 minutes in, in the first world', make: upTo(35) }];
