export type Word = {
  id: string;
  text: string;
  meaning: string;
  phone: string;
  source?: string;
  lang?: string;
  initial?: boolean;
  linked?: string[];
};
export type BookGroup = { id: string; name: string; bookIds: string[] };
export type TaskGroup = { members: Book[]; merge: boolean };
export type ScopeBook = Book & { members?: Book[] };
export type Book = {
  id: string;
  name: string;
  cover: string;
  subtitle: string;
  lang: string;
  total: number;
  learned: number;
  tone: number;
};
export type Progress = {
  mastered?: boolean;
  reviewCount?: number;
  learned?: boolean;
  learnedAt?: number;
  reviewedAt?: number;
  learningStage?: number;
};
export type Card = { word: Word; kind: "new" | "review"; stage: number };
export type Result = "correct" | "wrong" | "unknown" | "unanswered";
export const directionLabels = {
  foreign: "词汇 → 中文",
  chinese: "中文 → 词汇",
  spelling: "拼写测试",
};
export type Direction = keyof typeof directionLabels;
export const learningChecks = [
  { id: "both", label: "双向巩固", directions: ["foreign", "chinese"] },
  { id: "chinese", label: "看中文选原词", directions: ["chinese"] },
  { id: "foreign", label: "看原词选中文", directions: ["foreign"] },
  { id: "spelling", label: "拼写测试", directions: ["spelling"] },
] as const;
export type LearningCheck = (typeof learningChecks)[number]["id"];
export function normalizeChecks(value: unknown): LearningCheck[] {
  if (!Array.isArray(value)) return ["both"];
  const checks = learningChecks
    .map(({ id }) => id)
    .filter((id) => value.includes(id));
  return value.length && !checks.length ? ["both"] : checks;
}
export function checkDirections(checks?: LearningCheck[]): Direction[] {
  // Each selected check contributes its own attempts, including overlaps.
  return learningChecks
    .filter(({ id }) => (checks ?? ["both"]).includes(id))
    .flatMap<Direction>(({ directions }) => directions);
}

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
export type Answer = {
  word: Word;
  direction: Direction;
  result: Result;
  choice: string;
  correct: string;
  ms: number;
};
export type Question = { word: Word; direction: Direction; blanks?: number[] };
export type ChoiceOffer = { wordId: string; turn: number; options: string[] };
export type Session = {
  group?: TaskGroup;
  checks?: LearningCheck[];
  offers?: Partial<Record<Direction, ChoiceOffer>>;
  excluded?: string[];
  id: string;
  bookId: string;
  bookName: string;
  mode: "learn" | "test";
  phase: "learn" | "quiz" | "done";
  started: number;
  newCount: number;
  reviewCount: number;
  queue: Card[];
  all: Card[];
  questions: Question[];
  answers: Answer[];
  scope: string;
  order: string;
  direction: Direction;
  completed: string[];
};
export type RecordItem = {
  group?: TaskGroup;
  checks?: LearningCheck[];
  id: string;
  bookId: string;
  bookName: string;
  mode: "learn" | "test";
  started: number;
  ended?: number;
  total: number;
  newCount: number;
  reviewCount: number;
  answers: Answer[];
  status: string;
  scope: string;
  order: string;
  phase?: Session["phase"];
  reason?: string;
  plannedNewCount?: number;
  plannedReviewCount?: number;
  words?: {
    word: Word;
    kind: "new" | "review";
    stage: number;
    completed: boolean;
    excluded?: boolean;
  }[];
};
export function reviewTime(
  word: Word,
  index: number,
  book: Book,
  progress: Record<string, Progress>,
) {
  const p = progress[word.id];
  return p?.reviewedAt ?? p?.learnedAt ?? Date.UTC(2026, 9, 1) + index * 60000;
}
export function isLearned(
  word: Word,
  index: number,
  book: Book,
  progress: Record<string, Progress>,
) {
  return progress[word.id]?.learned ?? word.initial ?? index < book.learned;
}
export function groupBook(group: BookGroup, books: Book[]): ScopeBook {
  const lookup = new Map(books.map((b) => [b.id, b]));
  const members = group.bookIds.flatMap((id) => lookup.get(id) ?? []);
  return {
    id: group.id,
    name: group.name,
    cover: String(members.length),
    subtitle: "分组",
    lang: "分组",
    total: members.reduce((n, b) => n + b.total, 0),
    learned: 0,
    tone: 0,
    members,
  };
}

export function groupWords(book: Book, words: Word[]) {
  return words.map((word, index) => ({
    ...word,
    source: book.id,
    // Older imports labelled Hangul books as English. Keep their saved metadata intact.
    lang: /\p{Script=Hangul}/u.test(word.text) ? "韩语" : book.lang,
    initial: index < book.learned,
  }));
}
export function duplicateKey(word: Word) {
  const normalize = (value: string) =>
    value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  return JSON.stringify([normalize(word.text), normalize(word.meaning)]);
}
export function linkedIds(word: Word) {
  return word.linked ?? [word.id];
}
function mergeTestWords(words: Word[]) {
  const seen = new Map<string, Word>();
  for (const word of words) {
    const key = duplicateKey(word);
    const first = seen.get(key);
    if (!first) seen.set(key, { ...word });
    else (first.linked ??= [first.id]).push(word.id);
  }
  return Array.from(seen.values());
}
function learningCandidates(
  book: Book,
  words: Word[],
  progress: Record<string, Progress>,
  scope?: TaskGroup,
) {
  const groups = new Map<
    string,
    {
      card: Card;
      learned: boolean;
      mastered: boolean;
      time: number;
      ids: string[];
    }
  >();
  const seenIds = new Set<string>();
  words.forEach((word, index) => {
    if (seenIds.has(word.id)) return;
    seenIds.add(word.id);
    // Match written form and meaning. Homophones and distinct meanings remain separate.
    const key = (scope && !scope.merge ? word.source : "") + duplicateKey(word);
    const learned = isLearned(word, index, book, progress);
    const mastered = Boolean(progress[word.id]?.mastered);
    const stage = progress[word.id]?.learningStage ?? 0;
    const time = reviewTime(word, index, book, progress);
    const entry = groups.get(key);
    const card: Card = { word, kind: learned ? "review" : "new", stage };
    if (!entry) {
      groups.set(key, { card, learned, mastered, time, ids: [word.id] });
      return;
    }
    entry.ids.push(word.id);
    if (
      (learned && (!entry.learned || time > entry.time)) ||
      (!learned && !entry.learned && stage > entry.card.stage)
    ) {
      entry.card = card;
      entry.time = time;
    }
    entry.learned ||= learned;
    entry.mastered ||= mastered;
  });
  const candidates = [...groups.values()].filter((entry) => !entry.mastered);
  if (scope?.merge) {
    for (const entry of candidates)
      if (entry.ids.length > 1)
        entry.card.word = { ...entry.card.word, linked: entry.ids };
  }
  return candidates;
}
export function createSession(
  book: Book,
  words: Word[],
  progress: Record<string, Progress>,
  mode: "learn" | "test",
  fresh: number,
  old: number,
  scope: string,
  order: string,
  direction: Direction,
  checks?: LearningCheck[],
  group?: TaskGroup,
): Session {
  const now = Date.now();
  const candidates =
    mode === "learn" ? learningCandidates(book, words, progress, group) : [];
  const freshCards = candidates
    .filter((entry) => !entry.learned)
    .map((entry) => entry.card);
  const selectedFresh =
    mode === "learn" && order === "乱序学习" && fresh > 0
      ? shuffle(freshCards)
      : freshCards;
  const reviews = candidates
    .filter((entry) => entry.learned)
    .toSorted((a, b) => a.time - b.time)
    .map((entry) => entry.card);
  const all: Card[] =
    mode === "learn"
      ? [...selectedFresh.slice(0, fresh), ...reviews.slice(0, old)]
      : [];
  let testWords =
    mode === "test" && scope === "已学词汇"
      ? words.filter((w, i) => isLearned(w, i, book, progress))
      : words;
  if (mode === "test" && group?.merge) testWords = mergeTestWords(testWords);
  const ordered =
    mode === "test" && order === "乱序测试" ? shuffle(testWords) : testWords;
  return prepareQuestion({
    ...(group ? { group } : {}),
    ...(mode === "learn" ? { checks: normalizeChecks(checks) } : {}),
    id: crypto.randomUUID(),
    bookId: book.id,
    bookName: book.name,
    mode,
    phase: mode === "learn" ? "learn" : "quiz",
    started: now,
    newCount: all.filter((x) => x.kind === "new").length,
    reviewCount: all.filter((x) => x.kind === "review").length,
    queue: all,
    all,
    questions:
      mode === "test" ? ordered.map((word) => ({ word, direction })) : [],
    answers: [],
    scope,
    order,
    direction,
    completed: [],
  });
}

// Persist only the current mask. Switching direction or resuming keeps it stable.
export function prepareQuestion(s: Session): Session {
  const q = s.questions[0];
  if (
    !q ||
    (s.mode === "test" ? s.direction : q.direction) !== "spelling" ||
    q.blanks
  )
    return s;
  return {
    ...s,
    questions: [
      { ...q, blanks: spellingBlanks(q.word.text) },
      ...s.questions.slice(1),
    ],
  };
}
function startChecks(s: Session): Session {
  const directions = checkDirections(s.checks);
  const questions = s.all
    .filter((c) => !s.excluded?.includes(c.word.id))
    .flatMap(({ word }) =>
      directions.map((direction) => ({ word, direction })),
    );
  return prepareQuestion({
    ...s,
    questions,
    phase: questions.length ? "quiz" : "done",
  });
}
export function rateCard(
  s: Session,
  rating: number,
): { session: Session; completed?: Card } {
  if (s.phase !== "learn" || !s.queue.length) return { session: s };
  const [card, ...rest] = s.queue;
  let done = false,
    delay = 0,
    stage = card.stage;
  if (card.kind === "review" && stage === 0) {
    if (rating === 0) {
      stage = 1;
      delay = 10;
    } else done = true;
  } else if (rating === 3) done = true;
  else if (rating === 2) {
    if (stage === 2) done = true;
    else {
      stage = 2;
      delay = 5;
    }
  } else if (rating === 1) delay = 8;
  else {
    stage = 1;
    delay = 5;
  }
  const queue = [...rest];
  if (!done) queue.splice(Math.min(delay, queue.length), 0, { ...card, stage });
  const next = {
    ...s,
    queue,
    completed: done ? [...s.completed, card.word.id] : s.completed,
  };
  return {
    session: queue.length ? next : startChecks(next),
    completed: done ? card : undefined,
  };
}
/** Remove future appearances in a learning task, keeping its original plan and completed work. */
export function excludeMasteredWord(s: Session, wordId: string): Session {
  if (
    s.mode !== "learn" ||
    s.phase === "done" ||
    !s.all.some((c) => c.word.id === wordId)
  )
    return s;
  const excluded = [...new Set([...(s.excluded || []), wordId])];
  const queue = s.queue.filter((c) => c.word.id !== wordId);
  const questions = s.questions.filter((q) => q.word.id !== wordId);
  const next = { ...s, excluded, queue, questions };
  if (s.phase === "learn" && !queue.length) return startChecks(next);
  if (s.phase === "quiz" && !questions.length)
    return { ...next, phase: "done" };
  return prepareQuestion(next);
}
/** Legacy progress can recover only reviews with an identifiable completed word. */
export function reviewCountFor(
  wordId: string,
  progress: Record<string, Progress>,
  records: RecordItem[],
  session: Session | null = null,
) {
  if (progress[wordId]?.reviewCount !== undefined)
    return progress[wordId].reviewCount!;
  const tasks = new Set(
    records
      .filter(
        (r) =>
          r.mode === "learn" &&
          !r.group && // Group sessions always persist explicit counts. Resets retain their reports.
          r.words?.some(
            (c) => c.word.id === wordId && c.kind === "review" && c.completed,
          ),
      )
      .map((r) => r.id),
  );
  if (
    session?.mode === "learn" &&
    session.completed.includes(wordId) &&
    session.all.some((c) => c.word.id === wordId && c.kind === "review")
  )
    tasks.add(session.id);
  return tasks.size;
}
export function bookReviewCount(
  bookId: string,
  progress: Record<string, Progress>,
  records: RecordItem[],
  session: Session | null = null,
) {
  const ids = new Set(
    Object.keys(progress).filter((id) => id.startsWith(bookId + ":")),
  );
  for (const record of records) {
    if (record.bookId === bookId && record.mode === "learn")
      for (const card of record.words || [])
        if (card.kind === "review" && card.completed) ids.add(card.word.id);
  }
  if (session?.bookId === bookId && session.mode === "learn")
    for (const card of session.all)
      if (card.kind === "review" && session.completed.includes(card.word.id))
        ids.add(card.word.id);
  return [...ids].reduce(
    (sum, id) => sum + reviewCountFor(id, progress, records, session),
    0,
  );
}
export function answerQuestion(s: Session, answer: Answer): Session {
  if (s.phase !== "quiz" || !s.questions.length) return s;
  const [q, ...rest] = s.questions;
  if (q.word.id !== answer.word.id) return s;
  const questions =
    s.mode === "learn" && answer.result !== "correct"
      ? [...rest, { word: q.word, direction: q.direction }]
      : rest;
  return prepareQuestion({
    ...s,
    offers: undefined,
    questions,
    answers: [...s.answers, answer],
    phase: questions.length === 0 ? "done" : s.phase,
  });
}
export function finishRecord(s: Session): RecordItem {
  const base =
    s.mode === "learn"
      ? s.all.map((c) => c.word)
      : s.questions.map((q) => q.word);
  const answered = new Set(s.answers.map((a) => a.word.id));
  const missing =
    s.mode === "test"
      ? base
          .filter((w) => !answered.has(w.id))
          .map((word) => ({
            word,
            direction: s.direction,
            result: "unanswered" as const,
            choice: "—",
            correct: s.direction === "foreign" ? word.meaning : word.text,
            ms: 0,
          }))
      : [];
  return {
    ...(s.group ? { group: s.group } : {}),
    ...(s.mode === "learn" ? { checks: s.checks ?? ["both" as const] } : {}),
    id: s.id,
    bookId: s.bookId,
    bookName: s.bookName,
    mode: s.mode,
    started: s.started,
    ended: Date.now(),
    total:
      s.mode === "learn" ? s.all.length : s.answers.length + missing.length,
    newCount: s.all.filter(
      (card) => card.kind === "new" && s.completed.includes(card.word.id),
    ).length,
    reviewCount: s.all.filter(
      (card) => card.kind === "review" && s.completed.includes(card.word.id),
    ).length,
    plannedNewCount: s.newCount,
    plannedReviewCount: s.reviewCount,
    phase: s.phase,
    words: s.all.map((card) => ({
      ...card,
      ...(s.excluded?.includes(card.word.id) ? { excluded: true } : {}),
      stage:
        s.queue.find((item) => item.word.id === card.word.id)?.stage ??
        card.stage,
      completed: s.completed.includes(card.word.id),
    })),
    answers: [...s.answers, ...missing],
    status: s.phase === "done" ? "已完成" : "提前结束",
    scope: s.scope,
    order: s.order,
  };
}
export function stopRecord(session: Session, reason: string): RecordItem {
  return { ...finishRecord(session), status: "已中止", reason };
}
function shuffle<T>(items: readonly T[], random = Math.random): T[] {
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
