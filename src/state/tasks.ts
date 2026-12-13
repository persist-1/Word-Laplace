import { clue } from "../vocabulary/language.ts";
import { acceptsSpelling, offeredChoices } from "../quiz.ts";
import type { State } from "./snapshot.ts";
import {
  type Answer,
  type Session,
  type RecordItem,
  answerQuestion,
  rateCard,
  linkedIds,
  excludeMasteredWord,
  reviewCountFor,
  finishRecord,
  stopRecord,
} from "../model.ts";

function recordTask(
  state: State,
  session: Session | null,
  record: RecordItem,
): State {
  return {
    ...state,
    session,
    records: [record, ...state.records.filter((r) => r.id !== record.id)],
  };
}

// All paths that finish naturally publish the same record once.
function advance(state: State, session: Session): State {
  return session.phase === "done"
    ? recordTask(state, session, finishRecord(session))
    : { ...state, session };
}

export function settleActive(current: State, reason?: string): State {
  const session = current.session;
  if (!session || session.phase === "done")
    return { ...current, session: null };
  const record = reason ? stopRecord(session, reason) : finishRecord(session);
  const progress =
    session.mode === "learn" && session.queue.length
      ? { ...current.progress }
      : current.progress;
  if (session.mode === "learn")
    for (const card of session.queue)
      for (const id of linkedIds(card.word))
        progress[id] = { ...progress[id], learningStage: card.stage };
  return recordTask(
    { ...current, progress },
    reason ? null : { ...session, phase: "done", offers: undefined },
    record,
  );
}

export function endTask(state: State, id: string): State {
  if (
    !state.session ||
    state.session.id !== id ||
    state.session.phase === "done"
  )
    return state;
  return settleActive(state);
}

export function rateWord(
  state: State,
  displayed: Session,
  rating: number,
  now = Date.now(),
): State {
  const current = state.session;
  if (
    !current ||
    current.id !== displayed.id ||
    current.phase !== "learn" ||
    !current.queue.length ||
    current.queue[0].word.id !== displayed.queue[0]?.word.id ||
    current.completed.length !== displayed.completed.length ||
    current.queue[0].stage !== displayed.queue[0]?.stage ||
    !Number.isInteger(rating) ||
    rating < 0 ||
    rating > 3
  )
    return state;
  const result = rateCard(current, rating);
  const completedCard = result.completed;
  const evaluated = current.queue[0];
  const stage = completedCard
    ? 0
    : (result.session.queue.find((item) => item.word.id === evaluated.word.id)
        ?.stage ?? 0);

  const progress = { ...state.progress };
  for (const id of linkedIds(evaluated.word)) {
    const p = { ...progress[id], learningStage: stage };
    if (completedCard) {
      p.learned = true;
      if (
        completedCard.kind === "new" ||
        (id !== evaluated.word.id &&
          !state.progress[id]?.learned &&
          !p.learnedAt)
      )
        p.learnedAt = now;
      if (completedCard.kind === "review") {
        p.reviewedAt = now;
        p.reviewCount =
          reviewCountFor(id, state.progress, state.records, current) + 1;
      }
    }
    progress[id] = p;
  }
  return advance({ ...state, progress }, result.session);
}

export function submitAnswer(
  state: State,
  displayed: Session,
  choice: string,
  index: number,
  ms: number,
) {
  const current = state.session;
  if (
    !current ||
    current.id !== displayed.id ||
    current.phase !== "quiz" ||
    current.answers.length !== displayed.answers.length
  )
    return;
  const direction =
    displayed.mode === "test"
      ? displayed.direction
      : displayed.questions[0]?.direction;
  const q = current.questions[0];
  const shown = offeredChoices(current);
  if (
    !q ||
    !direction ||
    q.word.id !== displayed.questions[0]?.word.id ||
    (current.mode === "test" ? current.direction : q.direction) !== direction ||
    (index === 3
      ? current.mode !== "test"
      : direction === "spelling"
        ? !q.blanks || index !== 0
        : shown?.[index] !== choice)
  )
    return;

  const correct = clue(q.word, direction).answer;
  const matches =
    direction === "spelling"
      ? acceptsSpelling(q.word, choice)
      : choice === correct;
  const result = index === 3 ? "unknown" : matches ? "correct" : "wrong";
  const record: Answer = {
    word: q.word,
    direction,
    result,
    choice: result === "unknown" ? "不知道" : choice,
    correct,
    ms: Math.round(ms),
  };
  return {
    state: advance(state, answerQuestion(current, record)),
    answer: record,
    source: current,
  };
}

export function markMastered(
  current: State,
  id: string,
  mastered: boolean,
): State {
  if (Boolean(current.progress[id]?.mastered) === mastered) return current;
  const card =
    current.session?.mode === "learn" && current.session.phase !== "done"
      ? current.session.all.find((c) => linkedIds(c.word).includes(id))
      : undefined;
  const ids = card ? linkedIds(card.word) : [id];
  const session =
    mastered && current.session
      ? excludeMasteredWord(current.session, card?.word.id ?? id)
      : current.session;
  const next = {
    ...current,
    progress: {
      ...current.progress,
      ...Object.fromEntries(
        ids.map((key) => [key, { ...current.progress[key], mastered }]),
      ),
    },
    session,
  };
  return session && session !== current.session ? advance(next, session) : next;
}
