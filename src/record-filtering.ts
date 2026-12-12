import type { RecordItem } from "./model";
export const taskTypes = [
  { value: "learn", label: "学习" },
  { value: "test", label: "测试" },
] as const;
export const taskStatuses = ["进行中", "已完成", "提前结束", "已中止"];
export const dateRanges = [
  { value: "today", label: "今天" },
  { value: "yesterday", label: "昨天" },
  { value: "week", label: "最近 7 天" },
  { value: "month", label: "最近 30 天" },
  { value: "all", label: "全部时间" },
  { value: "custom", label: "自定义日期" },
];
export type RecordFilters = {
  range: string;
  from: string;
  to: string;
  book: string;
  types: string[];
  statuses: string[];
};
export function localDateKey(value: number | Date) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const clock = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const time = (value: number) => clock.format(value);
export function recordInterval(started: number, ended?: number) {
  const from = localDateKey(started);
  const to = ended == null ? from : localDateKey(ended);
  const offset = from.slice(0, 4) === to.slice(0, 4) ? 5 : 0;
  const day = (key: string) => key.slice(offset).replaceAll("-", "/");
  if (from !== to && ended != null)
    return `${day(from)} ${time(started)} — ${day(to)} ${time(ended)}`;
  return (
    `${day(from)} · ${time(started)}` +
    (ended == null ? "" : ` — ${time(ended)}`)
  );
}
export function defaultRecordFilters(range = "today"): RecordFilters {
  return {
    range,
    from: localDateKey(new Date()),
    to: localDateKey(new Date()),
    book: "all",
    types: taskTypes.map((type) => type.value),
    statuses: [...taskStatuses],
  };
}
export function recordDateBounds(
  filters: RecordFilters,
  now = new Date(),
): [string, string] {
  if (filters.range === "all") return ["", ""];
  if (filters.range === "custom") return [filters.from, filters.to];
  const first = new Date(now),
    last = new Date(now);
  if (filters.range === "yesterday") {
    first.setDate(first.getDate() - 1);
    last.setDate(last.getDate() - 1);
  }
  if (filters.range === "week") first.setDate(first.getDate() - 6);
  if (filters.range === "month") first.setDate(first.getDate() - 29);
  return [localDateKey(first), localDateKey(last)];
}
export function matchesRecord(
  record: RecordItem,
  filters: RecordFilters,
  now = new Date(),
) {
  const [from, to] = recordDateBounds(filters, now),
    day = localDateKey(record.started);
  return (
    (!from || day >= from) &&
    (!to || day <= to) &&
    (filters.book === "all" || record.bookId === filters.book) &&
    filters.types.includes(record.mode) &&
    filters.statuses.includes(record.status)
  );
}
export function recordRangeLabel(filters: RecordFilters) {
  return filters.range === "custom"
    ? `${filters.from} — ${filters.to}`
    : dateRanges.find((range) => range.value === filters.range)?.label ||
        "今天";
}
export function activeFilterCount(filters: RecordFilters) {
  return (
    Number(filters.range !== "all") +
    Number(filters.book !== "all") +
    Number(filters.types.length !== taskTypes.length) +
    Number(filters.statuses.length !== taskStatuses.length)
  );
}
