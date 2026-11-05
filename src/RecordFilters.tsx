import { useEffect, useId, useRef, useState } from "react";
import { Select } from "./Select";
import { Icon, IconButton } from "./ui";
import {
  activeFilterCount,
  dateRanges,
  defaultRecordFilters,
  taskStatuses,
  taskTypes,
  type RecordFilters as Filters,
} from "./record-filtering";
export default function RecordFilters({
  value,
  onChange,
  books,
}: {
  value: Filters;
  onChange: (value: Filters) => void;
  books: { id: string; name: string }[];
}) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(value),
    [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const popup = panel.current!,
      anchor = trigger.current!;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      popup.style.top = `${Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - popup.offsetHeight - 12))}px`;
      popup.style.left = `${Math.min(Math.max(12, rect.left), window.innerWidth - popup.offsetWidth - 12)}px`;
    };
    const observer = new ResizeObserver(position);
    observer.observe(popup);
    window.addEventListener("resize", position);
    position();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [open]);
  function close() {
    panel.current?.hidePopover();
    setOpen(false);
    trigger.current?.focus();
  }
  function show() {
    setDraft(value);
    setError("");
    const anchor = trigger.current!,
      popup = panel.current!;
    popup.showPopover();
    setOpen(true);
    const rect = anchor.getBoundingClientRect(),
      width = Math.min(390, window.innerWidth - 24);
    popup.style.width = `${width}px`;
    popup.style.left = `${Math.min(Math.max(12, rect.left), window.innerWidth - width - 12)}px`;
    popup.style.top = `${Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - popup.offsetHeight - 12))}px`;
    requestAnimationFrame(() =>
      popup.querySelector<HTMLButtonElement>("[role=combobox]")?.focus(),
    );
  }
  function toggle(key: "types" | "statuses", value: string) {
    setDraft((current) => ({
      ...current,
      [key]: current[key].includes(value)
        ? current[key].filter((item) => item !== value)
        : [...current[key], value],
    }));
  }
  return (
    <>
      <button
        className="button secondary filter-trigger"
        ref={trigger}
        aria-label="筛选任务记录"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? close() : show())}
      >
        <Icon name="filter" size={16} />
        筛选
        {activeFilterCount(value) ? (
          <span className="filter-count">{activeFilterCount(value)}</span>
        ) : null}
      </button>
      <div
        id={id}
        ref={panel}
        popover="auto"
        className="record-filter-panel"
        role="dialog"
        aria-label="筛选任务记录"
        onToggle={(event) => {
          if (event.newState === "closed") setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        <header>
          <strong>筛选记录</strong>
          <IconButton name="close" label="关闭筛选" onClick={close} />
        </header>
        <div className="filter-fields">
          <label className="filter-field">
            时间
            <Select
              label="记录时间"
              value={draft.range}
              options={dateRanges}
              onChange={(range) => {
                setDraft((current) => ({ ...current, range }));
                setError("");
              }}
            />
          </label>
          {draft.range === "custom" ? (
            <div className="filter-date-inputs">
              <label>
                开始日期
                <input
                  type="date"
                  aria-label="开始日期"
                  value={draft.from}
                  onChange={(event) => {
                    setDraft((current) => ({
                      ...current,
                      from: event.target.value,
                    }));
                    setError("");
                  }}
                />
              </label>
              <label>
                结束日期
                <input
                  type="date"
                  aria-label="结束日期"
                  value={draft.to}
                  onChange={(event) => {
                    setDraft((current) => ({
                      ...current,
                      to: event.target.value,
                    }));
                    setError("");
                  }}
                />
              </label>
            </div>
          ) : null}
          <label className="filter-field">
            词库
            <Select
              label="筛选记录词库"
              value={draft.book}
              options={[
                { value: "all", label: "全部词库" },
                ...books.map((book) => ({ value: book.id, label: book.name })),
              ]}
              onChange={(book) => setDraft((current) => ({ ...current, book }))}
            />
          </label>
          <fieldset>
            <legend>任务类型</legend>
            <div className="filter-choices">
              {taskTypes.map((type) => (
                <label key={type.value}>
                  <input
                    type="checkbox"
                    checked={draft.types.includes(type.value)}
                    onChange={() => toggle("types", type.value)}
                  />
                  <span>{type.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>任务状态</legend>
            <div className="filter-choices">
              {taskStatuses.map((status) => (
                <label key={status}>
                  <input
                    type="checkbox"
                    checked={draft.statuses.includes(status)}
                    onChange={() => toggle("statuses", status)}
                  />
                  <span>{status}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {error ? (
            <p role="alert" className="inline-error">
              {error}
            </p>
          ) : null}
        </div>
        <footer>
          <button
            className="button subtle"
            onClick={() => {
              setDraft(defaultRecordFilters());
              setError("");
            }}
          >
            重置
          </button>
          <button
            className="button primary"
            onClick={() => {
              if (draft.range === "custom" && (!draft.from || !draft.to)) {
                setError("请选择起止日期");
                return;
              }
              if (draft.range === "custom" && draft.from > draft.to) {
                setError("结束日期不能早于开始日期");
                return;
              }
              onChange(draft);
              close();
            }}
          >
            应用筛选
          </button>
        </footer>
      </div>
    </>
  );
}
