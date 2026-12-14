import { useSyncExternalStore } from "react";
import {
  choicesFor,
  offeredChoices,
  rememberChoices,
  type ChoicePool,
} from "./quiz";
import type { Direction, Session } from "./model";
import { themes } from "./preferences";
import { defaults, normalize, type State } from "./state/snapshot";
import { settleActive } from "./state/tasks";
import { usable } from "./state/catalog";
import { createSaveQueue } from "./state/saves";
const KEY = "word-laplace-state-v1";
let state = defaults;
let saveFailed = false;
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
const emit = () => {
  syncAppearance();
  listeners.forEach((f) => f());
};
const saves = createSaveQueue(
  async (next, previous) => {
    if (window.desktop) return window.desktop.save(next, previous);
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  },
  (accepted) => {
    const changed = state !== accepted || saveFailed;
    saveFailed = false;
    if (changed) {
      state = normalize(accepted);
      emit();
    }
  },
  () => {
    saveFailed = true;
    emit();
  },
);
export function retrySave() {
  void saves.retry();
}
export function useSaveError() {
  return useSyncExternalStore(subscribe, () => saveFailed);
}
export async function bootstrap() {
  const desktop = window.desktop;
  let receivedUpdate = false;
  let loaded: State | null = null;
  desktop?.onState((s) => {
    receivedUpdate = true;
    if (saves.dirty) return;
    state = normalize(s);
    emit();
  });
  try {
    loaded = desktop
      ? await desktop.load()
      : JSON.parse(localStorage.getItem(KEY) || "null");
    if (!receivedUpdate && loaded != null) {
      if (
        loaded.version !== 1 ||
        !Array.isArray(loaded.books) ||
        !Array.isArray(loaded.records)
      )
        throw new Error("Invalid saved state");
      state = normalize(loaded);
    }
  } catch (error) {
    // Only a confirmed empty store may be initialized with defaults.
    if (!receivedUpdate) throw error;
  }
  if (!desktop)
    window.addEventListener("storage", (e) => {
      if (!saves.dirty && e.key === KEY && e.newValue) {
        state = normalize(JSON.parse(e.newValue));
        emit();
      }
    });
  syncAppearance();
  // The main window persists the initial migration. Opening the mini window
  // must not write back a snapshot taken before a simultaneous task change.
  if (desktop && location.hash !== "#mini" && !receivedUpdate)
    await saves.save(state, loaded || defaults);
}
export function getState() {
  return state;
}
export function update(fn: (s: State) => State) {
  const previous = state;
  state = fn(previous);
  if (state === previous) return;
  emit();
  void saves.save(state, previous);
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
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useStore() {
  return useSyncExternalStore(subscribe, getState);
}
export function openMini() {
  if (window.desktop) void window.desktop.command("mini");
  else
    window.open(
      `${location.pathname}#mini`,
      "word-laplace-mini",
      "width=560,height=240",
    );
}
