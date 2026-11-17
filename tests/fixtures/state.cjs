module.exports = function initialState() {
  const state = structuredClone(require("./initial-state.json"));
  const additions = require("../../src/books.json").filter((book) =>
    ["JapaneseHiragana_Basic", "JapaneseKatakana_Basic"].includes(book.id),
  );
  state.books.push(...additions);
  state.addedBuiltinBooks = additions.map((book) => book.id);
  state.records.forEach((record, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (i % 7));
    date.setHours(i % 2 ? 14 : 9, 20, 0, 0);
    record.started = date.getTime();
    record.ended = record.started + 186000;
  });
  return state;
};
