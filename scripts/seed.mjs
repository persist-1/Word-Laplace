import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const source = path.resolve(root, "words-list");
const titles = {
  IELTS_vocabularybible: ["雅思词汇圣经", "IELTS", "VOCABULARY BIBLE"],
  IELTS_Listen_Basic: ["雅思听力基础", "IELTS", "LISTENING"],
  IELTS_Basic: ["雅思核心词汇", "IELTS", "ESSENTIALS"],
  Daliy_Words: ["日常英语", "DAILY", "EVERYDAY ENGLISH"],
  "JapVocabList.N1_zh": ["日语 N1 词汇", "N1", "日本語能力試験"],
  "JapVocabList.N2_zh": ["日语 N2 词汇", "N2", "日本語能力試験"],
  "JapVocabList.N3_zh": ["日语 N3 词汇", "N3", "日本語能力試験"],
  "JapVocabList.N4_zh": ["日语 N4 词汇", "N4", "日本語能力試験"],
  "JapVocabList.N5_zh": ["日语 N5 词汇", "N5", "日本語能力試験"],
  JapaneseKatakana: ["片假名", "カナ", "KATAKANA"],
  JapaneseHiragana: ["平假名", "かな", "HIRAGANA"],
  JapaneseHiragana_Basic: ["平假名基础版", "かな", "HIRAGANA BASIC"],
  JapaneseKatakana_Basic: ["片假名基础版", "カナ", "KATAKANA BASIC"],
};
fs.mkdirSync(path.join(root, "public/data"), { recursive: true });
const books = [];
for (const lang of ["en", "jp"])
  for (const file of fs.readdirSync(path.join(source, lang))) {
    if (!file.endsWith(".json")) continue;
    const id = file.slice(0, -5),
      raw = JSON.parse(fs.readFileSync(path.join(source, lang, file), "utf8"));
    const words = raw.map((w, i) => ({
      id: `${id}:${i}`,
      text: w.notation || w.name,
      meaning: (w.trans || []).join("；") || w.name,
      phone: w.ukphone || w.usphone || w.name || "",
    }));
    const [name, cover, subtitle] = titles[id] || [id, id, "VOCABULARY"];
    books.push({
      id,
      name,
      cover,
      subtitle,
      lang: lang === "en" ? "英语" : "日语",
      total: words.length,
      learned: 0,
      tone: books.length % 6,
    });
    fs.writeFileSync(
      path.join(root, `public/data/${id}.json`),
      JSON.stringify(words),
    );
  }
books.sort((a, b) =>
  [
    "IELTS_Basic",
    "IELTS_vocabularybible",
    "Daliy_Words",
    "IELTS_Listen_Basic",
    "JapVocabList.N5_zh",
    "JapVocabList.N4_zh",
  ].indexOf(a.id) < 0
    ? 1
    : [
        "IELTS_Basic",
        "IELTS_vocabularybible",
        "Daliy_Words",
        "IELTS_Listen_Basic",
        "JapVocabList.N5_zh",
        "JapVocabList.N4_zh",
      ].indexOf(a.id) -
      ([
        "IELTS_Basic",
        "IELTS_vocabularybible",
        "Daliy_Words",
        "IELTS_Listen_Basic",
        "JapVocabList.N5_zh",
        "JapVocabList.N4_zh",
      ].indexOf(b.id) < 0
        ? 99
        : [
            "IELTS_Basic",
            "IELTS_vocabularybible",
            "Daliy_Words",
            "IELTS_Listen_Basic",
            "JapVocabList.N5_zh",
            "JapVocabList.N4_zh",
          ].indexOf(b.id)),
);
fs.writeFileSync(
  path.join(root, "src/books.json"),
  JSON.stringify(books, null, 2),
);
console.log(`Prepared ${books.length} read-only wordbook copies.`);
