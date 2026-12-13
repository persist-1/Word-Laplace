import shortcuts from "../shared/shortcuts.json" with { type: "json" };
import themeSecondary from "../shared/theme-secondary.json" with { type: "json" };
import themePrimary from "../shared/theme-primary.json" with { type: "json" };
export const shortcutDefinitions = shortcuts;
export const defaultShortcuts = Object.fromEntries(
  shortcuts.map((item) => [item.id, item.keys]),
);
export function migrateShortcuts(saved: Record<string, string> = {}) {
  return Object.fromEntries(
    shortcuts.map((item) => [item.id, saved[item.id] || item.keys]),
  );
}
export function chordFromEvent(
  event: Pick<
    KeyboardEvent,
    "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
  >,
) {
  if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) return "";
  const key = event.code?.startsWith("Digit")
    ? event.code.slice(5)
    : event.code?.startsWith("Key")
      ? event.code.slice(3)
      : event.key.toUpperCase();
  return [
    ...(event.ctrlKey ? ["Ctrl"] : []),
    ...(event.altKey ? ["Alt"] : []),
    ...(event.shiftKey ? ["Shift"] : []),
    ...(event.metaKey ? ["Meta"] : []),
    key,
  ].join("+");
}
export type ThemeId = keyof typeof themeSecondary;
export type WindowKind = "main" | "mini";
export const fontSizes = [
  { id: "small", name: "小" },
  { id: "medium", name: "中" },
  { id: "large", name: "大" },
] as const;
export const chineseFonts = [
  { id: "system", name: "系统黑体" },
  { id: "zhuque", name: "朱雀仿宋" },
] as const;
export const defaultChineseFont = "zhuque";
export type WindowAppearance = {
  theme: ThemeId;
  opacity: number;
  readabilityEnabled?: boolean;
  fontSize: (typeof fontSizes)[number]["id"];
  chineseFont: (typeof chineseFonts)[number]["id"];
};
export type LearningMotion = {
  transition: "fade" | "drift" | "none";
  answer: "glow" | "particles" | "none";
};
export const themes: {
  id: ThemeId;
  group: "light" | "dark";
  name: string;
  description: string;
  primary: string;
  secondary: string;
  tint: string;
  action: string;
}[] = [
  {
    id: "default",
    group: "light",
    name: "素野",
    description: "默认 · 黑白与鼠尾草",
    primary: themePrimary.default,
    secondary: themeSecondary.default,
    tint: "#F8F8F6",
    action: "#242622",
  },
  {
    id: "lake",
    group: "light",
    name: "湖中影",
    description: "安静的蓝灰",
    primary: themePrimary.lake,
    secondary: themeSecondary.lake,
    tint: "#F5F6FA",
    action: "#374D69",
  },
  {
    id: "youth-sea",
    group: "light",
    name: "青春海",
    description: "清爽的海绿",
    primary: themePrimary["youth-sea"],
    secondary: themeSecondary["youth-sea"],
    tint: "#BFD8DD",
    action: "#285E61",
  },
  {
    id: "gilded",
    group: "dark",
    name: "鎏金影",
    description: "暖黑与柔金",
    primary: themePrimary.gilded,
    secondary: themeSecondary.gilded,
    tint: "#181917",
    action: "#C8A66C",
  },
  {
    id: "carbon",
    group: "dark",
    name: "碳纤维",
    description: "石墨与冷银",
    primary: themePrimary.carbon,
    secondary: themeSecondary.carbon,
    tint: "#171B20",
    action: "#A7B9C8",
  },
  {
    id: "harbor",
    group: "dark",
    name: "静泊",
    description: "灰绿与浅暖白",
    primary: themePrimary.harbor,
    secondary: themeSecondary.harbor,
    tint: "#202A27",
    action: "#C0D1BD",
  },
];
