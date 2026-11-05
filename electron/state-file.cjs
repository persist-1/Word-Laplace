const fs = require("node:fs");
function parse(file) {
  const state = JSON.parse(fs.readFileSync(file, "utf8"));
  if (
    !state ||
    state.version !== 1 ||
    !Array.isArray(state.books) ||
    !Array.isArray(state.records)
  )
    throw new Error("Invalid state");
  return state;
}
function readState(file) {
  if (!fs.existsSync(file)) return { state: null, recovered: false };
  try {
    return { state: parse(file), recovered: false };
  } catch {
    let state;
    try {
      state = parse(file + ".backup");
    } catch {
      throw new Error(
        "学习数据及备份无法读取。原文件已保留，请从备份恢复后再启动。",
      );
    }
    fs.copyFileSync(file, file + ".corrupt-" + Date.now());
    fs.copyFileSync(file + ".backup", file);
    return { state, recovered: true };
  }
}
function writeState(file, state) {
  if (fs.existsSync(file)) {
    try {
      parse(file);
      fs.copyFileSync(file, file + ".backup.tmp");
      fs.renameSync(file + ".backup.tmp", file + ".backup");
    } catch {
      fs.copyFileSync(file, file + ".corrupt-" + Date.now());
    }
  }
  fs.writeFileSync(file + ".tmp", JSON.stringify(state));
  fs.renameSync(file + ".tmp", file);
}
module.exports = { readState, writeState };
