import type { Book } from "./model";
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
