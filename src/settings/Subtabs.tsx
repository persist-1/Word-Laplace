export type PanelProps = { value: string; onChange: (name: string) => void };
export const windowTabs = ["主窗口", "小窗口", "通用"];
export function SettingsSubtabs({
  id,
  label,
  items,
  value,
  onChange,
}: {
  id: string;
  label: string;
  items: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      className="segmented text-segments shortcut-tabs"
      role="tablist"
      aria-label={label}
    >
      {items.map((item, index) => (
        <button
          key={item}
          id={id + "-tab-" + index}
          role="tab"
          aria-controls={id + "-panel"}
          aria-selected={value === item}
          tabIndex={value === item ? 0 : -1}
          className={value === item ? "active" : ""}
          onClick={() => onChange(item)}
          onKeyDown={(event) => {
            const next = (
              {
                ArrowRight: (index + 1) % items.length,
                ArrowLeft: (index + items.length - 1) % items.length,
                Home: 0,
                End: items.length - 1,
              } as Record<string, number>
            )[event.key];
            if (next === undefined) return;
            event.preventDefault();
            onChange(items[next]);
            document.getElementById(id + "-tab-" + next)?.focus();
          }}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
