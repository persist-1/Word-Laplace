import {
  clue,
  readingContext,
  supportsDirection,
  spellingTarget,
} from "./vocabulary/language.ts";
import { shuffle, spellingBlanks } from "./quiz.ts";
import type { EntryFields, BookType } from "./vocabulary/schema.ts";
export type Word = EntryFields & {
  language?: string;
  type?: BookType;
  multipleReadings?: boolean;
  otherReadings?: string[];
  id: string;
  text: string;
  meaning: string;
  phone: string;
  accentCleared?: boolean;
  source?: string;
  lang?: string;
  initial?: boolean;
  linked?: string[];
};
export type BookGroup = { id: string; name: string; bookIds: string[] };
export type TaskGroup = { members: Book[]; merge: boolean };
export type ScopeBook = Book & { members?: Book[] };
export type Book = {
  language?: string;
  type?: string;
  hasReadings?: boolean;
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
  reading: "原词 → 读音",
  written: "读音 → 原词",
};
export type Direction = keyof typeof directionLabels;
export const learningChecks = [
  { id: "both", label: "双向巩固", directions: ["foreign", "chinese"] },
  { id: "chinese", label: "看中文选原词", directions: ["chinese"] },
  { id: "foreign", label: "看原词选中文", directions: ["foreign"] },
  { id: "reading", label: "看原词选读音", directions: ["reading"] },
  { id: "written", label: "看读音选原词", directions: ["written"] },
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
function reviewTime(
  word: Word,
  index: number,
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
  return describeGroup(group.id, group.name, members);
}
export function describeGroup(
  id: string,
  name: string,
  members: Book[],
): ScopeBook {
  return {
    id,
    name,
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
    lang: word.language
      ? (word.lang ?? book.lang)
      : /\p{Script=Hangul}/u.test(word.text)
        ? "韩语"
        : book.lang,
    initial: index < book.learned,
  }));
}
export function duplicateKey(word: Word) {
  const normalize = (value: string) =>
    value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  return JSON.stringify([
    word.language ?? word.lang,
    word.type ?? "vocabulary",
    normalize(word.text),
    normalize(word.reading ?? ""),
    (word.meanings ?? [word.meaning]).map(normalize).sort(),
  ]);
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
    const time = reviewTime(word, index, progress);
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
type SessionOptions = { order: string; group?: TaskGroup } & (
  | {
      mode: "learn";
      newCount: number;
      reviewCount: number;
      checks?: LearningCheck[];
    }
  | { mode: "test"; scope: string; direction: Direction }
);

export function testPool(
  book: Book,
  words: Word[],
  progress: Record<string, Progress>,
  scope: string,
  merge: boolean,
) {
  const pool =
    scope === "已学词汇"
      ? words.filter((word, index) => isLearned(word, index, book, progress))
      : words;
  return merge ? mergeTestWords(pool) : pool;
}
export function createSession(
  book: Book,
  words: Word[],
  progress: Record<string, Progress>,
  options: SessionOptions,
): Session {
  const { mode, group, order } = options;
  words = readingContext(words);
  const now = Date.now();
  let all: Card[] = [];
  let questions: Question[] = [];
  if (options.mode === "learn") {
    const candidates = learningCandidates(book, words, progress, group);
    const fresh = candidates
      .filter((entry) => !entry.learned)
      .map((entry) => entry.card);
    const selected =
      order === "乱序学习" && options.newCount > 0 ? shuffle(fresh) : fresh;
    const reviews = candidates
      .filter((entry) => entry.learned)
      .sort((a, b) => a.time - b.time)
      .slice(0, options.reviewCount)
      .map((entry) => entry.card);
    all = [...selected.slice(0, options.newCount), ...reviews];
  } else {
    const pool = testPool(
      book,
      words,
      progress,
      options.scope,
      !!group?.merge,
    ).filter((w) => supportsDirection(w, options.direction));
    const ordered = order === "乱序测试" ? shuffle(pool) : pool;
    questions = ordered.map((word) => ({ word, direction: options.direction }));
  }
  return prepareQuestion({
    ...(group ? { group } : {}),
    ...(options.mode === "learn"
      ? { checks: normalizeChecks(options.checks) }
      : {}),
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
    questions,
    answers: [],
    order,
    scope: options.mode === "test" ? options.scope : "",
    direction: options.mode === "test" ? options.direction : "foreign",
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
      { ...q, blanks: spellingBlanks(spellingTarget(q.word)) },
      ...s.questions.slice(1),
    ],
  };
}
function startChecks(s: Session): Session {
  const directions = checkDirections(s.checks);
  const questions = s.all
    .filter((c) => !s.excluded?.includes(c.word.id))
    .flatMap(({ word }) =>
      directions
        .filter((d) => supportsDirection(word, d))
        .map((direction) => ({ word, direction })),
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
  const stages = new Map(s.queue.map((c) => [c.word.id, c.stage]));
  const completed = new Set(s.completed);
  const excluded = new Set(s.excluded);
  const answered = new Set(s.answers.map((a) => a.word.id));
  const missing =
    s.mode === "test"
      ? s.questions
          .map((q) => q.word)
          .filter((w) => !answered.has(w.id))
          .map((word) => ({
            word,
            direction: s.direction,
            result: "unanswered" as const,
            choice: "—",
            correct: clue(word, s.direction).answer,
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
      (card) => card.kind === "new" && completed.has(card.word.id),
    ).length,
    reviewCount: s.all.filter(
      (card) => card.kind === "review" && completed.has(card.word.id),
    ).length,
    plannedNewCount: s.newCount,
    plannedReviewCount: s.reviewCount,
    phase: s.phase,
    words: s.all.map((card) => ({
      ...card,
      ...(excluded.has(card.word.id) ? { excluded: true } : {}),
      stage: stages.get(card.word.id) ?? card.stage,
      completed: completed.has(card.word.id),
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
