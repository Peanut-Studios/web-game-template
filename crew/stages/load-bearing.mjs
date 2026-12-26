// Later saves of Load Bearing: the first sites done, with the tools and money a player has by then.
const at = (sites) => async (page) => page.evaluate(async (n) => {
  const { Game } = await import('./js/logic.js'); const { SITES } = await import('./js/sites/index.js'); const { UPGRADES } = await import('./js/data.js'); const g = new Game();
  for (let i = 0; i < n; i++) {
    g.finish({ b: SITES[i], down: i % 3 ? 1 : 0.82, passed: true, pushes: 2, used: { charges: 3 }, stamps: () => ({ flat: i % 3 > 0, safe: i % 2 === 0, thrift: i % 4 === 0 }) }); g.tick(75);
    for (let k = 0; k < 6; k++) { const u = UPGRADES.filter((x) => g.canBuy(x.id) && (x.at[g.level(x.id)] <= i + 1 || g.cost(x.id) < g.money * 0.25)).sort((a, b) => g.cost(a.id) - g.cost(b.id))[0]; if (!u) break; g.buy(u.id); }
  }
  __pw.app.game = g; await __pw.save(); return `${g.doneCount} sites, ${Math.round(g.money)} money, ${JSON.stringify(g.up)}`;
}, sites);
export default [{ name: 'middle', about: '16 of 40 sites done', make: at(16) }, { name: 'late', about: '34 of 40 sites done', make: at(34) }];
