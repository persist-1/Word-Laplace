import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  rateCard,
  answerQuestion,
  finishRecord,
  stopRecord,
  excludeMasteredWord,
  reviewCountFor,
  bookReviewCount,
  type Book,
  type Word,
} from "../src/model.ts";
import { defaultWordFilters, matchesWord } from "../src/word-filtering.ts";
const book: Book = {
  id: "b",
  name: "示例",
  cover: "A",
  subtitle: "",
  lang: "英语",
  total: 8,
  learned: 2,
  tone: 0,
};
const words: Word[] = Array.from({ length: 8 }, (_, i) => ({
  id: `b:${i}`,
  text: `word${i}`,
  meaning: `释义${i}`,
  phone: "",
}));
test("标熟独立于已学，排除新词和旧词，保留两种测试范围", () => {
  const progress = { "b:0": { mastered: true }, "b:2": { mastered: true } };
  const learning = createSession(
    book,
    words,
    progress,
    "learn",
    8,
    8,
    "",
    "",
    "foreign",
  );
  assert.deepEqual(
    learning.queue.map((c) => c.word.id),
    ["b:3", "b:4", "b:5", "b:6", "b:7", "b:1"],
  );
  const all = createSession(
    book,
    words,
    progress,
    "test",
    0,
    0,
    "全部词汇",
    "顺序测试",
    "foreign",
  );
  assert.equal(all.questions.length, 8);
  const known = createSession(
    book,
    words,
    progress,
    "test",
    0,
    0,
    "已学词汇",
    "顺序测试",
    "foreign",
  );
  assert.deepEqual(
    known.questions.map((q) => q.word.id),
    ["b:0", "b:1"],
  );
});
test("学习中标熟移除所有后续出现，保留原计划及已完成进度", () => {
  let s = createSession(book, words, {}, "learn", 2, 0, "", "", "foreign");
  s = rateCard(s, 3).session;
  s = excludeMasteredWord(s, "b:3");
  assert.equal(s.phase, "quiz");
  assert.deepEqual(
    s.questions.map((q) => q.word.id),
    ["b:2", "b:2"],
  );
  assert.equal(s.all.length, 2);
  const record = finishRecord(s);
  assert.equal(record.newCount, 1);
  assert.equal(record.words?.find((c) => c.word.id === "b:3")?.excluded, true);
  s = excludeMasteredWord(s, "b:2");
  assert.equal(s.phase, "done");
  assert.equal(finishRecord(s).newCount, 1);
});
test("标熟仅剩的学习词直接结束，不制造空题；独立测试完全不变", () => {
  const s = createSession(book, words, {}, "learn", 1, 0, "", "", "foreign");
  const next = excludeMasteredWord(s, "b:2");
  assert.equal(next.phase, "done");
  assert.equal(next.queue.length + next.questions.length, 0);
  const testSession = createSession(
    book,
    words,
    {},
    "test",
    0,
    0,
    "全部词汇",
    "顺序测试",
    "foreign",
  );
  assert.equal(excludeMasteredWord(testSession, "b:2"), testSession);
});
test("标熟后旧学习评价不会把词重新放入末尾巩固", () => {
  let s = createSession(book, words, {}, "learn", 2, 0, "", "", "foreign");
  s = excludeMasteredWord(s, "b:2");
  s = rateCard(s, 3).session;
  assert.deepEqual(
    s.questions.map((q) => q.word.id),
    ["b:3", "b:3"],
  );
});
test("旧进度复习次数按完成过的任务去重，未完成和独立测试不计数", () => {
  let s = createSession(book, words, {}, "learn", 0, 1, "", "", "foreign");
  s = rateCard(s, 3).session;
  const record = finishRecord(s);
  assert.equal(reviewCountFor("b:0", {}, [record, record], s), 1);
  assert.equal(
    reviewCountFor("b:0", {}, [{ ...record, id: "other" }, record], s),
    2,
  );
  assert.equal(reviewCountFor("b:0", {}, [{ ...record, mode: "test" }]), 0);
  assert.equal(
    reviewCountFor("b:0", { "b:0": { reviewCount: 7 } }, [record]),
    7,
  );
});
test("单词筛选交集、搜索不区分大小写、其他包含日文与数字", () => {
  const word = { ...words[0], text: "Apple" };
  const filter = {
    learning: "learned",
    mastery: "mastered",
    letter: "A",
  } as const;
  assert.ok(
    matchesWord(word, 0, book, { "b:0": { mastered: true } }, "APPLE", filter),
  );
  assert.ok(!matchesWord(word, 0, book, {}, "", filter));
  assert.ok(
    !matchesWord(word, 4, book, { "b:0": { mastered: true } }, "", filter),
  );
  assert.ok(
    matchesWord({ ...word, text: "海" }, 0, book, {}, "", {
      ...defaultWordFilters,
      letter: "other",
    }),
  );
  assert.ok(
    matchesWord({ ...word, text: "3D" }, 0, book, {}, "", {
      ...defaultWordFilters,
      letter: "other",
    }),
  );
});
test("词库已复习为逐词次数之和，含标熟词，并排除其他词库及重复历史", () => {
  let session = createSession(
    book,
    words,
    {},
    "learn",
    0,
    1,
    "",
    "",
    "foreign",
  );
  session = rateCard(session, 3).session;
  const record = finishRecord(session);
  assert.equal(
    bookReviewCount(
      "b",
      {
        "b:0": { reviewCount: 3, mastered: true },
        "b:1": { reviewCount: 2 },
        "other:0": { reviewCount: 99 },
      },
      [record, record],
      session,
    ),
    5,
  );
  assert.equal(
    bookReviewCount(
      "b",
      { "b:1": { reviewCount: 2 } },
      [record, record],
      session,
    ),
    3,
  );
  assert.equal(bookReviewCount("empty", {}, [record], session), 0);
});
test("新词按状态巩固，第二次暂时记住后进入当轮双向测试", () => {
  let s = createSession(book, words, {}, "learn", 1, 0, "", "", "foreign");
  const id = s.queue[0].word.id;
  s = rateCard(s, 2).session;
  assert.equal(s.queue[0].word.id, id);
  assert.equal(s.queue[0].stage, 2);
  s = rateCard(s, 2).session;
  assert.equal(s.phase, "quiz");
  assert.deepEqual(
    s.questions.map((q) => q.direction),
    ["foreign", "chinese"],
  );
});
test("中止学习仅统计已完成词，并保存未完成词的阶段", () => {
  let s = createSession(book, words, {}, "learn", 2, 1, "", "", "foreign");
  s = rateCard(s, 2).session;
  s = rateCard(s, 3).session;
  const record = stopRecord(s, "切换词库");
  assert.equal(record.status, "已中止");
  assert.equal(record.reason, "切换词库");
  assert.equal(record.newCount, 1);
  assert.equal(record.reviewCount, 0);
  assert.equal(record.plannedNewCount, 2);
  assert.equal(record.words?.find((card) => card.word.id === "b:2")?.stage, 2);
  assert.equal(record.words?.filter((card) => card.completed).length, 1);
  assert.equal(record.answers.length, 0);
});
test("中止独立测试保留作答与未答，不把测试结果写成学习进度", () => {
  let s = createSession(
    book,
    words,
    {},
    "test",
    0,
    0,
    "全部词汇",
    "顺序测试",
    "foreign",
  );
  s = answerQuestion(s, {
    word: s.questions[0].word,
    direction: "foreign",
    result: "wrong",
    choice: "错",
    correct: "释义0",
    ms: 400,
  });
  const record = stopRecord(s, "切换词库");
  assert.equal(record.status, "已中止");
  assert.equal(record.total, 8);
  assert.equal(
    record.answers.filter((item) => item.result === "wrong").length,
    1,
  );
  assert.equal(
    record.answers.filter((item) => item.result === "unanswered").length,
    7,
  );
  assert.equal(record.newCount + record.reviewCount, 0);
});
test("再次选择未学完的词时保留巩固阶段", () => {
  const s = createSession(
    book,
    words,
    { "b:2": { learningStage: 2 } },
    "learn",
    1,
    0,
    "",
    "",
    "foreign",
  );
  assert.equal(s.queue[0].stage, 2);
  assert.equal(rateCard(s, 2).session.phase, "quiz");
});
test("出现周期不足时按剩余词排队，不重复创建同词状态", () => {
  let s = createSession(book, words, {}, "learn", 6, 0, "", "", "foreign");
  const id = s.queue[0].word.id;
  s = rateCard(s, 0).session;
  assert.equal(s.queue[5].word.id, id);
  assert.equal(new Set(s.queue.map((c) => c.word.id)).size, s.queue.length);
});
test("旧词按各自学习或复习时间排序，遗忘后重学", () => {
  let s = createSession(
    book,
    words,
    { "b:0": { reviewedAt: 9999999999999 }, "b:1": { learnedAt: 1 } },
    "learn",
    0,
    2,
    "",
    "",
    "foreign",
  );
  assert.equal(s.queue[0].word.id, "b:1");
  s = rateCard(s, 0).session;
  assert.equal(s.queue[1].stage, 1);
});
test("独立测试错题只记一次，提前结束将未答计入完整分母", () => {
  let s = createSession(
    book,
    words,
    {},
    "test",
    0,
    0,
    "全部词汇",
    "顺序测试",
    "foreign",
  );
  s = answerQuestion(s, {
    word: s.questions[0].word,
    direction: "foreign",
    result: "wrong",
    choice: "错",
    correct: "释义0",
    ms: 200,
  });
  assert.equal(s.questions.length, 7);
  assert.equal(s.answers.length, 1);
  const record = finishRecord(s);
  assert.equal(record.total, 8);
  assert.equal(
    record.answers.filter((a) => a.result === "unanswered").length,
    7,
  );
});
test("学习末尾某方向答错回队尾，另一方向通过后不重考", () => {
  let s = createSession(book, words, {}, "learn", 1, 0, "", "", "foreign");
  s = rateCard(s, 3).session;
  const word = s.questions[0].word;
  s = answerQuestion(s, {
    word,
    direction: "foreign",
    result: "wrong",
    choice: "错",
    correct: word.meaning,
    ms: 1,
  });
  assert.deepEqual(
    s.questions.map((q) => q.direction),
    ["chinese", "foreign"],
  );
  s = answerQuestion(s, {
    word,
    direction: "chinese",
    result: "correct",
    choice: word.text,
    correct: word.text,
    ms: 1,
  });
  assert.deepEqual(
    s.questions.map((q) => q.direction),
    ["foreign"],
  );
});
