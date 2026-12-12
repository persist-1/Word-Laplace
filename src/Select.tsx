import { useEffect, useId, useRef, useState } from "react";
import { Icon, IconButton } from "./ui";

export type SelectOption = {
  value: string;
  label: string;
  keywords?: string;
  meta?: string;
  kind?: "单独词库" | "分组词库";
  disabled?: boolean;
};
type Props = {
  label: string;
  value: string;
  options: readonly (SelectOption | string)[];
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  searchPlaceholder?: string;
};

function positionPopup(
  trigger: HTMLElement,
  panel: HTMLElement,
  height: number,
  minimumWidth = 214,
) {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(
    Math.max(rect.width, minimumWidth),
    window.innerWidth - 20,
  );
  const below = window.innerHeight - rect.bottom - 12;
  const top =
    below < height && rect.top > below
      ? Math.max(10, rect.top - height - 6)
      : rect.bottom + 6;
  panel.style.left = `${Math.min(Math.max(10, rect.left), window.innerWidth - width - 10)}px`;
  panel.style.top = `${top}px`;
  panel.style.width = `${width}px`;
  panel.style.maxHeight = `${Math.max(120, window.innerHeight - top - 10)}px`;
}

/** One searchable, keyboard-accessible select for every application dropdown. */
export function Select({
  label,
  value,
  options,
  onChange,
  disabled,
  className = "",
  searchPlaceholder = "搜索选项",
}: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [kind, setKind] = useState("全部");
  const normalized: SelectOption[] = options.map((option) =>
    typeof option === "string" ? { value: option, label: option } : option,
  );
  const scoped = normalized.some((option) => option.kind);
  const filtered = normalized.filter(
    (option) =>
      (!scoped || kind === "全部" || option.kind === kind) &&
      `${option.label} ${option.keywords || ""}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  const selected = normalized.find((option) => option.value === value);
  const height = (scoped ? 96 : 55) + Math.min(5, filtered.length || 1) * 38;
  function close(restoreFocus = true) {
    panel.current?.hidePopover();
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }
  function show(initialQuery = "") {
    if (disabled) return;
    setKind("全部");
    setQuery(initialQuery);
    setActive(
      initialQuery
        ? 0
        : Math.max(
            0,
            normalized.findIndex((option) => option.value === value),
          ),
    );
    setOpen(true);
    panel.current?.showPopover();
    if (trigger.current && panel.current)
      positionPopup(
        trigger.current,
        panel.current,
        (scoped ? 96 : 55) + Math.min(5, normalized.length || 1) * 38,
        scoped ? 278 : 214,
      );
    requestAnimationFrame(() => search.current?.focus());
  }
  function choose(option: SelectOption) {
    if (option.disabled) return;
    onChange(option.value);
    close();
  }
  useEffect(() => {
    if (!open) return;
    if (trigger.current && panel.current)
      positionPopup(trigger.current, panel.current, height, scoped ? 278 : 214);
    const reposition = () => {
      if (trigger.current && panel.current)
        positionPopup(
          trigger.current,
          panel.current,
          height,
          scoped ? 278 : 214,
        );
    };
    window.addEventListener("resize", reposition);
    return () => window.removeEventListener("resize", reposition);
  }, [open, height]);
  useEffect(() => {
    if (open)
      list.current
        ?.querySelector(`[data-index="${active}"]`)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, active]);
  useEffect(() => {
    if (disabled && open) close(false);
  }, [disabled, open]);
  function onKeys(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) =>
        Math.max(
          0,
          Math.min(
            filtered.length - 1,
            index + (event.key === "ArrowDown" ? 1 : -1),
          ),
        ),
      );
    } else if (
      event.key === "Enter" &&
      event.target === search.current &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    } else if (event.key === "Home" && event.target !== search.current) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End" && event.target !== search.current) {
      event.preventDefault();
      setActive(filtered.length - 1);
    }
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-haspopup="listbox"
        disabled={disabled}
        className={`select-trigger ${className}`}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          } else if (
            event.key.length === 1 &&
            !event.ctrlKey &&
            !event.altKey
          ) {
            event.preventDefault();
            show(event.key);
          }
        }}
      >
        {selected?.kind === "分组词库" && <Icon name="folder" size={15} />}
        <span>{selected?.label || "请选择"}</span>
        <Icon name="down" size={14} />
      </button>
      <div
        ref={panel}
        popover="auto"
        className="select-popover"
        onToggle={(event) => {
          if (event.newState === "closed") setOpen(false);
        }}
        onKeyDown={onKeys}
      >
        <div className="select-search">
          <Icon name="search" size={15} />
          <input
            ref={search}
            aria-label={`搜索${label}`}
            placeholder={searchPlaceholder}
            value={query}
            autoComplete="off"
            aria-controls={`${id}-list`}
            aria-activedescendant={
              filtered[active] ? `${id}-option-${active}` : undefined
            }
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
          />
          {query ? (
            <button
              type="button"
              aria-label="清空下拉搜索"
              onClick={() => {
                setQuery("");
                setActive(0);
                search.current?.focus();
              }}
            >
              <Icon name="close" size={13} />
            </button>
          ) : null}
        </div>
        {scoped && open && (
          <div
            className="scope-tabs segmented text-segments"
            role="group"
            aria-label="词库类型"
          >
            {["全部", "单独词库", "分组词库"].map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={kind === key}
                className={kind === key ? "active" : ""}
                onClick={() => {
                  setKind(key);
                  setActive(0);
                  search.current?.focus();
                }}
              >
                {key}
              </button>
            ))}
          </div>
        )}
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className="select-options"
        >
          {filtered.map((option, index) => (
            <div
              key={option.value}
              id={`${id}-option-${index}`}
              data-index={index}
              role="option"
              aria-label={option.label}
              aria-disabled={option.disabled}
              aria-description={option.meta}
              aria-selected={option.value === value}
              title={option.label}
              className={`select-option ${active === index && !option.disabled ? "highlighted" : ""}`}
              onPointerMove={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                choose(option);
              }}
            >
              <span className="select-option-label">{option.label}</span>
              {option.meta ? <small>{option.meta}</small> : null}
              {option.value === value ? (
                <Icon name="check" size={14} />
              ) : (
                <span className="option-check-space" />
              )}
            </div>
          ))}
          {!filtered.length ? (
            <div className="select-empty">没有匹配结果</div>
          ) : null}
        </div>
      </div>
    </>
  );
}

export function MonthPicker({
  value,
  onChange,
}: {
  value: Date;
  onChange: (value: Date) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false),
    [year, setYear] = useState(String(value.getFullYear()));
  function choose(month: number) {
    const n = Number(year);
    if (!/^\d{4}$/.test(year) || n < 1000) {
      input.current?.focus();
      return;
    }
    onChange(new Date(n, month, 1));
    panel.current?.hidePopover();
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="month-select-trigger"
        aria-label="选择年月"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            panel.current?.hidePopover();
            setOpen(false);
            return;
          }
          setYear(String(value.getFullYear()));
          setOpen(true);
          panel.current?.showPopover();
          if (trigger.current && panel.current)
            positionPopup(trigger.current, panel.current, 242, 244);
          requestAnimationFrame(() => input.current?.focus());
        }}
      >
        <Icon name="calendar" size={16} />
        <span>
          {value.getFullYear()} 年 {value.getMonth() + 1} 月
        </span>
        <Icon name="down" size={14} />
      </button>
      <div
        ref={panel}
        popover="auto"
        role="dialog"
        aria-label="选择年月面板"
        className="month-popover"
        onToggle={(event) => {
          if (event.newState === "closed") setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            panel.current?.hidePopover();
            setOpen(false);
            trigger.current?.focus();
          }
        }}
      >
        <div className="year-input-row">
          <IconButton
            name="back"
            label="上一年"
            onClick={() =>
              setYear(
                String(
                  Math.max(1000, (Number(year) || value.getFullYear()) - 1),
                ),
              )
            }
          />
          <label>
            <input
              ref={input}
              aria-label="年份"
              inputMode="numeric"
              maxLength={4}
              value={year}
              onChange={(event) =>
                setYear(event.target.value.replace(/\D/g, ""))
              }
            />
            年
          </label>
          <IconButton
            name="chevron"
            label="下一年"
            onClick={() =>
              setYear(
                String(
                  Math.min(9999, (Number(year) || value.getFullYear()) + 1),
                ),
              )
            }
          />
        </div>
        <div className="month-options">
          {Array.from({ length: 12 }, (_, month) => (
            <button
              type="button"
              key={month}
              aria-label={`${Number(year) || value.getFullYear()}年${month + 1}月`}
              aria-pressed={
                Number(year) === value.getFullYear() &&
                month === value.getMonth()
              }
              disabled={!/^\d{4}$/.test(year)}
              onClick={() => choose(month)}
            >
              {month + 1} 月
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
