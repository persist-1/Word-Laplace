import { accentError } from "./japanese-accent.ts";
import type { Word } from "../model.ts";

export type EntryFields = {
  reading?: string;
  meanings?: string[];
  pronunciations?: { locale: string; system?: string; value: string }[];
  pos?: string[];
  tags?: string[];
  alternatives?: string[];
  examples?: { text: string; reading?: string; translation: string }[];
  ja?: { pitchAccent?: number[]; ruby?: { text: string; reading?: string }[] };
};
export type BookType = "vocabulary" | "script";
export type Entry = EntryFields & { id: string; text: string };
export type Wordbook = {
  schemaVersion: 2;
  id: string;
  name: string;
  language: string;
  translationLanguage: "zh-CN";
  type: BookType;
  level?: string;
  version?: string;
  source?: { name: string; url: string };
  entries: Entry[];
};
export class WordbookImportError extends Error {}
function fail(message: string): never {
  throw new WordbookImportError(message);
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail("需要 JSON 对象");
  return value as Record<string, unknown>;
}
function string(value: unknown, key: string) {
  if (typeof value !== "string" || !value.trim()) fail(key + " 必须是非空文字");
  return value.trim().normalize();
}
function identifier(value: unknown) {
  const id = string(value, "id");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id)) fail("id 含非法字符");
  return id;
}
function list<T>(
  value: unknown,
  key: string,
  parse: (item: unknown) => T,
): T[] {
  if (!Array.isArray(value) || !value.length) fail(key + " 必须是非空数组");
  return value.map(parse);
}
export function parseEntry(
  value: unknown,
  language: string,
  type: BookType,
): Entry {
  const raw = object(value);
  const entry: Entry = {
    id: identifier(raw.id),
    text: string(raw.text, "词汇"),
  };
  if (type === "script" || language === "ja" || raw.reading !== undefined)
    entry.reading = string(raw.reading, "读音");
  if (language === "ja" && type === "vocabulary") {
    if (
      !/^[\p{Script=Hiragana}\p{Script=Katakana}ー・ゝゞヽヾ]+$/u.test(
        entry.reading!.normalize("NFKC"),
      )
    )
      fail("日语读音请填写完整假名");
    if (/[（(][ぁ-ヺー]+[)）]/u.test(entry.text))
      fail("请将括号注音移到读音栏");
  }
  for (const key of ["meanings", "pos", "tags", "alternatives"] as const)
    if (raw[key] !== undefined || (key === "meanings" && type === "vocabulary"))
      entry[key] = [...new Set(list(raw[key], key, (x) => string(x, key)))];
  if (raw.pronunciations !== undefined)
    entry.pronunciations = list(
      raw.pronunciations,
      "pronunciations",
      (item) => {
        const p = object(item);
        return {
          locale: string(p.locale, "locale"),
          value: string(p.value, "value"),
          ...(p.system === undefined
            ? {}
            : { system: string(p.system, "system") }),
        };
      },
    );
  if (raw.examples !== undefined)
    entry.examples = list(raw.examples, "examples", (item) => {
      const ex = object(item);
      return {
        text: string(ex.text, "例句"),
        translation: string(ex.translation, "例句翻译"),
        ...(ex.reading === undefined
          ? {}
          : { reading: string(ex.reading, "例句读音") }),
      };
    });
  if (raw.ja !== undefined) {
    const ja = object(raw.ja);
    entry.ja = {};
    if (ja.pitchAccent !== undefined) {
      if (language !== "ja" || type !== "vocabulary" || !entry.reading)
        fail("声调仅适用于有假名读音的日语词汇");
      entry.ja.pitchAccent = list(ja.pitchAccent, "pitchAccent", (n) =>
        typeof n === "number" && Number.isInteger(n) && n >= 0
          ? n
          : fail("声调应为非负整数"),
      );
      const error = accentError(entry.reading!, entry.ja.pitchAccent);
      if (error) fail(error);
    }
    if (ja.ruby !== undefined) {
      const parts = list(ja.ruby, "ruby", (item) => {
        const p = object(item);
        return {
          text: string(p.text, "ruby.text"),
          ...(p.reading === undefined
            ? {}
            : { reading: string(p.reading, "ruby.reading") }),
        };
      });
      if (
        parts.map((p) => p.text).join("") !== entry.text ||
        parts.map((p) => p.reading ?? p.text).join("") !== entry.reading
      )
        fail("分段注音与写法或读音不一致");
      entry.ja.ruby = parts;
    }
  }
  return entry;
}
export function parseV2(input: unknown): Wordbook {
  const value = object(input);
  if (value.schemaVersion !== 2) fail("请使用 schemaVersion 为 2 的词库");
  const type = value.type;
  if (type !== "script" && type !== "vocabulary")
    fail("type 应为 vocabulary 或 script");
  const language = string(value.language, "language");
  try {
    Intl.getCanonicalLocales(language);
  } catch {
    fail("无效语言代码");
  }
  if (!/^[a-z]{2,3}(-[a-zA-Z0-9]+)*$/.test(language) || language === "jp")
    fail("请填写语言代码，如 ja、en、ko");
  if (value.translationLanguage !== "zh-CN") fail("释义语言应为 zh-CN");
  const book: Wordbook = {
    schemaVersion: 2,
    id: identifier(value.id),
    name: string(value.name, "词库名"),
    language,
    type,
    translationLanguage: "zh-CN",
    entries: [],
  };
  if (value.source !== undefined) {
    const src = object(value.source);
    book.source = {
      name: string(src.name, "来源"),
      url: string(src.url, "来源地址"),
    };
  }
  for (const key of ["level", "version"] as const)
    if (value[key] !== undefined) book[key] = string(value[key], key);
  const ids = new Set<string>();
  const items = list(value.entries, "entries", (item) => item);
  for (const [index, item] of items.entries()) {
    try {
      const entry = parseEntry(item, language, type);
      if (ids.has(entry.id)) fail("重复 ID " + entry.id);
      ids.add(entry.id);
      book.entries.push(entry);
    } catch (e) {
      if (e instanceof WordbookImportError)
        fail("第 " + (index + 1) + " 条：" + e.message);
      throw e;
    }
  }
  return book;
}
export function languageName(code: string) {
  return (
    new Intl.DisplayNames(["zh-CN"], { type: "language" }).of(code) ?? code
  );
}
// Runtime projections keep the full structured entry and a compact display label.
export function toWord(
  entry: Entry,
  language: string,
  type: BookType,
  lang = languageName(language),
): Word {
  return {
    ...entry,
    language,
    lang,
    type,
    meaning: type === "script" ? entry.reading! : entry.meanings!.join("；"),
    phone:
      entry.pronunciations?.find((p) => p.locale === "en-GB")?.value ??
      entry.pronunciations?.[0]?.value ??
      "",
  };
}
export function editedWord(
  word: Word,
  language: string,
  type: BookType,
  accentInput?: string,
): Word {
  const editingAccent =
    language === "ja" && type === "vocabulary" && accentInput !== undefined;
  const draft = accentInput?.normalize("NFKC").trim();
  if (editingAccent && draft && !/^\d+(?:[、,\s]+\d+)*$/.test(draft))
    fail("声调请填写数字，多种调型用逗号分隔");
  const ja = editingAccent
    ? draft
      ? { ...word.ja, pitchAccent: draft.split(/[、,\s]+/).map(Number) }
      : word.ja?.ruby
        ? { ruby: word.ja.ruby }
        : undefined
    : word.ja;
  const id = word.id.slice(word.id.indexOf(":") + 1);
  const pronunciations = word.pronunciations?.map((p) => ({ ...p })) ?? [];
  const primary =
    pronunciations.find((p) => p.locale === "en-GB") ?? pronunciations[0];
  if (primary) primary.value = word.phone.trim();
  else if (word.phone.trim())
    pronunciations.push({ locale: language, value: word.phone.trim() });
  const sounds = pronunciations.filter((p) => p.value);
  const entry = parseEntry(
    {
      ...word,
      ja,
      id,
      reading: word.reading?.trim() || undefined,
      meanings: type === "script" ? undefined : word.meaning.split("；"),
      pronunciations: sounds.length ? sounds : undefined,
    },
    language,
    type,
  );
  return {
    ...toWord(entry, language, type),
    id: word.id,
    ...(!ja?.pitchAccent && (word.accentCleared || word.ja?.pitchAccent)
      ? { accentCleared: true }
      : {}),
  };
}
