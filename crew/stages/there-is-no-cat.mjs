// Later saves of There Is No Cat: rooms done, with the tools a player has bought by then.
const at = (rooms, homes, up, cats, treats) => async (page) => page.evaluate(async ([n, h, u, c, t]) => {
  const { ROOMS } = await import('./js/roomdata.js'); const { SaveStore } = await import('./js/save.js'); const { SAVE_KEY } = await import('./js/data.js'); const g = __pw.state.game;
  ROOMS.slice(0, n).forEach((r) => { g.rooms[r.id] = { hid: true, stars: [true, true, false], best: null, tries: 1 }; }); g.homes = h; Object.assign(g.up, u); g.cats.push(...c); g.treats = t; g.earned = t * 6; await new SaveStore({ key: SAVE_KEY, db: 'there-is-no-cat' }).write(g.toJSON());
}, [rooms, homes, up, cats, treats]);
export default [
  { name: 'middle', about: 'the third home, 13 rooms done', make: at(13, 3, { pots: 2, medium: 1, fine: 1, dunk: 1, stairs: 3, lungs: 2, friend: 1 }, ['soot'], 900) },
  { name: 'late', about: 'the last home, 26 rooms done', make: at(26, 5, { pots: 4, medium: 1, fine: 1, hair: 1, dunk: 1, stairs: 6, lungs: 4, friend: 2, trace: 2, mirror: 1, potato: 2, ruler: 1 }, ['soot', 'biscuit'], 9000) },
];
