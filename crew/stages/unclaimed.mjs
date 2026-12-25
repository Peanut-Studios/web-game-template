// Later saves of Unclaimed, played up to there by the game's own careful bot.
const upTo = (left) => async (page) => page.evaluate(async (goal) => {
  const { Game } = await import('./js/logic.js'); const { Bot } = await import('./js/bot.js'); const g = new Game(11); const bot = new Bot({});
  for (let i = 0; i < 60000 && g.left > goal && !g.ended; i++) { bot.step(g); g.drain(); } __pw.use(g); await __pw.saver.save(g); return g.left;
}, left);
export default [{ name: 'middle', about: 'about 45 minutes in', query: '', make: upTo(3000) }, { name: 'late', about: 'near the end of the night', query: '', make: upTo(700) }];
