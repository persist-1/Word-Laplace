import { getState } from "./store";
import type { Book } from "./model";
export function learnedCount(b: Book) {
  const s = getState();
  return (
    b.learned +
    Object.entries(s.progress).filter(
      ([id, p]) =>
        id.startsWith(b.id + ":") &&
        p.learned &&
        (!Number.isFinite(Number(id.split(":").at(-1))) ||
          Number(id.split(":").at(-1)) >= b.learned),
    ).length
  );
}
export function Cover({
  book,
  small = false,
}: {
  book: Book;
  small?: boolean;
}) {
  return (
    <div className={`book-cover tone-${book.tone} ${small ? "small" : ""}`}>
      <div className="cover-top">WORD / LAPACE</div>
      <strong
        style={
          {
            "--cover-length": Math.max(1, Array.from(book.cover).length),
          } as React.CSSProperties
        }
      >
        {book.cover}
      </strong>
      <span>{book.subtitle}</span>
      <div className="cover-rule" />
    </div>
  );
}
