import { useSyncExternalStore } from "react";
import initialBooks from "./books.json";
import {
  stopRecord,
  groupBook,
  groupWords,
  linkedIds,
  directionLabels,
  type BookGroup,
  type ScopeBook,
  normalizeChecks,
  type LearningCheck,
  excludeMasteredWord,
  finishRecord,
  reviewCountFor,
  choicesFor,
  offeredChoices,
  rememberChoices,
  type ChoicePool,
  type Direction,
} from "./model";
import {
  defaultShortcuts,
  migrateShortcuts,
  themes,
  fontSizes,
  chineseFonts,
  defaultChineseFont,
  type WindowAppearance,
  type LearningMotion,
} from "./preferences";
import type { Book, Word, Session, RecordItem, Progress } from "./model";
export const testDefaults = {
  scope: "已学词汇",
  order: "乱序测试",
  direction: "foreign" as Direction,
};
export type State = {
  groups: BookGroup[];
  mergeDuplicates: boolean;
  testDefaults: typeof testDefaults;
  version: 1;
  books: Book[];
  addedBuiltinBooks?: string[];
  selected: string;
  learningChecks: LearningCheck[];
  learningDefaults: { newCount: number; reviewCount: number };
  progress: Record<string, Progress>;
  session: Session | null;
  choiceHistory?: Record<string, string[][]>;
  records: RecordItem[];
  windowPins: { main: boolean; mini: boolean };
  windowAppearance: { main: WindowAppearance; mini: WindowAppearance };
  learningMotion: LearningMotion;
  testMotion: LearningMotion;
  collapsed: boolean;
  shortcuts: Record<string, string>;
  wordChanges: Record<string, Word>;
  deletedWords: string[];
  extraWords: Record<string, Word[]>;
};
declare global {
  interface Window {
    desktop?: {
      load: () => Promise<State | null>;
      startupNotice: () => Promise<string | null>;
      chooseWordbook: () => Promise<
        | { status: "chosen"; fileName: string; content: string }
        | { status: "canceled" }
        | { status: "error"; reason: string }
      >;
      save: (s: State, previous?: State) => Promise<State>;
      onState: (f: (s: State) => void) => () => void;
      command: (name: string, value?: unknown) => Promise<unknown>;
      onAction: (f: (a: string) => void) => () => void;
      isDesktop: boolean;
    };
  }
}
const KEY = "word-lapace-state-v1";
const addedBuiltinBookIds = [
  "JapaneseHiragana_Basic",
  "JapaneseKatakana_Basic",
];
const defaults: State = {
  groups: [],
  mergeDuplicates: false,
  testDefaults,
  version: 1,
  books: initialBooks.map((book) => ({ ...book, learned: 0 })),
  addedBuiltinBooks: addedBuiltinBookIds,
  selected: initialBooks[0].id,
  learningChecks: ["both"],
  learningDefaults: { newCount: 10, reviewCount: 20 },
  progress: {},
  session: null,
  records: [],
  windowPins: { main: false, mini: false },
  windowAppearance: {
    main: {
      theme: "default",
      opacity: 1,
      fontSize: "medium",
      chineseFont: defaultChineseFont,
    },
    mini: {
      theme: "default",
      opacity: 1,
      fontSize: "medium",
      chineseFont: defaultChineseFont,
    },
  },
  learningMotion: normalizeMotion(),
  testMotion: normalizeMotion(),
  collapsed: false,
  shortcuts: defaultShortcuts,
  wordChanges: {},
  deletedWords: [],
  extraWords: {},
};
let state = defaults;
let pendingSaves = 0;
const listeners = new Set<() => void>();
function syncAppearance() {
  const appearance =
    state.windowAppearance[location.hash === "#mini" ? "mini" : "main"];
  document.documentElement.style.setProperty(
    "--surface-opacity",
    String(appearance.opacity),
  );
  document.documentElement.dataset.desktop = window.desktop ? "true" : "false";
  document.documentElement.dataset.theme = appearance.theme;
  document.documentElement.dataset.fontSize = appearance.fontSize;
  document.documentElement.dataset.chineseFont = appearance.chineseFont;
  // One continuous scale: opaque keeps the palette; 5% keeps full protection.
  const readability =
    appearance.readabilityEnabled === false
      ? 0
      : Math.max(0, Math.min(1, (1 - appearance.opacity) / 0.95));
  document.documentElement.dataset.readability = "progressive";
  document.documentElement.style.setProperty(
    "--readability-strength",
    String(readability),
  );
  document.documentElement.dataset.colorScheme =
    themes.find((theme) => theme.id === appearance.theme)?.group === "dark"
      ? "dark"
      : "light";
}
function normalizeMotion(value?: LearningMotion): LearningMotion {
  return {
    transition:
      value && ["fade", "drift", "none"].includes(value.transition)
        ? value.transition
        : "fade",
    answer:
      value && ["glow", "particles", "none"].includes(value.answer)
        ? value.answer
        : "glow",
  };
}
function normalize(saved: State): State {
  const registeredBooks = new Set(saved.addedBuiltinBooks || []);
  const additions = initialBooks.filter(
    (book) =>
      addedBuiltinBookIds.includes(book.id) &&
      !registeredBooks.has(book.id) &&
      !saved.books.some((existing) => existing.id === book.id),
  );
  const {
    pin: legacyPin,
    theme: legacyTheme,
    opacity: legacyOpacity,
    ...rest
  } = saved as State & { pin?: boolean; theme?: string; opacity?: number };
  function appearance(which: "main" | "mini"): WindowAppearance {
    const value = saved.windowAppearance?.[which];
    const theme = value?.theme ?? legacyTheme;
    const opacity = value?.opacity ?? legacyOpacity ?? 1;
    return {
      theme: themes.find((item) => item.id === theme)?.id ?? "default",
      fontSize:
        fontSizes.find((item) => item.id === value?.fontSize)?.id ?? "medium",
      chineseFont:
        chineseFonts.find((item) => item.id === value?.chineseFont)?.id ??
        defaultChineseFont,
      opacity: Number.isFinite(opacity)
        ? Math.max(0.05, Math.min(1, opacity))
        : 1,
      ...(typeof value?.readabilityEnabled === "boolean"
        ? { readabilityEnabled: value.readabilityEnabled }
        : {}),
    };
  }
  const books = [...saved.books, ...additions];
  const ids = new Set(books.map((b) => b.id));
  const groups = (Array.isArray(saved.groups) ? saved.groups : [])
    .filter(
      (g) =>
        g &&
        typeof g.name === "string" &&
        typeof g.id === "string" &&
        Array.isArray(g.bookIds),
    )
    .map((g) => ({
      ...g,
      bookIds: [...new Set(g.bookIds.filter((id) => ids.has(id)))],
    }));
  const test = saved.testDefaults;
  return {
    ...defaults,
    ...rest,
    groups,
    selected:
      ids.has(saved.selected) ||
      groups.some((g) => g.id === saved.selected && g.bookIds.length)
        ? saved.selected
        : (books[0]?.id ?? ""),
    mergeDuplicates: saved.mergeDuplicates === true,
    testDefaults: {
      scope: test?.scope === "全部词汇" ? test.scope : testDefaults.scope,
      order: test?.order === "顺序测试" ? test.order : testDefaults.order,
      direction: Object.hasOwn(directionLabels, test?.direction)
        ? test.direction
        : testDefaults.direction,
    },
    books,
    addedBuiltinBooks: [
      ...new Set([...registeredBooks, ...addedBuiltinBookIds]),
    ],
    progress: Object.fromEntries(
      Object.entries(saved.progress || {}).map(([id, p]) => [
        id,
        {
          ...p,
          reviewCount: reviewCountFor(
            id,
            saved.progress,
            saved.records || [],
            saved.session,
          ),
        },
      ]),
    ),
    windowPins: {
      ...{ main: legacyPin ?? false, mini: legacyPin ?? false },
      ...saved.windowPins,
    },
    shortcuts: migrateShortcuts(saved.shortcuts),
    windowAppearance: { main: appearance("main"), mini: appearance("mini") },
    learningMotion: normalizeMotion(saved.learningMotion),
    // Earlier versions used learningMotion for both modes. Seed only missing test settings.
    testMotion: normalizeMotion(saved.testMotion ?? saved.learningMotion),
    learningChecks: normalizeChecks(saved.learningChecks),
    learningDefaults: {
      ...defaults.learningDefaults,
      ...saved.learningDefaults,
    },
  };
}
const emit = () => {
  syncAppearance();
  listeners.forEach((f) => f());
};
export async function bootstrap() {
  const desktop = window.desktop;
  let receivedUpdate = false;
  let loaded: State | null = null;
  desktop?.onState((s) => {
    receivedUpdate = true;
    if (pendingSaves) return;
    state = normalize(s);
    emit();
  });
  try {
    const saved = desktop
      ? await desktop.load()
      : JSON.parse(localStorage.getItem(KEY) || "null");
    loaded = saved;
    if (!receivedUpdate && saved?.version === 1) state = normalize(saved);
  } catch {
    if (!receivedUpdate) state = defaults;
  }
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && e.newValue) {
      state = normalize(JSON.parse(e.newValue));
      emit();
    }
  });
  syncAppearance();
  // The main window persists the initial migration. Opening the mini window
  // must not write back a snapshot taken before a simultaneous task change.
  if (desktop && location.hash !== "#mini" && !receivedUpdate)
    await persistState(state, loaded || defaults);
}
export function getState() {
  return state;
}
async function persistState(next: State, previous: State) {
  pendingSaves++;
  let accepted: State;
  try {
    accepted = await window.desktop!.save(next, previous);
  } catch {
    pendingSaves--;
    window.dispatchEvent(new CustomEvent("save-error"));
    return;
  }
  pendingSaves--;
  // An earlier response must not replace a later local edit still being saved.
  if (!pendingSaves) {
    state = normalize(accepted);
    emit();
  }
}
export function update(fn: (s: State) => State) {
  const previous = state;
  state = fn(previous);
  emit();
  if (window.desktop) {
    void persistState(state, previous);
  } else {
    localStorage.setItem(KEY, JSON.stringify(state));
  }
}
export function settleActive(current: State, reason?: string): State {
  const session = current.session;
  if (!session || session.phase === "done")
    return { ...current, session: null };
  const record = reason ? stopRecord(session, reason) : finishRecord(session);
  const progress = { ...current.progress };
  if (session.mode === "learn")
    for (const card of session.queue)
      for (const id of linkedIds(card.word))
        progress[id] = { ...progress[id], learningStage: card.stage };
  return {
    ...current,
    session: reason ? null : { ...session, phase: "done", offers: undefined },
    progress,
    records: [
      record,
      ...current.records.filter((item) => item.id !== record.id),
    ],
  };
}
export function findScope(s: State, id: string): ScopeBook | undefined {
  const group = s.groups.find((g) => g.id === id);
  return group ? groupBook(group, s.books) : s.books.find((b) => b.id === id);
}
function usable(s: State, id: string) {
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
export function selectBook(id: string) {
  if (
    !usable(state, id) ||
    (id === state.selected &&
      (!state.session ||
        state.session.phase === "done" ||
        state.session.bookId === id))
  )
    return;
  update((current) => ({ ...settleActive(current, "切换词库"), selected: id }));
}
export function beginSession(session: Session) {
  update((current) => ({
    ...settleActive(current, "开始新任务"),
    selected: usable(current, session.bookId)
      ? session.bookId
      : current.selected,
    session,
  }));
}
export function endLearning(id: string) {
  if (
    state.session?.id !== id ||
    state.session.mode !== "learn" ||
    state.session.phase === "done"
  )
    return false;
  update((current) => settleActive(current));
  return true;
}

export function offerQuizChoices(
  id: string,
  turn: number,
  wordId: string,
  direction: Direction,
  pool: ChoicePool,
) {
  const current = state.session;
  const question = current?.questions[0];
  if (
    !current ||
    current.id !== id ||
    current.phase !== "quiz" ||
    current.answers.length !== turn ||
    direction === "spelling" ||
    question?.word.id !== wordId ||
    (current.mode === "test" ? current.direction : question.direction) !==
      direction ||
    offeredChoices(current)
  )
    return;
  const history = state.choiceHistory?.[current.bookId] || [];
  const options = choicesFor({ ...question, direction }, pool, history);
  update((value) => ({
    ...value,
    session: {
      ...current,
      offers: { ...current.offers, [direction]: { wordId, turn, options } },
    },
    choiceHistory: {
      ...value.choiceHistory,
      [current.bookId]: rememberChoices(history, options),
    },
  }));
}

export function toggleWordMastered(id: string) {
  setWordMastered(id, !state.progress[id]?.mastered);
}
export function setWordMastered(id: string, mastered: boolean) {
  if (Boolean(state.progress[id]?.mastered) === mastered) return;
  update((current) => {
    const card =
      current.session?.mode === "learn" && current.session.phase !== "done"
        ? current.session.all.find((c) => linkedIds(c.word).includes(id))
        : undefined;
    const ids = card ? linkedIds(card.word) : [id];
    const session =
      mastered && current.session
        ? excludeMasteredWord(current.session, card?.word.id ?? id)
        : current.session;
    const justFinished =
      session?.phase === "done" && current.session?.phase !== "done";
    return {
      ...current,
      progress: {
        ...current.progress,
        ...Object.fromEntries(
          ids.map((key) => [key, { ...current.progress[key], mastered }]),
        ),
      },
      session,
      records:
        justFinished && session
          ? [
              finishRecord(session),
              ...current.records.filter((r) => r.id !== session.id),
            ]
          : current.records,
    };
  });
}
export function toggleWindowPin(window: "main" | "mini") {
  if (globalThis.window.desktop)
    void globalThis.window.desktop.command("pin", window);
  else
    update((current) => ({
      ...current,
      windowPins: {
        ...current.windowPins,
        [window]: !current.windowPins[window],
      },
    }));
}
export function useStore() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    getState,
    getState,
  );
}
const cache = new Map<string, Word[]>();
export async function loadWords(id: string): Promise<Word[]> {
  if (id.startsWith("custom-")) return state.extraWords[id] || [];
  if (!cache.has(id)) {
    const response = await fetch(`./data/${id}.json`);
    if (!response.ok) throw new Error("暂时无法读取词库");
    cache.set(id, await response.json());
  }
  return [
    ...(cache.get(id) || [])
      .filter((w) => !state.deletedWords.includes(w.id))
      .map((w) => state.wordChanges[w.id] || w),
    ...(state.extraWords[id] || []),
  ];
}
export async function loadScope(
  id: string,
  members?: Book[],
  onProgress?: (count: number) => void,
): Promise<Word[]> {
  if (!members) return loadWords(id);
  const words: Word[] = [];
  for (const [index, book] of members.entries()) {
    if (!getState().books.some((b) => b.id === book.id))
      throw new Error("成员已删除");
    const loaded = await loadWords(book.id);
    for (const word of groupWords(book, loaded)) words.push(word);
    onProgress?.(index + 1);
  }
  return words;
}
export function openMini() {
  if (window.desktop) void window.desktop.command("mini");
  else
    window.open(
      `${location.pathname}#mini`,
      "word-lapace-mini",
      "width=560,height=240",
    );
}
