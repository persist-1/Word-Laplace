module.exports = function initialState() {
  const state = structuredClone(require("./initial-state.json"));
  state.records.forEach((record, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (i % 7));
    date.setHours(i % 2 ? 14 : 9, 20, 0, 0);
    record.started = date.getTime();
    record.ended = record.started + 186000;
  });
  return state;
};
