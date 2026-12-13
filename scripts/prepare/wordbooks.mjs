import fs from "node:fs";
import path from "node:path";
import { languageName, parseV2, toWord } from "../../src/vocabulary/schema.ts";
const root = path.resolve(import.meta.dirname, "../..");
const source = path.join(root, "words-list");
const out = path.join(root, "public/data");
const catalog = path.join(root, "src/books.json");
const validate = process.argv.includes("--validate");
const files = process.argv.slice(2).filter((arg) => arg !== "--validate");
const targets = files.length
  ? files
  : fs
      .readdirSync(source, { recursive: true })
      .filter((f) => f.endsWith(".json"))
      .map((f) => path.join(source, f));
const seen = new Set();
const art = {
  IELTS_Basic: ["IELTS", "ESSENTIALS"],
  IELTS_Listen_Basic: ["IELTS", "LISTENING"],
  Daliy_Words: ["DAILY", "EVERYDAY ENGLISH"],
};
const order = [
  ...Object.keys(art),
  "ja-jlpt-n5",
  "ja-jlpt-n4",
  "ja-jlpt-n3",
  "ja-jlpt-n2",
  "ja-jlpt-n1",
];
const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
const output = [];
for (const file of targets) {
  try {
    const book = parseV2(
      JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")),
    );
    const { id, name, language, type, entries, level } = book;
    if (!files.length && /^(custom-|group-)/.test(id))
      throw Error("内置库请避开 custom- 和 group- 前缀");
    if (
      !files.length &&
      path.resolve(file) !== path.join(source, language, id + ".json")
    )
      throw Error("文件路径应为 words-list/" + language + "/" + id + ".json");
    if (seen.has(id.toLowerCase())) throw Error("重复词库 ID " + id);
    seen.add(id.toLowerCase());
    const lang = languageName(language);
    const words = entries.map((e) => ({
      ...toWord(e, language, type, lang),
      id: id + ":" + e.id,
    }));
    const unique = new Set(),
      forms = new Set(),
      warnings = [];
    for (const { id: wordId, text, reading, meanings } of words) {
      forms.add(text);
      const key = JSON.stringify([text, reading, meanings]);
      if (unique.has(key)) warnings.push(wordId + " 完全重复");
      unique.add(key);
      if (
        type === "vocabulary" &&
        meanings.every((m) => !/\p{Script=Han}/u.test(m))
      )
        warnings.push(wordId + " 请核对中文释义");
      if (language === "ja" && /[\/／]/.test(text))
        warnings.push(wordId + " 请核对多写法");
    }
    console.log(
      id,
      words.length + " 条",
      words.length - forms.size + " 个同形附加条目",
      warnings.length + " 条警告",
    );
    if (warnings.length && validate) console.warn(warnings.join("\n"));
    const [cover, subtitle] = art[id] ?? [
      level ?? (language === "ja" ? "あ" : language === "ko" ? "가" : "Aa"),
      language === "ja" && level ? "日本語能力試験" : "VOCABULARY",
    ];
    output.push({
      meta: {
        id,
        name,
        language,
        lang,
        type,
        hasReadings: words.some((w) => !!w.reading),
        cover,
        subtitle,
        total: words.length,
        learned: 0,
      },
      words,
    });
  } catch (e) {
    console.error(file, e.message);
    process.exitCode = 1;
  }
}
if (!output.length) process.exitCode = 1;
if (!validate && !process.exitCode) {
  if (files.length) throw Error("Use --validate for individual files");
  const previous = fs.existsSync(catalog)
    ? JSON.parse(fs.readFileSync(catalog, "utf8"))
    : [];
  fs.mkdirSync(out, { recursive: true });
  output.sort((a, b) => rank(a.meta.id) - rank(b.meta.id));
  for (const { meta, words } of output)
    fs.writeFileSync(path.join(out, meta.id + ".json"), JSON.stringify(words));
  // Remove only retired generated copies listed in the previous built-in catalog.
  for (const { id } of previous)
    if (/^[\w.-]+$/.test(id) && !seen.has(id.toLowerCase()))
      fs.rmSync(path.join(out, id + ".json"), { force: true });
  fs.writeFileSync(
    catalog,
    JSON.stringify(
      output.map(({ meta }, i) => ({ ...meta, tone: i % 6 })),
      null,
      2,
    ) + "\n",
  );
}
