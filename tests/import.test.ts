import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseWordbook } from "../src/wordbook-import.ts";

test("仅接收非空 JSON 词条数组，任一条不合格则整份失败", () => {
  assert.throws(() => parseWordbook("words.txt", "[]"), /文件类型/);
  assert.throws(() => parseWordbook("words.json", "["), /JSON 格式/);
  for (const value of [{}, [], [null], ["word"]])
    assert.throws(() => parseWordbook("words.json", JSON.stringify(value)));
  assert.throws(
    () =>
      parseWordbook(
        "words.json",
        JSON.stringify([
          { text: "one", meaning: "一" },
          { text: "two", meaning: " " },
        ]),
      ),
    /第 2 条.*meaning/,
  );
  assert.throws(
    () =>
      parseWordbook(
        "words.json",
        JSON.stringify([{ name: "one", trans: "一" }]),
      ),
    /trans/,
  );
  assert.throws(
    () =>
      parseWordbook("words.json", JSON.stringify([{ name: "one", trans: [] }])),
    /缺少释义/,
  );
  assert.throws(
    () =>
      parseWordbook(
        "words.json",
        JSON.stringify([{ text: "one", meaning: "一", phone: 5 }]),
      ),
    /phone/,
  );
  assert.throws(
    () =>
      parseWordbook(
        "words.json",
        JSON.stringify([
          { name: "one", trans: ["一"], ukphone: "one", usphone: 5 },
        ]),
      ),
    /usphone/,
  );
});
test("两种现有格式转换为词条，不继承输入中的 ID、进度或记录", () => {
  const parsed = parseWordbook(
    "城市.JSON",
    "\uFEFF" +
      JSON.stringify([
        {
          id: "old:4",
          text: " city ",
          meaning: " 城市 ",
          learned: true,
          records: [1],
        },
      ]),
  );
  assert.deepEqual(parsed, {
    name: "城市",
    lang: "英语",
    words: [{ text: "city", meaning: "城市", phone: "" }],
  });
  assert.deepEqual(
    parseWordbook(
      "假名.json",
      JSON.stringify([{ name: "aiueo", notation: "あいうえお", trans: [] }]),
    ).words,
    [{ text: "あいうえお", meaning: "aiueo", phone: "aiueo" }],
  );
});
test("两种格式的韩文词库均可参与同语种筛选", () => {
  for (const entry of [
    { text: "학생", meaning: "学生" },
    { name: "hakgyo", notation: "학교", trans: ["学校"] },
  ]) {
    assert.equal(
      parseWordbook("韩语.json", JSON.stringify([entry])).lang,
      "韩语",
    );
  }
});
test("兼容有效项目词表，源文件中的空释义或无效释义仍须拒绝", () => {
  const source = path.resolve(import.meta.dirname, "../words-list");
  const invalid: Record<string, number> = {
    "Daliy_Words.json": 2641,
    "IELTS_Listen_Basic.json": 1104,
    "JapVocabList.N1_zh.json": 2511,
  };
  for (const lang of ["en", "jp"])
    for (const name of fs
      .readdirSync(path.join(source, lang))
      .filter((name) => name.endsWith(".json"))) {
      const raw = fs.readFileSync(path.join(source, lang, name), "utf8");
      if (invalid[name]) {
        assert.throws(
          () => parseWordbook(name, raw),
          new RegExp(`第 ${invalid[name]} 条.*trans`),
        );
        continue;
      }
      const result = parseWordbook(name, raw);
      assert.equal(result.words.length, JSON.parse(raw).length, name);
      assert.equal(result.lang, lang === "en" ? "英语" : "日语", name);
    }
});
