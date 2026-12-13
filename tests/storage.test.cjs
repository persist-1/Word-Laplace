const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { readState, writeState } = require("../electron/state-file.cjs");
const { applyStateChanges } = require("../electron/state-update.cjs");
const base = path.resolve(__dirname, "../.runtime/storage-tests");
fs.mkdirSync(base, { recursive: true });
const state = {
  version: 1,
  books: [],
  records: [],
  progress: { one: { learned: true } },
};
test("两窗基于旧快照交错保存时，分别合并设置、学习进度和复习次数", () => {
  const base = {
    ...state,
    progress: { one: { learned: true, reviewCount: 2 } },
    session: { id: "old", phase: "learn", queue: ["one"], completed: [] },
    learningDefaults: { newCount: 10, reviewCount: 20 },
    windowAppearance: { main: { opacity: 1 }, mini: { opacity: 1 } },
  };
  const learning = {
    ...base,
    progress: {
      one: { learned: true, reviewCount: 3 },
      two: { learned: true },
    },
    session: { id: "old", phase: "quiz", queue: [], completed: ["one"] },
  };
  const settings = {
    ...base,
    learningDefaults: { ...base.learningDefaults, newCount: 17 },
    windowAppearance: { ...base.windowAppearance, main: { opacity: 0.5 } },
  };
  for (const [first, second] of [
    [learning, settings],
    [settings, learning],
  ]) {
    const merged = applyStateChanges(first, second, base);
    assert.deepEqual(merged.progress, learning.progress);
    assert.deepEqual(merged.session, learning.session);
    assert.deepEqual(merged.learningDefaults, settings.learningDefaults);
    assert.deepEqual(merged.windowAppearance, settings.windowAppearance);
    assert.equal(base.progress.one.reviewCount, 2);
  }
  const mastered = {
    ...base,
    progress: { one: { ...base.progress.one, mastered: true } },
  };
  const marked = applyStateChanges(learning, mastered, base);
  assert.equal(marked.progress.one.reviewCount, 3);
  assert.equal(marked.progress.one.mastered, true);
  const cleared = { ...base, progress: {}, records: [{ id: "new" }] };
  const removed = applyStateChanges(learning, cleared, base);
  assert.equal(Object.hasOwn(removed.progress, "one"), false);
  assert.deepEqual(removed.records, cleared.records);
  const newTask = {
    ...base,
    session: { id: "new", phase: "learn", queue: ["two"], completed: [] },
  };
  assert.deepEqual(
    applyStateChanges(learning, newTask, base).session,
    newTask.session,
  );
  assert.deepEqual(applyStateChanges(newTask, learning, base), newTask);
});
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

test("校验和备份写入失败不能覆盖有效主文件或伪造损坏副本", () => {
  const directory = fs.mkdtempSync(path.join(base, "blocked-"));
  const file = path.join(directory, "state.json");
  writeState(file, state);
  assert.throws(
    () => writeState(file, { ...state, records: null }),
    /Invalid state/,
  );
  fs.mkdirSync(file + ".backup.tmp");
  assert.throws(() => writeState(file, { ...state, records: [{ id: "new" }] }));
  assert.deepEqual(readState(file).state, state);
  assert.ok(
    !fs.readdirSync(directory).some((name) => name.includes(".corrupt-")),
  );
});
