import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  rateCard,
  answerQuestion,
  finishRecord,
  stopRecord,
  type Book,
  type Word,
} from "../src/model.ts";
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
