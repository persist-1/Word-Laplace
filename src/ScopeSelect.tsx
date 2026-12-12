import { Select, type SelectOption } from "./Select";
import { selectBook, useStore } from "./store";

export function ScopeSelect({
  label,
  className,
  disabled,
}: {
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const s = useStore();
  const names = new Map(s.books.map((b) => [b.id, b.name]));
  const options: SelectOption[] = [
    ...s.groups.map((g) => ({
      value: g.id,
      label: g.name,
      kind: "分组词库" as const,
      keywords: g.bookIds.map((id) => names.get(id)).join(" "),
      meta: g.bookIds.length
        ? "分组词库 · " + g.bookIds.length + " 本"
        : "分组词库 · 空",
      disabled: !g.bookIds.length,
    })),
    ...s.books.map((b) => ({
      value: b.id,
      label: b.name,
      kind: "单独词库" as const,
      keywords: b.cover + " " + b.lang,
      meta: "单独词库 · " + b.lang,
    })),
  ];
  return (
    <Select
      label={label}
      className={className}
      value={s.selected}
      disabled={disabled}
      options={options}
      searchPlaceholder="搜索词库或分组"
      onChange={selectBook}
    />
  );
}
