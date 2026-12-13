import {
  characters,
  spellingBlanks,
  spellingMatches,
  fillSpelling,
  buildChoicePool,
  choicesFor,
  rememberChoices,
} from "../src/quiz.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  groupWords,
  groupBook,
  linkedIds,
  checkDirections,
  normalizeChecks,
  prepareQuestion,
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
import { readFileSync } from "node:fs";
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
test("学习抽词合并同形同义的不同ID，跨轮识别已学与标熟，保留同形异义和日文异写", () => {
  const input: Word[] = [
    { id: "dup:0", text: "core", meaning: "核心", phone: "a" },
    { id: "dup:1", text: "core", meaning: "核心", phone: "b" },
    { id: "dup:2", text: "core", meaning: "去核", phone: "" },
    { id: "dup:3", text: "橋", meaning: "hashi", phone: "hashi" },
    { id: "dup:4", text: "箸", meaning: "hashi", phone: "hashi" },
  ];
  const dict = { ...book, id: "dup", learned: 0 };
  for (const order of ["顺序学习", "乱序学习"]) {
    const fresh = createSession(
      dict,
      input,
      {},
      { mode: "learn", newCount: 99, reviewCount: 99, order },
    );
    assert.equal(fresh.all.length, 4);
    assert.equal(new Set(fresh.all.map((c) => c.word.id)).size, 4);
    assert.equal(fresh.all.filter((c) => c.word.text === "core").length, 2);
    const p = {
      "dup:1": {
        learned: true,
        learnedAt: 5,
        reviewedAt: 15,
        learningStage: 2,
      },
      "dup:4": { mastered: true },
    };
    const next = createSession(dict, input, p, {
      mode: "learn",
      newCount: 99,
      reviewCount: 99,
      order,
    });
    assert.equal(next.all.filter((c) => c.kind === "new").length, 2);
    assert.equal(next.all.find((c) => c.kind === "review")?.word.id, "dup:1");
    assert.equal(next.all.find((c) => c.kind === "review")?.stage, 2);
    const skipped = createSession(
      dict,
      input,
      { "dup:1": { mastered: true } },
      { mode: "learn", newCount: 99, reviewCount: 99, order },
    );
    assert.ok(skipped.all.every((c) => c.word.meaning !== "核心"));
  }
  const partial = createSession(
    dict,
    input,
    { "dup:1": { learningStage: 2 } },
    { mode: "learn", newCount: 1, reviewCount: 0, order: "顺序学习" },
  );
  assert.equal(partial.all[0].word.id, "dup:1");
  assert.equal(rateCard(partial, 2).session.phase, "quiz");
  const independentTest = createSession(
    dict,
    input,
    {},
    {
      mode: "test",
      scope: "全部词汇",
      order: "顺序测试",
      direction: "foreign",
    },
  );
  assert.equal(independentTest.questions.length, input.length);
});
test("实际雅思词汇圣经的重复条目不会重复选入新词或在学会后再次作为新词", () => {
  const input: Word[] = JSON.parse(
    readFileSync(
      new URL("../public/data/IELTS_vocabularybible.json", import.meta.url),
      "utf8",
    ),
  );
  const dict = { ...book, learned: 0 };
  const fresh = createSession(
    dict,
    input,
    {},
    {
      mode: "learn",
      newCount: input.length,
      reviewCount: 0,
      order: "顺序学习",
    },
  );
  assert.equal(fresh.all.filter((c) => c.word.text === "core").length, 1);
  assert.equal(fresh.all.length, 3631);
  const next = createSession(
    dict,
    input,
    { "IELTS_vocabularybible:1801": { learned: true } },
    {
      mode: "learn",
      newCount: input.length,
      reviewCount: 0,
      order: "乱序学习",
    },
  );
  assert.ok(next.all.every((c) => c.word.text !== "core"));
});
test("顺序与乱序只改变新词抽取，已学、标熟和旧词复习顺序照常处理", (t) => {
  t.mock.method(Math, "random", () => 0);
  const progress = {
    "b:0": { learned: true, reviewedAt: 2 },
    "b:1": { learned: true, reviewedAt: 1 },
    "b:2": { mastered: true },
    "b:3": { learningStage: 2 },
  };
  const create = (order: string) =>
    createSession(book, words, progress, {
      mode: "learn",
      newCount: 2,
      reviewCount: 2,
      order,
    });
  assert.deepEqual(
    create("顺序学习").queue.map(({ word }) => word.id),
    ["b:3", "b:4", "b:1", "b:0"],
  );
  const random = create("乱序学习");
  assert.equal(random.order, "乱序学习");
  assert.deepEqual(
    random.queue.map(({ word }) => word.id),
    ["b:4", "b:5", "b:1", "b:0"],
  );
  const all = createSession(book, words, progress, {
    mode: "learn",
    newCount: 99,
    reviewCount: 0,
    order: "乱序学习",
  });
  assert.deepEqual(
    all.queue.map(({ word }) => word.id).sort(),
    words.slice(3).map(({ id }) => id),
  );
  assert.equal(all.queue.find(({ word }) => word.id === "b:3")?.stage, 2);
});
test("同长度词连续出题及切换轮次时，候选充足则不复用最近见过的干扰项", () => {
  const list = Array.from({ length: 180 }, (_, i) => ({
    id: `large:${i}`,
    text: `word${String(i).padStart(3, "0")}`,
    meaning: `释义${i}`,
    phone: "",
  }));
  const pool = buildChoicePool(list);
  let history: string[][] = [];
  for (const direction of ["foreign", "foreign", "chinese"] as const) {
    for (const word of list.slice(120, 150)) {
      const right = direction === "foreign" ? word.meaning : word.text;
      // Even with the same random draw every time, recent choices do not recycle.
      const options = choicesFor({ word, direction }, pool, history, () => 0);
      assert.equal(new Set(options).size, 3);
      assert.equal(options.filter((label) => label === right).length, 1);
      for (const label of options.filter((label) => label !== right))
        assert.ok(
          !history.some((offer) => offer.includes(label)),
          `reused ${label}`,
        );
      history = rememberChoices(history, options);
      assert.ok(history.length <= 24);
    }
  }
});
test("候选不足时优先复用最早的真实选项，排除重复释义和同词异义", () => {
  const [word, ...rest] = words;
  const pool = buildChoicePool([
    word,
    { ...word, id: "variant", text: " ＷＯＲＤ０ ", meaning: "另一义项" },
    ...rest.slice(0, 3),
    { ...rest[0], id: "same-answer", text: "other", meaning: " 释义１ " },
  ]);
  const options = choicesFor(
    { word, direction: "foreign" },
    pool,
    [["释义2"], ["释义3"], ["释义1"]],
    () => 0,
  );
  assert.deepEqual(new Set(options), new Set([word.meaning, "释义2", "释义3"]));
  assert.deepEqual(
    choicesFor({ word, direction: "foreign" }, buildChoicePool([word]), []),
    [word.meaning],
  );
});
test("同一个题目的正确选项可落在所有三个位置", () => {
  const pool = buildChoicePool(words);
  const positions = [0, 0, 0];
  let seed = 12345;
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 600; i++) {
    const options = choicesFor(
      { word: words[0], direction: "foreign" },
      pool,
      [],
      random,
    );
    positions[options.indexOf(words[0].meaning)]++;
  }
  assert.ok(
    positions.every((count) => count > 150 && count < 250),
    String(positions),
  );
});
test("标熟独立于已学，排除新词和旧词，保留两种测试范围", () => {
  const progress = { "b:0": { mastered: true }, "b:2": { mastered: true } };
  const learning = createSession(book, words, progress, {
    mode: "learn",
    newCount: 8,
    reviewCount: 8,
    order: "",
  });
  assert.deepEqual(
    learning.queue.map((c) => c.word.id),
    ["b:3", "b:4", "b:5", "b:6", "b:7", "b:1"],
  );
  const all = createSession(book, words, progress, {
    mode: "test",
    scope: "全部词汇",
    order: "顺序测试",
    direction: "foreign",
  });
  assert.equal(all.questions.length, 8);
  const known = createSession(book, words, progress, {
    mode: "test",
    scope: "已学词汇",
    order: "顺序测试",
    direction: "foreign",
  });
  assert.deepEqual(
    known.questions.map((q) => q.word.id),
    ["b:0", "b:1"],
  );
});
test("学习中标熟移除所有后续出现，保留原计划及已完成进度", () => {
  let s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 2, reviewCount: 0, order: "" },
  );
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
  const s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 1, reviewCount: 0, order: "" },
  );
  const next = excludeMasteredWord(s, "b:2");
  assert.equal(next.phase, "done");
  assert.equal(next.queue.length + next.questions.length, 0);
  const testSession = createSession(
    book,
    words,
    {},
    {
      mode: "test",
      scope: "全部词汇",
      order: "顺序测试",
      direction: "foreign",
    },
  );
  assert.equal(excludeMasteredWord(testSession, "b:2"), testSession);
});
test("标熟后旧学习评价不会把词重新放入末尾巩固", () => {
  let s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 2, reviewCount: 0, order: "" },
  );
  s = excludeMasteredWord(s, "b:2");
  s = rateCard(s, 3).session;
  assert.deepEqual(
    s.questions.map((q) => q.word.id),
    ["b:3", "b:3"],
  );
});
test("旧进度复习次数按完成过的任务去重，未完成和独立测试不计数", () => {
  let s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 0, reviewCount: 1, order: "" },
  );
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
    { mode: "learn", newCount: 0, reviewCount: 1, order: "" },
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
  let s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 1, reviewCount: 0, order: "" },
  );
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
  let s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 2, reviewCount: 1, order: "" },
  );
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
    {
      mode: "test",
      scope: "全部词汇",
      order: "顺序测试",
      direction: "foreign",
    },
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
    { mode: "learn", newCount: 1, reviewCount: 0, order: "" },
  );
  assert.equal(s.queue[0].stage, 2);
  assert.equal(rateCard(s, 2).session.phase, "quiz");
});
test("出现周期不足时按剩余词排队，不重复创建同词状态", () => {
  let s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 6, reviewCount: 0, order: "" },
  );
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
    { mode: "learn", newCount: 0, reviewCount: 2, order: "" },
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
    {
      mode: "test",
      scope: "全部词汇",
      order: "顺序测试",
      direction: "foreign",
    },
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
  let s = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 1, reviewCount: 0, order: "" },
  );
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

test("学习检验保留重叠题目，全不选则直接结算，旧任务仍为双向", () => {
  assert.deepEqual(checkDirections(), ["foreign", "chinese"]);
  assert.deepEqual(normalizeChecks(undefined), ["both"]);
  assert.deepEqual(
    checkDirections(["both", "chinese", "foreign", "spelling"]),
    ["foreign", "chinese", "chinese", "foreign", "spelling"],
  );
  const base = createSession(
    book,
    words,
    {},
    { mode: "learn", newCount: 2, reviewCount: 0, order: "", checks: [] },
  );
  const first = rateCard(base, 3).session;
  const finished = rateCard(first, 3).session;
  assert.equal(finished.phase, "done");
  assert.equal(finished.questions.length, 0);
  assert.equal(finishRecord(finished).newCount, 2);
  assert.equal(
    excludeMasteredWord(first, first.queue[0].word.id).phase,
    "done",
  );
  const repeated = excludeMasteredWord(
    { ...first, checks: ["both", "chinese"] },
    first.queue[0].word.id,
  );
  assert.deepEqual(
    repeated.questions.map((q) => q.direction),
    ["foreign", "chinese", "chinese"],
  );
  const legacy = rateCard({ ...first, checks: undefined }, 3).session;
  assert.equal(legacy.questions.length, 4);
});

test("拼写按字素取样，跳过分隔符，兼容单字、组合音标、假名与韩文", () => {
  for (const [word, expected] of [
    ["I", 1],
    ["a-b'c d", 1],
    ["beautiful", 3],
    ["international", 4],
    ["が", 1],
    ["か\u3099くせい", 1],
    ["한글입니다요", 2],
    ["𠮷", 1],
    ["★", 1],
  ] as const) {
    const blanks = spellingBlanks(word);
    const letters = characters(word);
    assert.equal(new Set(blanks).size, expected);
    assert.equal(blanks.length, expected);
    const input = blanks.map((i) => letters[i]).join("");
    assert.doesNotMatch(input, /[-' ]/);
    assert.ok(spellingMatches(fillSpelling(word, blanks, input), word));
  }
  assert.equal(characters("か\u3099").length, 1);
  assert.ok(spellingMatches("か\u3099", "が"));
  assert.ok(spellingMatches("APPLE", "apple"));
  assert.ok(!spellingMatches("か", "が"));
});

test("同一拼写题恢复掩码，学习答错排到队尾重出，独立测试仅记一次", () => {
  const sample = words.slice(0, 2);
  const start = createSession(
    { ...book, learned: 0 },
    sample,
    {},
    {
      mode: "learn",
      newCount: 2,
      reviewCount: 0,
      order: "",
      checks: ["spelling"],
    },
  );
  const quiz = rateCard(rateCard(start, 3).session, 3).session;
  const attempt = {
    word: sample[0],
    direction: "spelling" as const,
    result: "wrong" as const,
    choice: "xord0",
    correct: sample[0].text,
    ms: 100,
  };
  const retry = answerQuestion(quiz, attempt);
  assert.deepEqual(
    retry.questions.map((q) => q.word),
    [sample[1], sample[0]],
  );
  assert.deepEqual(retry.questions[0].blanks?.length, 1);
  assert.equal(retry.questions[1].blanks, undefined);
  const next = answerQuestion(retry, {
    ...attempt,
    word: sample[1],
    result: "correct",
  });
  assert.equal(next.questions[0].blanks?.length, 1);
  assert.equal(
    answerQuestion(next, { ...attempt, result: "correct" }).phase,
    "done",
  );
  const independent = createSession(
    book,
    sample,
    {},
    { mode: "test", scope: "", order: "", direction: "spelling" },
  );
  assert.deepEqual(prepareQuestion(structuredClone(independent)), independent);
  const after = answerQuestion(independent, attempt);
  assert.equal(after.questions.length, 1);
  const report = finishRecord(after);
  assert.equal(report.total, 2);
  assert.deepEqual(
    report.answers.map((a) => a.result),
    ["wrong", "unanswered"],
  );
});

test("分组按成员顺序取词、整组限额、跨库 LRU 和已学筛选，保留原库初始进度", () => {
  const first = { ...book, id: "first", learned: 1 };
  const second = { ...book, id: "second", learned: 1 };
  const members = [second, first];
  const scope = groupBook(
    { id: "g", name: "分组", bookIds: ["second", "first"] },
    [first, second],
  );
  assert.deepEqual(scope.members, members);
  const all = members.flatMap((b) =>
    groupWords(
      b,
      words.slice(0, 3).map((w, i) => ({ ...w, id: b.id + ":" + i })),
    ),
  );
  const progress = {
    "first:0": { reviewedAt: 2 },
    "second:0": { reviewedAt: 9 },
  };
  const group = { members, merge: false };
  const s = createSession(scope, all, progress, {
    mode: "learn",
    newCount: 3,
    reviewCount: 1,
    order: "顺序学习",
    checks: [],
    group,
  });
  assert.deepEqual(
    s.queue.map((c) => c.word.id),
    ["second:1", "second:2", "first:1", "first:0"],
  );
  const test = createSession(scope, all, progress, {
    mode: "test",
    scope: "已学词汇",
    order: "顺序测试",
    direction: "foreign",
    group,
  });
  assert.deepEqual(
    test.questions.map((c) => c.word.id),
    ["second:0", "first:0"],
  );
  const random = createSession(scope, all, progress, {
    mode: "learn",
    newCount: 4,
    reviewCount: 0,
    order: "乱序学习",
    checks: [],
    group,
  });
  assert.equal(new Set(random.queue.map((c) => c.word.id)).size, 4);
  const review = createSession(scope, all, progress, {
    mode: "learn",
    newCount: 3,
    reviewCount: 1,
    order: "顺序学习",
    checks: [],
    group: { members, merge: true },
  });
  assert.deepEqual(
    review.queue.map((c) => c.word.id),
    ["second:1", "second:2", "second:0"],
  );
  assert.deepEqual(linkedIds(review.queue[2].word), ["second:0", "first:0"]);
});

test("合并仅限同形同义，标熟和已学取并集，独立测试不排除标熟", () => {
  const members = [
    { ...book, id: "a", learned: 0 },
    { ...book, id: "b", learned: 0 },
  ];
  const all = members.flatMap((b) =>
    groupWords(b, [
      { ...words[0], id: b.id + ":0", text: "bank", meaning: "银行" },
      {
        ...words[1],
        id: b.id + ":1",
        text: "bank",
        meaning: b.id === "b" ? "河岸" : "岸边",
      },
    ]),
  );
  const group = { members, merge: true };
  const progress = { "a:0": { mastered: true } };
  const s = createSession(book, all, progress, {
    mode: "learn",
    newCount: 9,
    reviewCount: 9,
    order: "",
    checks: [],
    group,
  });
  assert.deepEqual(
    s.all.map((c) => c.word.meaning),
    ["岸边", "河岸"],
  );
  const t = createSession(book, all, progress, {
    mode: "test",
    scope: "全部词汇",
    order: "",
    direction: "foreign",
    group,
  });
  assert.deepEqual(
    t.questions.map((c) => c.word.meaning),
    ["银行", "岸边", "河岸"],
  );
  assert.deepEqual(linkedIds(t.questions[0].word), ["a:0", "b:0"]);
  assert.deepEqual(finishRecord(t).group, group);
});

test("跨语种分组优先同语种干扰项，排除同题面其他正确释义，不足时才跨语种", () => {
  const mixed = words
    .slice(0, 6)
    .map((w, i) => ({ ...w, lang: i < 3 ? "日语" : "英语" }));
  const q = { word: mixed[0], direction: "chinese" as const };
  const history = rememberChoices(
    [],
    mixed.slice(1, 3).map((w) => w.text),
  );
  const pool = buildChoicePool(mixed);
  assert.deepEqual(
    new Set(choicesFor(q, pool, history)),
    new Set(mixed.slice(0, 3).map((w) => w.text)),
  );
  mixed[1].meaning = mixed[0].meaning;
  const fallback = choicesFor(q, buildChoicePool(mixed), history);
  assert.equal(fallback.length, 3);
  assert.ok(
    !fallback.includes(mixed[1].text) && fallback.includes(mixed[2].text),
  );
});
