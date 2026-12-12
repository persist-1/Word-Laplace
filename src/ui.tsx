import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
const paths: Record<string, ReactNode> = {
  folder: <path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18"/>,
  grip: <path strokeWidth="3" d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>,
  import: (
    <>
      <path d="M12 3v12m-4-4 4 4 4-4M4 14v6h16v-6" />
    </>
  ),
  swap: (
    <>
      <path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4" />
    </>
  ),
  filter: (
    <>
      <path d="M4 6h16M7 12h10M10 18h4" />
      <circle cx="8" cy="6" r="2" />
      <circle cx="16" cy="12" r="2" />
    </>
  ),
  book: (
    <>
      <path d="M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H4z" />
      <path d="M20 4h-4a3 3 0 0 0-3 3v14a4 4 0 0 1 4-2h3z" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2" />
    </>
  ),
  records: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h16M4 17h16" />
      <circle cx="9" cy="7" r="3" />
      <circle cx="15" cy="17" r="3" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  minus: <path d="M5 12h14" />,
  pin: (
    <>
      <path d="m9 3 6 0-1 6 4 4v2H6v-2l4-4zM12 15v7" />
    </>
  ),
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  chevron: <path d="m9 5 7 7-7 7" />,
  down: <path d="m6 9 6 6 6-6" />,
  back: <path d="m15 5-7 7 7 7" />,
  play: <path d="m8 4 12 8-12 8z" />,
  check: <path d="m5 12 4 4L19 6" />,
  more: (
    <>
      <circle cx="5" cy="12" r=".7" />
      <circle cx="12" cy="12" r=".7" />
      <circle cx="19" cy="12" r=".7" />
    </>
  ),
  collapse: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16m6-11-3 3 3 3" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <path d="M12 11.5v5" />
    </>
  ),
  expand: (
    <>
      <path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
    </>
  ),
  edit: (
    <>
      <path d="m15 4 5 5-10 10-6 1 1-6zM13 6l5 5" />
    </>
  ),
  test: (
    <>
      <path d="M9 3h6l-1 4v4l5 8a1 1 0 0 1-1 2H6a1 1 0 0 1-1-2l5-8V7zM8 15h8" />
    </>
  ),
  warning: (
    <>
      <path d="M10 4a2 2 0 0 1 4 0l8 15a1 1 0 0 1-1 2H3a1 1 0 0 1-1-2zM12 9v4M12 17h.01" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2m-3-9-1.5 1.5m-11 11L4 20m0-16 1.5 1.5m13 13L20 20" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="3" />
      <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M7 16h10" />
    </>
  ),
  "external-link": (
    <>
      <path d="M14 3h7v7M21 3l-11 11M10 3H4v17h17v-6" />
    </>
  ),
  windows: (
    <>
      <rect x="3" y="3" width="13" height="13" rx="2" />
      <path d="M8 19v2h13V8h-2" />
    </>
  ),
};
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.book}
    </svg>
  );
}
export function IconButton({
  name,
  label,
  onClick,
  active = false,
  disabled = false,
}: {
  name: string;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${name === "pin" ? "pin-toggle" : ""} ${active ? "active" : ""}`}
      aria-label={label}
      title={
        name === "pin" ? `${active ? "已置顶" : "未置顶"} · ${label}` : label
      }
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={name} />
    </button>
  );
}
export function MasteryButton({
  word,
  mastered,
  onClick,
}: {
  word: string;
  mastered: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="word-mastery-toggle"
      aria-label={`${mastered ? "取消标熟" : "标熟"}${word}`}
      aria-pressed={mastered}
      title={
        mastered
          ? "取消标熟，后续可重新安排学习或复习"
          : "标熟后不再安排学习或复习，仍可测试"
      }
      onClick={onClick}
    >
      <Icon name="check" size={12} />
      {mastered ? "已标熟" : "标熟"}
    </button>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => {
      d.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <IconButton name="close" label="关闭弹窗" onClick={onClose} />
      </div>
      {children}
    </dialog>
  );
}
export const number = (n: number) => new Intl.NumberFormat("en-US").format(n);
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export function ShimmerText({ text }: { text: string }) {
  const characters = [...graphemes.segment(text)];
  const step = Math.min(55, 1000 / Math.max(1, characters.length - 1));
  return characters.map(({ segment, index }, i) =>
    /^\s$/u.test(segment) ? (
      segment
    ) : (
      <span
        key={index}
        className="ripple-glyph"
        style={{ "--ripple-delay": i * step + "ms" } as CSSProperties}
      >
        {segment}
        <span className="type-glint" aria-hidden="true" data-text={segment} />
      </span>
    ),
  );
}
export function ShimmerNumber({
  value,
  kind,
}: {
  value: number;
  kind?: string;
}) {
  const text = number(value);
  return (
    <strong className="stat-number shimmer-number" data-stat={kind}>
      <ShimmerText text={text} />
    </strong>
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function KeyCaps({
  keys,
  separator = "+",
}: {
  keys: string[];
  separator?: string;
}) {
  return (
    <span className="key-combination">
      {keys.map((key, index) => (
        <span key={`${key}-${index}`} className="key-part">
          {index > 0 ? (
            <span className="key-separator" aria-hidden="true">
              {separator}
            </span>
          ) : null}
          <kbd>{key}</kbd>
        </span>
      ))}
    </span>
  );
}
export function Empty({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon name="book" size={30} />
      <p>{title}</p>
      {action}
    </div>
  );
}
export function PageTitle({
  title,
  count,
  children,
}: {
  title: string;
  count?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div className="heading-text">
        <h1>{title}</h1>
        {count ? <span className="muted">{count}</span> : null}
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
