import test from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  groupBook,
  groupWords,
  finishRecord,
  type Book,
  type Word,
} from "../src/model.ts";
import { defaults, normalize, type State } from "../src/state/snapshot.ts";
import { createSaveQueue } from "../src/state/saves.ts";
import {
  rateWord,
  submitAnswer,
  endTask,
  markMastered,
  settleActive,
} from "../src/state/tasks.ts";
import {
  deleteBook,
  addWord,
  editWord,
  deleteWord,
} from "../src/state/catalog.ts";
import { calendarMonth, displayRecords } from "../src/records/queries.ts";

const a: Book = { ...defaults.books[0], id: "custom-1", total: 1, learned: 0 };
const b: Book = { ...a, id: "custom-10" };
const sample = (book: Book): Word => ({
  id: book.id + ":0",
  text: "cat",
  meaning: "猫",
  phone: "",
});
const group = { id: "group-g", name: "group", bookIds: [a.id, b.id] };
function grouped(): State {
  const books = [a, b];
  const session = createSession(
    groupBook(group, books),
    books.flatMap((book) => groupWords(book, [sample(book)])),
    {},
    {
      mode: "learn",
      newCount: 1,
      reviewCount: 0,
      checks: [],
      order: "顺序学习",
      group: { members: books, merge: true },
    },
  );
  return {
    ...defaults,
    books,
    groups: [group],
    selected: group.id,
    session,
    extraWords: { [a.id]: [sample(a)], [b.id]: [sample(b)] },
  };
}

test("评价、标熟和自然结束只登记一次，关联进度使用同一次完成时间", () => {
  const s = grouped(),
    original = structuredClone(s);
  const done = rateWord(s, s.session!, 3, 100);
  assert.deepEqual(s, original);
  assert.equal(done.records.length, 1);
  assert.equal(done.records[0].newCount, 1);
  for (const word of [sample(a), sample(b)])
    assert.equal(done.progress[word.id].learnedAt, 100);
  assert.equal(rateWord(done, s.session!, 3), done);
  assert.equal(endTask(done, s.session!.id), done);
  const marked = markMastered(s, sample(b).id, true);
  assert.equal(marked.progress[sample(a).id].mastered, true);
  assert.equal(marked.records.length, 1);
  assert.equal(marked.records[0].words![0].excluded, true);
  assert.equal(marked.records[0].newCount, 0);
});

test("中止保留重复词阶段，提前结束保留原计划，旧任务的操作不影响新任务", () => {
  const s = grouped();
  const next = rateWord(s, s.session!, 2);
  const stopped = settleActive(next, "切换词库");
  assert.equal(stopped.session, null);
  assert.equal(stopped.records[0].status, "已中止");
  assert.equal(stopped.progress[sample(a).id].learningStage, 2);
  assert.equal(stopped.progress[sample(b).id].learningStage, 2);
  const ended = endTask(next, s.session!.id);
  assert.equal(ended.records[0].status, "提前结束");
  assert.equal(ended.records[0].plannedNewCount, 1);
  assert.equal(ended.records[0].newCount, 0);
  assert.equal(endTask(next, "stale"), next);
  assert.equal(rateWord(next, s.session!, 3), next);
});

test("独立测试拒绝过期作答，提前结束补齐未答项，不写学习进度", () => {
  const s = grouped();
  const session = createSession(
    a,
    [sample(a), sample(b)],
    {},
    {
      mode: "test",
      scope: "全部词汇",
      order: "顺序测试",
      direction: "spelling",
    },
  );
  const start = { ...s, session };
  const result = submitAnswer(start, session, "CAT", 0, 12.6)!;
  assert.equal(result.answer.result, "correct");
  assert.equal(result.answer.ms, 13);
  assert.equal(submitAnswer(result.state, session, "CAT", 0, 13), undefined);
  const ended = endTask(result.state, session.id);
  assert.deepEqual(
    ended.records[0].answers.map((x) => x.result),
    ["correct", "unanswered"],
  );
  assert.equal(ended.progress, start.progress);
});

test("删除来源按完整 ID 清理副本和索引，保留其它词库及分组记录", () => {
  const s = grouped();
  const before = {
    ...s,
    progress: {
      "custom-1:0": { learned: true },
      "custom-10:0": { learned: true },
    },
    wordChanges: { "custom-1:0": sample(a), "custom-10:0": sample(b) },
    deletedWords: ["custom-1:old", "custom-10:old"],
    choiceHistory: { [group.id]: [["a"]], [a.id]: [["b"]], [b.id]: [["c"]] },
  };
  const next = deleteBook(before, a.id);
  assert.deepEqual(next.books, [b]);
  assert.deepEqual(next.groups[0].bookIds, [b.id]);
  assert.deepEqual(next.deletedWords, ["custom-10:old"]);
  for (const field of ["progress", "wordChanges"] as const)
    assert.deepEqual(Object.keys(next[field]), ["custom-10:0"]);
  assert.deepEqual(Object.keys(next.extraWords), [b.id]);
  assert.deepEqual(Object.keys(next.choiceHistory!), [b.id]);
  assert.equal(next.session, null);
  assert.equal(next.records[0].status, "已中止");
  assert.equal(next.records[0].group?.members.length, 2);
  assert.deepEqual(before.extraWords[a.id], [sample(a)]);
  const last = deleteBook(next, b.id);
  assert.equal(last.selected, "");
  assert.deepEqual(last.groups[0].bookIds, []);
});

test("修改附加词仅维护一份正文，移除后不留删除标记，内置词使用变更表", () => {
  const s = grouped();
  const word = { ...sample(a), id: a.id + ":extra-1" };
  const added = addWord(s, a.id, word);
  const edited = editWord(added, a.id, { ...word, text: "kitten" });
  assert.equal(edited.extraWords[a.id][1].text, "kitten");
  assert.deepEqual(edited.wordChanges, {});
  const removed = deleteWord(edited, a.id, word.id);
  assert.deepEqual(removed.extraWords[a.id], [sample(a)]);
  assert.deepEqual(removed.deletedWords, []);
  assert.equal(deleteWord(removed, a.id, word.id), removed);
  const book = defaults.books[0],
    built = sample(book);
  const changed = editWord(defaults, book.id, built);
  assert.deepEqual(changed.wordChanges[built.id], built);
  const deleted = deleteWord(changed, book.id, built.id);
  assert.deepEqual(deleted.deletedWords, [built.id]);
  assert.deepEqual(deleted.wordChanges, {});
  assert.equal(deleteWord(deleted, book.id, built.id), deleted);
});

test("旧配置迁移幂等，剔除悬空成员并保留双窗及任务", () => {
  const s = grouped();
  const legacy = {
    ...s,
    groups: [{ ...group, bookIds: [a.id, a.id, "missing"] }],
    learningMotion: { answer: "none", transition: "drift" } as const,
    testMotion: undefined,
  };
  const first = normalize(legacy);
  assert.deepEqual(first.testMotion, legacy.learningMotion);
  assert.deepEqual(first.groups[0].bookIds, [a.id]);
  assert.deepEqual(first.session, s.session);
  assert.deepEqual(normalize(first), first);
});

test("默认分组按目录引用原词库，日常英语单独保留", () => {
  const [ielts, jlpt, topics] = defaults.groups;
  assert.deepEqual(ielts.bookIds, ["IELTS_Listen_Basic", "IELTS_Basic"]);
  assert.deepEqual(jlpt.bookIds, [5, 4, 3, 2, 1].map((n) => "ja-jlpt-n" + n));
  assert.deepEqual(
    topics.bookIds,
    defaults.books.filter((b) => b.id.startsWith("ja-topic-")).map((b) => b.id),
  );
  const groupedIds = defaults.groups.flatMap((g) => g.bookIds);
  assert.deepEqual(
    defaults.books.filter((b) => !groupedIds.includes(b.id)).map((b) => b.id),
    ["Daliy_Words"],
  );
});

test("只为旧存档补一次分组，不覆盖同名组，不恢复已删除的成员或分组", () => {
  const own = { ...group, name: "雅思合集", bookIds: ["Daliy_Words"] };
  const first = normalize({
    ...defaults,
    builtinGroupsAdded: undefined,
    books: defaults.books.filter((b) => b.id !== "ja-jlpt-n3"),
    groups: [own],
    selected: own.id,
  });
  assert.deepEqual(first.groups.map((g) => g.name), ["雅思合集", "JLPT词库", "主题日语合集"]);
  assert.deepEqual(first.groups[0], own);
  assert.equal(first.selected, own.id);
  assert.ok(!first.groups[1].bookIds.includes("ja-jlpt-n3"));
  const edited = { ...first.groups[1], name: "自选", bookIds: ["ja-jlpt-n2"] };
  const groups = [own, edited];
  assert.deepEqual(normalize({ ...first, groups }).groups, groups);
});

test("日历按本地年月分桶，今天跨月跨年不误标，进行中不重复计入", () => {
  const s = grouped();
  const record = finishRecord(s.session!);
  const live = displayRecords({ ...s, records: [record] });
  assert.equal(live.length, 1);
  assert.equal(live[0].status, "进行中");
  const year = 2027,
    month = 0,
    now = new Date(year, month, 3, 9);
  const entries = [...Array(2)].map((_, i) => ({
    ...record,
    id: "r" + i,
    started: new Date(year, month, 3, i).getTime(),
  }));
  const { days, today } = calendarMonth(
    [
      ...entries,
      { ...record, started: new Date(year - 1, month, 3).getTime() },
    ],
    year,
    month,
    now,
  );
  assert.deepEqual(days.get(3), entries);
  assert.equal(today, 3);
  assert.equal(calendarMonth([], year - 1, month, now).today, null);
  assert.equal(calendarMonth([], year, 10, now).today, null);
});

test("保存失败后重试保留原始差量基线", async () => {
  const base = grouped(),
    next = { ...base, collapsed: !base.collapsed };
  const calls: State[] = [];
  const accepted: State[] = [];
  let failures = 0;
  const writer = createSaveQueue(
    async (value, prev) => {
      calls.push(prev);
      if (calls.length === 1) throw Error("disk full");
      return value;
    },
    (value) => accepted.push(value),
    () => failures++,
  );
  await writer.save(next, base);
  assert.equal(writer.dirty, true);
  assert.equal(accepted.length, 0);
  await writer.retry();
  assert.equal(writer.dirty, false);
  assert.equal(failures, 1);
  assert.deepEqual(calls, [base, base]);
  assert.deepEqual(accepted, [next]);
});

test("连续保存只发布最终响应，后续差量不把另一窗口的改动回滚", async () => {
  const before = grouped(),
    first = { ...before, collapsed: true },
    last = { ...first, mergeDuplicates: true };
  const calls: State[] = [];
  const accepted: State[] = [];
  const writer = createSaveQueue(
    async (value, prev) => {
      calls.push(prev);
      return { ...value, windowPins: { main: true, mini: true } };
    },
    (value) => accepted.push(value),
    () => assert.fail("unexpected failure"),
  );
  const pending = writer.save(first, before);
  void writer.save(last, first);
  await pending;
  assert.deepEqual(calls, [before, first]);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].mergeDuplicates, true);
  assert.equal(accepted[0].windowPins.mini, true);
});
