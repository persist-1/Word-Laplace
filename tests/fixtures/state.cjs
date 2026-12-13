module.exports = function initialState() {
  const state = structuredClone(require("./initial-state.json"));
  const catalog = require("../../src/books.json");
  const counts = new Map(state.books.map((b) => [b.id, b.learned]));
  state.books = catalog.map((b) => ({
    ...b,
    learned: Math.min(b.total, counts.get(b.id) ?? 0),
  }));
  state.addedBuiltinBooks = catalog.map((b) => b.id);
  state.records.forEach((record, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (i % 7));
    date.setHours(i % 2 ? 14 : 9, 20, 0, 0);
    record.started = date.getTime();
    record.ended = record.started + 186000;
  });
  return state;
};
