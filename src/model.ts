export type Word = { id: string; text: string; meaning: string; phone: string };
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
export type Direction = "foreign" | "chinese";
export type Answer = {
  word: Word;
  direction: Direction;
  result: Result;
  choice: string;
  correct: string;
  ms: number;
};
export type Question = { word: Word; direction: Direction };
export type Session = {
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
  return progress[word.id]?.learned ?? index < book.learned;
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
): Session {
  const now = Date.now();
  const known = words.filter((w, i) => isLearned(w, i, book, progress));
  const freshWords = words.filter(
    (w, i) => !progress[w.id]?.mastered && !isLearned(w, i, book, progress),
  );
  const reviews = known
    .filter((w) => !progress[w.id]?.mastered)
    .toSorted(
      (a, b) =>
        reviewTime(a, words.indexOf(a), book, progress) -
        reviewTime(b, words.indexOf(b), book, progress),
    );
  const all: Card[] =
    mode === "learn"
      ? [
          ...freshWords.slice(0, fresh).map((word) => ({
            word,
            kind: "new" as const,
            stage: progress[word.id]?.learningStage ?? 0,
          })),
          ...reviews.slice(0, old).map((word) => ({
            word,
            kind: "review" as const,
            stage: progress[word.id]?.learningStage ?? 0,
          })),
        ]
      : [];
  const testWords = scope === "已学词汇" ? known : words;
  const ordered =
    order === "乱序测试"
      ? testWords
          .map((word) => ({ word, rank: Math.random() }))
          .toSorted((a, b) => a.rank - b.rank)
          .map((x) => x.word)
      : testWords;
  return {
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
  };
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
  if (queue.length === 0) {
    next.phase = "quiz";
    next.questions = s.all
      .filter((c) => !s.excluded?.includes(c.word.id))
      .flatMap((c) => [
        { word: c.word, direction: "foreign" as const },
        { word: c.word, direction: "chinese" as const },
      ]);
  }
  return { session: next, completed: done ? card : undefined };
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
  let questions = s.questions.filter((q) => q.word.id !== wordId);
  let phase: Session["phase"] = s.phase;
  if (phase === "learn" && !queue.length) {
    phase = "quiz";
    questions = s.all
      .filter((c) => !excluded.includes(c.word.id))
      .flatMap((c) => [
        { word: c.word, direction: "foreign" as const },
        { word: c.word, direction: "chinese" as const },
      ]);
  }
  if (phase === "quiz" && !questions.length) phase = "done";
  return { ...s, excluded, queue, questions, phase };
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
    s.mode === "learn" && answer.result !== "correct" ? [...rest, q] : rest;
  return {
    ...s,
    questions,
    answers: [...s.answers, answer],
    phase: questions.length === 0 ? "done" : s.phase,
  };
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
export function choicesFor(q: Question, words: Word[]): string[] {
  const get = (w: Word) => (q.direction === "foreign" ? w.meaning : w.text);
  const right = get(q.word);
  const values = [...new Set(words.map(get).filter((x) => x !== right))].slice(
    (q.word.text.length * 7) % Math.max(1, words.length - 4),
  );
  const choices = [right, ...values.slice(0, 2)];
  while (choices.length < 3) choices.push(`选项 ${choices.length + 1}`);
  const shift = q.word.text.length % 3;
  return [...choices.slice(shift), ...choices.slice(0, shift)];
}
