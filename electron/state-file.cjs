const fs = require("node:fs");
class InvalidState extends Error {}
function validate(state) {
  if (
    !state ||
    state.version !== 1 ||
    !Array.isArray(state.books) ||
    !Array.isArray(state.records)
  )
    throw new InvalidState("Invalid state");
  return state;
}
function parse(file) {
  return validate(JSON.parse(fs.readFileSync(file, "utf8")));
}
function readState(file) {
  if (!fs.existsSync(file)) return { state: null, recovered: false };
  try {
    return { state: parse(file), recovered: false };
  } catch (error) {
    if (!(error instanceof SyntaxError) && !(error instanceof InvalidState))
      throw error;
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
  validate(state);
  if (fs.existsSync(file)) {
    let valid = true;
    try {
      parse(file);
    } catch (error) {
      if (!(error instanceof SyntaxError) && !(error instanceof InvalidState))
        throw error;
      valid = false;
      fs.copyFileSync(file, file + ".corrupt-" + Date.now());
    }
    if (valid) {
      fs.copyFileSync(file, file + ".backup.tmp");
      fs.renameSync(file + ".backup.tmp", file + ".backup");
    }
  }
  fs.writeFileSync(file + ".tmp", JSON.stringify(state));
  fs.renameSync(file + ".tmp", file);
}
module.exports = { readState, writeState };
