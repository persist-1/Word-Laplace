import { useEffect, useId, useRef, useState } from "react";
import { Icon, IconButton } from "./ui";
import {
  defaultWordFilters,
  type WordFilters as Filters,
} from "./word-filtering";

export default function WordFilters({
  value,
  onChange,
}: {
  value: Filters;
  onChange: (value: Filters) => void;
}) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(value);
  const count =
    Number(value.learning !== "all") +
    Number(value.mastery !== "all") +
    Number(value.letter !== "all");
  useEffect(() => {
    if (!open) return;
    const position = () => {
      const popup = panel.current!,
        rect = trigger.current!.getBoundingClientRect();
      popup.style.width = `${Math.min(350, window.innerWidth - 24)}px`;
      popup.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 12))}px`;
      popup.style.top = `${Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - popup.offsetHeight - 12))}px`;
    };
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, [open]);
  function close() {
    panel.current?.hidePopover();
    setOpen(false);
    trigger.current?.focus();
  }
  function show() {
    setDraft(value);
    const popup = panel.current!,
      rect = trigger.current!.getBoundingClientRect();
    popup.showPopover();
    setOpen(true);
    popup.style.width = `${Math.min(350, window.innerWidth - 24)}px`;
    popup.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 12))}px`;
    popup.style.top = `${Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - popup.offsetHeight - 12))}px`;
    requestAnimationFrame(() =>
      popup.querySelector<HTMLButtonElement>("[aria-pressed]")?.focus(),
    );
  }
  return (
    <>
      <button
        ref={trigger}
        className="button secondary filter-trigger"
        aria-label="筛选单词"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? close() : show())}
      >
        <Icon name="filter" size={16} />
        筛选{count ? <span className="filter-count">{count}</span> : null}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="筛选单词"
        className="record-filter-panel word-filter-panel"
        onToggle={(e) => {
          if (e.newState === "closed") setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      >
        <header>
          <strong>筛选单词</strong>
          <IconButton name="close" label="关闭单词筛选" onClick={close} />
        </header>
        <div className="filter-fields">
          <fieldset>
            <legend>学习状态</legend>
            <div className="word-filter-options">
              {(
                [
                  ["all", "全部"],
                  ["learned", "已学习"],
                  ["unlearned", "未学习"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={draft.learning === key}
                  onClick={() => setDraft({ ...draft, learning: key })}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>标熟状态</legend>
            <div className="word-filter-options">
              {(
                [
                  ["all", "全部"],
                  ["mastered", "已标熟"],
                  ["unmastered", "未标熟"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={draft.mastery === key}
                  onClick={() => setDraft({ ...draft, mastery: key })}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>开头字母</legend>
            <div className="letter-options">
              {[
                { key: "all", label: "全部" },
                ...Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (letter) => ({
                  key: letter,
                  label: letter,
                })),
                { key: "other", label: "其他" },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  aria-pressed={draft.letter === key}
                  onClick={() => setDraft({ ...draft, letter: key })}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <footer>
          <button
            className="button subtle"
            onClick={() => setDraft(defaultWordFilters)}
          >
            重置
          </button>
          <button
            className="button primary"
            onClick={() => {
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
