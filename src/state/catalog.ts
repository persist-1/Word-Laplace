import type { ImportedWordbook } from "../wordbook-import.ts";
import type { State } from "./snapshot.ts";
import {
  type Book,
  type Word,
  type ScopeBook,
  type BookGroup,
  groupBook,
} from "../model.ts";
import { settleActive } from "./tasks.ts";
export function findScope(s: State, id: string): ScopeBook | undefined {
  const group = s.groups.find((g) => g.id === id);
  return group ? groupBook(group, s.books) : s.books.find((b) => b.id === id);
}
export function usable(s: State, id: string) {
  return (
    s.books.some((b) => b.id === id) ||
    s.groups.some((g) => g.id === id && g.bookIds.length > 0)
  );
}
export function saveGroups(s: State, groups: BookGroup[]) {
  const next = { ...s, groups };
  return usable(next, s.selected)
    ? next
    : { ...next, selected: s.books[0]?.id ?? "" };
}

// Changing the word set invalidates the book's own progress. Historical group
// reports retain their original snapshots, including the interrupted round.
function resetBook(state: State, bookId: string, delta: number): State {
  const base = state.session?.group?.members.some((b) => b.id === bookId)
    ? settleActive(state, "成员词库数据变更")
    : state;
  const choiceHistory = { ...base.choiceHistory };
  delete choiceHistory[bookId];
  for (const group of base.groups)
    if (group.bookIds.includes(bookId)) delete choiceHistory[group.id];
  return {
    ...base,
    choiceHistory,
    books: base.books.map((b) =>
      b.id === bookId ? { ...b, total: b.total + delta, learned: 0 } : b,
    ),
    progress: withoutBook(base.progress, bookId),
    session: base.session?.bookId === bookId ? null : base.session,
    records: base.records.filter((r) => r.bookId !== bookId),
  };
}
function withoutBook<T>(items: Record<string, T>, bookId: string) {
  return Object.fromEntries(
    Object.entries(items).filter(([id]) => !id.startsWith(bookId + ":")),
  );
}
export function deleteBook(state: State, id: string): State {
  if (!state.books.some((b) => b.id === id)) return state;
  const base = resetBook(state, id, 0);
  const extraWords = { ...base.extraWords };
  delete extraWords[id];
  const groups = base.groups.map((g) => ({
    ...g,
    bookIds: g.bookIds.filter((key) => key !== id),
  }));
  return saveGroups(
    {
      ...base,
      extraWords,
      books: base.books.filter((b) => b.id !== id),
      wordChanges: withoutBook(base.wordChanges, id),
      deletedWords: base.deletedWords.filter(
        (key) => !key.startsWith(id + ":"),
      ),
    },
    groups,
  );
}

export function addWord(state: State, id: string, word: Word): State {
  if (!state.books.some((b) => b.id === id) || !word.id.startsWith(id + ":"))
    return state;
  const words = state.extraWords[id] ?? [];
  if (words.some((w) => w.id === word.id)) return state;
  return {
    ...resetBook(state, id, 1),
    extraWords: { ...state.extraWords, [id]: [...words, word] },
  };
}

export function editWord(state: State, id: string, word: Word): State {
  if (!state.books.some((b) => b.id === id) || !word.id.startsWith(id + ":"))
    return state;
  const extra = state.extraWords[id];
  if (!extra?.some((w) => w.id === word.id))
    return { ...state, wordChanges: { ...state.wordChanges, [word.id]: word } };
  const wordChanges = { ...state.wordChanges };
  delete wordChanges[word.id];
  return {
    ...state,
    wordChanges,
    extraWords: {
      ...state.extraWords,
      [id]: extra.map((w) => (w.id === word.id ? word : w)),
    },
  };
}

export function deleteWord(state: State, id: string, wordId: string): State {
  if (
    !state.books.some((b) => b.id === id && b.total > 0) ||
    !wordId.startsWith(id + ":") ||
    state.deletedWords.includes(wordId)
  )
    return state;
  const extra = state.extraWords[id] ?? [];
  const isExtra = extra.some((w) => w.id === wordId);
  if (
    !isExtra &&
    (id.startsWith("custom-") || wordId.startsWith(id + ":extra-"))
  )
    return state;
  const wordChanges = { ...state.wordChanges };
  delete wordChanges[wordId];
  const base = resetBook(state, id, -1);
  return isExtra
    ? {
        ...base,
        wordChanges,
        extraWords: {
          ...state.extraWords,
          [id]: extra.filter((w) => w.id !== wordId),
        },
      }
    : { ...base, wordChanges, deletedWords: [...state.deletedWords, wordId] };
}

export function learnedCount(b: Book, progress: State["progress"]) {
  return (
    b.learned +
    Object.entries(progress).filter(
      ([id, p]) =>
        id.startsWith(b.id + ":") &&
        p.learned &&
        (!Number.isFinite(Number(id.split(":").at(-1))) ||
          Number(id.split(":").at(-1)) >= b.learned),
    ).length
  );
}

export function importBook(state: State, imported: ImportedWordbook) {
  const id = "custom-" + crypto.randomUUID();
  const existing = state.books;
  let name = imported.name,
    suffix = 2;
  while (existing.some((book) => book.name === name))
    name = imported.name + "（" + suffix++ + "）";
  const next = {
    ...state,
    books: [
      ...state.books,
      {
        id,
        name,
        cover:
          imported.lang === "日语"
            ? "あ"
            : imported.lang === "韩语"
              ? "가"
              : "Aa",
        subtitle: "IMPORTED WORDS",
        lang: imported.lang,
        ...(imported.language
          ? { language: imported.language, type: imported.type }
          : {}),
        hasReadings: imported.words.some((w) => !!w.reading),
        total: imported.words.length,
        learned: 0,
        tone: state.books.length % 6,
      },
    ],
    extraWords: {
      ...state.extraWords,
      [id]: imported.words.map((word, i) => ({
        ...word,
        id: id + ":" + (word.id ?? i),
      })),
    },
  };
  return { name, state: next };
}
