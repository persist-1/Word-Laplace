import initialBooks from "../books.json" with { type: "json" };
import {
  directionLabels,
  normalizeChecks,
  reviewCountFor,
  type BookGroup,
  type LearningCheck,
  type Direction,
  type Book,
  type Word,
  type Session,
  type RecordItem,
  type Progress,
} from "../model.ts";
import {
  defaultShortcuts,
  migrateShortcuts,
  themes,
  fontSizes,
  chineseFonts,
  defaultChineseFont,
  type WindowAppearance,
  type LearningMotion,
} from "../preferences.ts";
const testDefaults = {
  scope: "已学词汇",
  order: "乱序测试",
  direction: "foreign" as Direction,
};
export type State = {
  groups: BookGroup[];
  builtinGroupsAdded?: boolean;
  mergeDuplicates: boolean;
  showMiniAccent: boolean;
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
const addedBuiltinBookIds = initialBooks.map((b) => b.id);
const retired =
  /^(?:JapVocabList\.N[1-5]_zh|Japanese(?:Hiragana|Katakana)(?:_Basic)?|IELTS_vocabularybible)$/;
export const defaults: State = {
  groups: [
    {
      id: "group-builtin-ielts",
      name: "雅思合集",
      bookIds: ["IELTS_Listen_Basic", "IELTS_Basic"],
    },
    {
      id: "group-builtin-jlpt",
      name: "JLPT词库",
      bookIds: addedBuiltinBookIds.filter((id) => /^ja-jlpt-n[1-5]$/.test(id)),
    },
    {
      id: "group-builtin-ja-topics",
      name: "主题日语合集",
      bookIds: addedBuiltinBookIds.filter((id) => id.startsWith("ja-topic-")),
    },
  ],
  builtinGroupsAdded: true,
  mergeDuplicates: false,
  showMiniAccent: true,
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
export function normalize(
  saved: Omit<State, "testMotion"> & { testMotion?: LearningMotion },
): State {
  // v1 did not register its original English books. Respect an earlier user deletion.
  const registeredBooks = new Set([
    ...(saved.addedBuiltinBooks || []),
    "IELTS_Basic",
    "IELTS_Listen_Basic",
    "Daliy_Words",
  ]);
  const additions = initialBooks.filter(
    (book) =>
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
  const books = [
    ...saved.books
      .filter((b) => !retired.test(b.id))
      .map((book) => {
        const builtin = initialBooks.find((b) => b.id === book.id);
        if (!builtin) return book;
        const total =
          builtin.total +
          (saved.extraWords?.[book.id]?.length ?? 0) -
          (saved.deletedWords ?? []).filter((id) =>
            id.startsWith(book.id + ":"),
          ).length;
        return { ...book, ...builtin, total, learned: book.learned };
      }),
    ...additions,
  ];
  const removedSession =
    saved.session &&
    (retired.test(saved.session.bookId) ||
      saved.session.group?.members.some((m) => retired.test(m.id)));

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
  // Seed ordinary groups once. Subsequent edits and dissolutions belong to the user.
  if (!saved.builtinGroupsAdded) {
    for (const group of defaults.groups) {
      const bookIds = group.bookIds.filter((id) => ids.has(id));
      if (!bookIds.length || groups.some((g) => g.id === group.id)) continue;
      if (groups.some((g) => g.name.toLowerCase() === group.name.toLowerCase()))
        continue;
      groups.push({ ...group, bookIds });
    }
  }
  const test = saved.testDefaults;
  return {
    ...defaults,
    ...rest,
    session: removedSession ? null : (rest.session ?? null),
    groups,
    builtinGroupsAdded: true,
    selected:
      ids.has(saved.selected) ||
      groups.some((g) => g.id === saved.selected && g.bookIds.length)
        ? saved.selected
        : (books[0]?.id ?? ""),
    mergeDuplicates: saved.mergeDuplicates === true,
    showMiniAccent: saved.showMiniAccent !== false,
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
