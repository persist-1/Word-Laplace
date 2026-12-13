import type { Word } from "./model";
import {
  parseV2,
  languageName,
  toWord,
  WordbookImportError,
  type BookType,
} from "./vocabulary/schema.ts";
export { WordbookImportError };

export type ImportedWordbook = {
  name: string;
  lang: string;
  language?: string;
  type?: BookType;
  words: (Omit<Word, "id"> & { id?: string })[];
};
export function parseWordbook(
  fileName: string,
  content: string,
): ImportedWordbook {
  if (!/\.json$/i.test(fileName))
    throw new WordbookImportError("文件类型不支持，请选择 .json 词库文件");
  let value: unknown;
  try {
    value = JSON.parse(content.replace(/^\uFEFF/, ""));
  } catch {
    throw new WordbookImportError("JSON 格式错误，请检查括号、引号和逗号");
  }
  if (!Array.isArray(value)) {
    const book = parseV2(value),
      lang = languageName(book.language);
    return {
      name: book.name,
      lang,
      language: book.language,
      type: book.type,
      words: book.entries.map((entry) =>
        toWord(entry, book.language, book.type, lang),
      ),
    };
  }
  if (!value.length)
    throw new WordbookImportError("词库必须是包含至少一个词条的 JSON 数组");
  const native =
    value[0] &&
    typeof value[0] === "object" &&
    ("text" in value[0] || "meaning" in value[0]);
  let japanese = false;
  const words = value.map((entry: unknown, index: number) => {
    const fail = (reason: string): never => {
      throw new WordbookImportError(`第 ${index + 1} 条：${reason}`);
    };
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      return fail("词条必须是对象");
    const item = entry as Record<string, unknown>;
    const labels: Record<string, string> = {
      text: "词汇（text）",
      meaning: "释义（meaning）",
      name: "词汇／读音（name）",
      phone: "音标（phone）",
      ukphone: "英式音标（ukphone）",
      usphone: "美式音标（usphone）",
      notation: "日文写法（notation）",
    };
    function required(key: string) {
      const text = item[key];
      return typeof text === "string" && text.trim()
        ? text.trim()
        : fail(`${labels[key]}不能为空，且必须是文字`);
    }
    function optional(key: string) {
      const text = item[key];
      return text === undefined
        ? ""
        : typeof text === "string"
          ? text.trim()
          : fail(`${labels[key]}必须是文字`);
    }
    if (native) {
      const text = required("text"),
        meaning = required("meaning");
      japanese ||= /[\u3040-\u30ff\u3400-\u9fff]/u.test(text);
      return { text, meaning, phone: optional("phone") };
    }
    const name = required("name"),
      notation = optional("notation");
    if (!Array.isArray(item.trans)) return fail("trans 必须是释义文字数组");
    if (item.trans.some((text) => typeof text !== "string" || !text.trim()))
      return fail("trans 中的释义必须是非空文字");
    if (!item.trans.length && !notation)
      return fail("缺少释义，trans 不能为空");
    japanese ||=
      Boolean(notation) || /[\u3040-\u30ff\u3400-\u9fff]/u.test(name);
    const ukphone = optional("ukphone"),
      usphone = optional("usphone");
    return {
      text: notation || name,
      meaning: item.trans.map((text) => text.trim()).join("；") || name,
      phone: ukphone || usphone || (notation ? name : ""),
    };
  });
  return {
    name: fileName.replace(/\.json$/i, "").trim() || "导入词库",
    lang: words.some(({ text }) => /\p{Script=Hangul}/u.test(text))
      ? "韩语"
      : japanese
        ? "日语"
        : "英语",
    words,
  };
}
