import type { Direction, Word } from "../model.ts";

export function kana(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
}
export function spellingTarget(word: Word) {
  return word.language === "ja" && word.type !== "script" && word.reading
    ? word.reading
    : word.text;
}
export function spellingInput(word: Word, value: string) {
  return word.language === "ja" && word.type !== "script"
    ? kana(value)
    : value.normalize("NFC");
}
export function supportsDirection(word: Word, direction: Direction) {
  if (direction !== "reading" && direction !== "written") return true;
  return (
    !!word.reading &&
    word.type !== "script" &&
    (word.language === "ja"
      ? kana(word.reading) !== kana(word.text)
      : word.reading !== word.text)
  );
}
export function clue(word: Word, direction: Direction) {
  switch (direction) {
    case "foreign":
      return {
        prompt: word.text,
        hint: word.multipleReadings ? word.reading : undefined,
        answer: word.meaning,
      };
    case "chinese":
      return { prompt: word.meaning, hint: undefined, answer: word.text };
    case "reading":
      return { prompt: word.text, hint: word.meaning, answer: word.reading! };
    case "written":
      // Chinese glosses can literally contain the Japanese answer (e.g. 学校).
      return {
        prompt: word.reading!,
        hint:
          senses(word)
            .filter((m) => !m.includes(word.text))
            .join("；") || undefined,
        answer: word.text,
      };
    case "spelling":
      return {
        prompt: word.meaning,
        hint:
          word.language === "ja" && supportsDirection(word, "reading")
            ? word.text
            : undefined,
        answer: spellingTarget(word),
      };
  }
}
export function senses(w: Word) {
  return w.meanings ?? [w.meaning];
}
export function overlap(a: Word, b: Word) {
  return senses(a).some((m) => senses(b).includes(m));
}
// Derive ambiguity from the entire source before a subset is selected for a round.
export function readingContext(words: Word[]) {
  const forms = new Map<string, Word[]>();
  const key = (w: Word) => JSON.stringify([w.language ?? w.lang, w.text]);
  for (const word of words)
    if (word.reading && word.type !== "script") {
      const id = key(word),
        group = forms.get(id);
      if (group) group.push(word);
      else forms.set(id, [word]);
    }
  return words.map((word) => {
    if (!word.reading) return word;
    const peers = forms.get(key(word));
    if (!peers || peers.length < 2) return word;
    const variants = peers.filter((p) => p.reading !== word.reading);
    if (!variants.length) return word;
    const readings = variants
      .filter((p) => overlap(word, p))
      .map((p) => p.reading!);
    return {
      ...word,
      multipleReadings: true,
      otherReadings: [...new Set([...(word.otherReadings ?? []), ...readings])],
    };
  });
}
