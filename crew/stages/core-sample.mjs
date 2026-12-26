// Later saves of Core Sample, played up to there by the game's own bot.
const upTo = (planet, extra) => async (page) => page.evaluate(async ([goal, more]) => {
  const { Game } = await import('./js/logic.js'); const { Bot } = await import('./js/bot.js'); const { SaveStore } = await import('./js/save.js'); const g = new Game({ seed: 5 }); const bot = new Bot({ seed: 5 }); const STEP = 1 / 60; let after = 0;
  const shop = () => { for (const a of bot.shop(g)) { if (a.type === 'buy') g.buy(a.id); else if (a.type === 'perk') g.buyPerk(a.id); else if (a.type === 'launch') g.launch(); else if (a.type === 'dive') g.startDive(); } };
  for (let i = 0; i < 200 && !g.meta.won; i++) {
    shop(); if (g.phase !== 'dive') shop(); if (g.phase !== 'dive') break;
    for (let n = 0; g.phase === 'dive' && n < 54000; n++) { if (n % 3 === 0) { const a = bot.decide(g, STEP * 3); if (a?.type === 'input') g.setInput(a.dir); else if (a?.type === 'bomb') g.bomb(); else if (a?.type === 'surface') g.surface(); } if (g.phase === 'dive') g.step(STEP); }
    if (g.meta.planet >= goal && ++after >= more) break;
  }
  await __pw.saves.write(g.toJSON()); return `planet ${g.meta.planet}`;
}, [planet, extra]);
export default [{ name: 'middle', about: 'the second planet', make: upTo(1, 5) }, { name: 'late', about: 'the last planet', make: upTo(3, 6) }];
