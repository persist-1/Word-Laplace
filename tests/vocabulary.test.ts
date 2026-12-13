import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWordbook } from "../src/wordbook-import.ts";
import { parseV2, editedWord } from "../src/vocabulary/schema.ts";
import { defaults, normalize } from "../src/state/snapshot.ts";
import { importBook } from "../src/state/catalog.ts";
import { submitAnswer } from "../src/state/tasks.ts";
import {
  clue,
  supportsDirection,
  readingContext,
  spellingTarget,
} from "../src/vocabulary/language.ts";
import { choicesFor, buildChoicePool, acceptsSpelling } from "../src/quiz.ts";
import {
  createSession,
  duplicateKey,
  finishRecord,
  rateCard,
  groupWords,
  type Book,
  type Word,
} from "../src/model.ts";
import { matchesWord, defaultWordFilters } from "../src/word-filtering.ts";
const source = (id: string): Word[] =>
  JSON.parse(
    readFileSync(
      new URL("../public/data/" + id + ".json", import.meta.url),
      "utf8",
    ),
  );
const n5 = defaults.books.find((b) => b.id === "ja-jlpt-n5")!;
const words = readingContext(source(n5.id));
const get = (text: string, reading?: string) =>
  words.find((w) => w.text === text && (!reading || w.reading === reading))!;
const au = get("会う"),
  money = get("お金"),
  kana = get("あそこ");
const options = {
  mode: "test" as const,
  scope: "全部词汇",
  direction: "reading" as const,
  order: "顺序测试",
};
test("五个等级的运行副本均可学习、出读音与拼写题，核心释义为中文", () => {
  for (const [index, count] of [3542, 1938, 1761, 666, 725].entries()) {
    const book = defaults.books.find(
      (b) => b.id === "ja-jlpt-n" + (index + 1),
    )!;
    const list = source(book.id);
    assert.equal(list.length, count);
    assert.equal(book.total, count);
    assert.ok(
      list.every(
        (w) =>
          w.language === "ja" && w.reading && /\p{Script=Han}/u.test(w.meaning),
      ),
    );
    assert.equal(new Set(list.map((w) => w.id)).size, count);
    const task = createSession(book, list, {}, options);
    assert.equal(
      task.questions.length,
      list.filter((w) => supportsDirection(w, "reading")).length,
    );
    const spell = createSession(
      book,
      list,
      {},
      { ...options, direction: "spelling" },
    );
    assert.ok(spell.questions[0].blanks?.length);
    assert.equal(finishRecord(spell).answers[0].correct, list[0].reading);
    const learn = createSession(
      book,
      list,
      {},
      { mode: "learn", order: "顺序学习", newCount: 1, reviewCount: 0 },
    );
    assert.equal(learn.queue[0].word.id, list[0].id);
  }
});
test("读音搜索、纯假名不重复出题，汉字拼写题只对假名挖空", () => {
  assert.equal(au.reading, "あう");
  assert.equal(money.reading, "おかね");
  assert.ok(matchesWord(money, 0, n5, {}, "おかね", defaultWordFilters));
  assert.equal(clue(kana, "spelling").hint, undefined);
  assert.equal(clue(get("学校"), "written").hint, undefined);
  assert.equal(clue(money, "spelling").hint, "お金");
  assert.equal(spellingTarget(money), "おかね");
  assert.ok(acceptsSpelling(money, "ｵｶﾈ"));
  assert.ok(!acceptsSpelling(money, "お金"));
  assert.ok(!acceptsSpelling(get("学校"), "がこう"));
  const session = createSession(
    n5,
    [kana, au],
    {},
    { ...options, direction: "written" },
  );
  assert.deepEqual(
    session.questions.map((q) => q.word.id),
    [au.id],
  );
  const learn = createSession(
    n5,
    [kana],
    {},
    {
      mode: "learn",
      order: "顺序学习",
      newCount: 1,
      reviewCount: 0,
      checks: ["reading", "written"],
    },
  );
  assert.equal(rateCard(learn, 3).session.phase, "done");
});
test("同形异读、同音异义及同义替代答案不会作为错误干扰项", () => {
  const day = get("一日", "いちにち"),
    first = get("一日", "ついたち"),
    iku = get("行く", "いく"),
    yuku = get("行く", "ゆく");
  const pool = buildChoicePool([
    day,
    first,
    iku,
    yuku,
    au,
    get("橋"),
    get("箸"),
  ]);
  assert.notEqual(duplicateKey(iku), duplicateKey(yuku));
  assert.equal(clue(first, "reading").hint, "每月一日");
  assert.equal(clue(first, "foreign").hint, "ついたち");
  assert.ok(!acceptsSpelling(first, day.reading!));
  assert.ok(acceptsSpelling(iku, "ゆく"));
  assert.ok(
    !choicesFor({ word: iku, direction: "reading" }, pool, []).includes("ゆく"),
  );
  assert.equal(clue(get("橋"), "written").hint, "桥");
  assert.equal(clue(get("箸"), "written").hint, "筷子");
  assert.ok(
    !choicesFor({ word: get("橋"), direction: "written" }, pool, []).includes(
      "箸",
    ),
  );
});
test("混合分组只计可考题，判分独立于学习进度，未答与实际题数一致", () => {
  const en = defaults.books[0];
  const group = { members: [en, n5], merge: true };
  const selected = [
    ...groupWords(en, source(en.id).slice(0, 2)),
    ...groupWords(n5, [au, kana, money]),
  ];
  const session = createSession(n5, selected, {}, { ...options, group });
  assert.equal(session.questions.length, 2);
  session.offers = {
    reading: { wordId: au.id, turn: 0, options: ["あう", "おかね"] },
  };
  const next = submitAnswer({ ...defaults, session }, session, "あう", 0, 30)!;
  assert.equal(next.answer.result, "correct");
  assert.equal(next.state.progress, defaults.progress);
  const record = finishRecord(next.state.session!);
  assert.equal(record.total, 2);
  assert.equal(record.answers[1].correct, "おかね");
  assert.equal(record.answers[1].result, "unanswered");
});
const header = {
  schemaVersion: 2,
  id: "demo",
  name: "自制",
  language: "ja",
  type: "vocabulary",
  translationLanguage: "zh-CN",
};
const sample = { id: "a", text: "会う", reading: "あう", meanings: ["见面"] };
test("词条 ID 与顺序解耦，导入副本独立，字段校验覆盖编辑与可选注音", () => {
  const data = {
    ...header,
    entries: [
      sample,
      { ...sample, id: "b", text: "猫", reading: "ねこ", meanings: ["猫"] },
    ],
  };
  const parse = () => parseWordbook("入门.json", JSON.stringify(data));
  const imported = parse();
  data.entries.reverse();
  assert.equal(parse().words[1].id, imported.words[0].id);
  const a = importBook(defaults, imported),
    b = importBook(a.state, imported);
  assert.notEqual(a.state.books.at(-1)?.id, b.state.books.at(-1)?.id);
  const w = a.state.extraWords[a.state.books.at(-1)!.id][0];
  assert.ok(w.id.endsWith(":a"));
  assert.throws(
    () => editedWord({ ...w, reading: "au" }, "ja", "vocabulary"),
    /假名/,
  );
  for (const bad of [
    { reading: "" },
    { reading: "お かね" },
    { text: "会(あ)う" },
    { meanings: [] },
    { ja: { pitchAccent: [-1] } },
    { ja: { ruby: [{ text: "別" }] } },
  ]) {
    assert.throws(
      () => parseV2({ ...header, entries: [{ ...sample, ...bad }] }),
      /第 1 条/,
    );
  }
  assert.throws(
    () => parseV2({ ...header, entries: [sample, sample] }),
    /重复 ID/,
  );
});
test("文字练习使用读音作对照，通用语言继续按原词拼写，双地区音标可保留", () => {
  const imported = parseWordbook(
    "文字.json",
    JSON.stringify({
      ...header,
      type: "script",
      entries: [{ id: "a", text: "あ", reading: "a" }],
    }),
  );
  const word = { ...imported.words[0], id: "a" };
  assert.equal(word.meaning, "a");
  assert.equal(spellingTarget(word), "あ");
  assert.equal(supportsDirection(word, "reading"), false);
  assert.equal(
    spellingTarget({
      ...word,
      language: "ko",
      type: "vocabulary",
      text: "학교",
      reading: "학꾜",
    }),
    "학교",
  );
  assert.equal(source("IELTS_Basic")[0].pronunciations?.length, 2);
});
test("退役内置库不显示，保留个人导入和历史，新分级库只添加一次", () => {
  const retired: Book = { ...n5, id: "JapVocabList.N5_zh" },
    custom = { ...n5, id: "custom-own" };
  const next = normalize({
    ...defaults,
    selected: retired.id,
    books: [custom, retired],
    addedBuiltinBooks: [],
  });
  assert.equal(next.books.length, 6);
  assert.equal(next.selected, custom.id);
  const removed = { ...next, books: next.books.filter((b) => b.id !== n5.id) };
  assert.deepEqual(normalize(removed).books, removed.books);
});
