import type { Word, Question, Direction, Session } from "./model.ts";
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export function characters(text: string) {
  return Array.from(
    segmenter.segment(text.normalize("NFC")),
    (part) => part.segment,
  );
}
export function spellingBlanks(text: string, random = Math.random) {
  const chars = characters(text);
  let positions = chars.flatMap((char, i) =>
    /[\p{L}\p{N}]/u.test(char) ? [i] : [],
  );
  // Symbol-only imports still need a playable question.
  if (!positions.length)
    positions = chars.flatMap((char, i) => (/\S/u.test(char) ? [i] : []));
  return shuffle(positions, random)
    .slice(0, Math.max(1, Math.floor(positions.length / 3)))
    .sort((a, b) => a - b);
}
export function fillSpelling(text: string, blanks: number[], input: string) {
  const chars = characters(text);
  const typed = characters(input);
  blanks.forEach((pos, i) => {
    chars[pos] = typed[i] ?? "_";
  });
  return chars.join("");
}
export function spellingMatches(choice: string, correct: string) {
  return (
    choice.normalize("NFC").toLowerCase() ===
    correct.normalize("NFC").toLowerCase()
  );
}
export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const choiceKey = (value: string) =>
  value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const recentChoiceLimit = 24;
export type ChoicePool = Record<
  Exclude<Direction, "spelling">,
  { prompt: string; label: string; key: string; lang?: string }[]
>;
export function buildChoicePool(words: Word[]): ChoicePool {
  return {
    foreign: words.map((w) => ({
      lang: w.lang,
      prompt: choiceKey(w.text),
      label: w.meaning,
      key: choiceKey(w.meaning),
    })),
    chinese: words.map((w) => ({
      lang: w.lang,
      prompt: choiceKey(w.meaning),
      label: w.text,
      key: choiceKey(w.text),
    })),
  };
}

export function choicesFor(
  q: Question,
  pool: ChoicePool,
  history: readonly string[][],
  random = Math.random,
): string[] {
  if (q.direction === "spelling") return [];
  const foreign = q.direction === "foreign";
  const right = foreign ? q.word.meaning : q.word.text;
  const prompt = choiceKey(foreign ? q.word.text : q.word.meaning);
  const lang = q.word.lang;
  const all = pool[q.direction];
  const candidates = lang
    ? [
        ...all.filter((c) => c.lang === lang),
        ...all.filter((c) => c.lang !== lang),
      ]
    : all;
  // Another entry for the same prompt can have a valid alternative answer.
  const used = new Set(["", choiceKey(right)]);
  for (const candidate of candidates)
    if (candidate.prompt === prompt) used.add(candidate.key);
  const lastSeen = new Map<string, number>();
  history.forEach((offer, i) =>
    offer.forEach((key) => lastSeen.set(key, i + 1)),
  );
  const buckets = Array.from(
    { length: (history.length + 1) * (lang ? 2 : 1) },
    () => [] as string[],
  );
  for (const { key, label, lang: candidateLang } of candidates) {
    if (used.has(key)) continue;
    used.add(key);
    const offset = lang && candidateLang !== lang ? history.length + 1 : 0;
    buckets[offset + (lastSeen.get(key) ?? 0)].push(label);
  }
  const choices = [right];
  // Prefer unseen options; when a small pool runs out, reuse the oldest first.
  for (const bucket of buckets) {
    while (bucket.length && choices.length < 3) {
      const i = Math.floor(random() * bucket.length);
      choices.push(bucket[i]);
      bucket[i] = bucket[bucket.length - 1];
      bucket.pop();
    }
    if (choices.length === 3) break;
  }
  return shuffle(choices, random);
}

export function rememberChoices(
  history: readonly string[][],
  options: string[],
): string[][] {
  return [...history.slice(1 - recentChoiceLimit), options.map(choiceKey)];
}

export function offeredChoices(session: Session): string[] | undefined {
  const question = session.questions[0];
  if (session.phase !== "quiz" || !question) return;
  const direction =
    session.mode === "test" ? session.direction : question.direction;
  const offer = session.offers?.[direction];
  if (
    offer?.wordId === question.word.id &&
    offer.turn === session.answers.length
  )
    return offer.options;
}
