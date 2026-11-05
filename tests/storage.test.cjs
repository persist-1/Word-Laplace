const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { readState, writeState } = require("../electron/state-file.cjs");
const base = path.resolve(__dirname, "../.runtime/storage-tests");
fs.mkdirSync(base, { recursive: true });
const state = {
  version: 1,
  books: [],
  records: [],
  progress: { one: { learned: true } },
};
test("原子写入保留上一份有效数据", () => {
  const file = path.join(
    fs.mkdtempSync(path.join(base, "write-")),
    "state.json",
  );
  writeState(file, state);
  writeState(file, { ...state, records: [{ id: "1" }] });
  assert.deepEqual(readState(file + ".backup").state, state);
  assert.equal(readState(file).state.records.length, 1);
});
test("主文件损坏时恢复备份并保留损坏原文", () => {
  const directory = fs.mkdtempSync(path.join(base, "recover-")),
    file = path.join(directory, "state.json");
  writeState(file, state);
  writeState(file, state);
  fs.writeFileSync(file, "broken-json");
  const result = readState(file);
  assert.equal(result.recovered, true);
  assert.deepEqual(result.state, state);
  assert.ok(
    fs
      .readdirSync(directory)
      .some((name) => name.startsWith("state.json.corrupt-")),
  );
});
test("没有有效备份时拒绝静默重置学习数据", () => {
  const file = path.join(
    fs.mkdtempSync(path.join(base, "reject-")),
    "state.json",
  );
  fs.writeFileSync(file, "broken-json");
  assert.throws(() => readState(file), /原文件已保留/);
  assert.equal(fs.readFileSync(file, "utf8"), "broken-json");
});
