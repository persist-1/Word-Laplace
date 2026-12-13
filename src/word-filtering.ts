import { isLearned, type Book, type Progress, type Word } from "./model.ts";

export type WordFilters = {
  learning: "all" | "learned" | "unlearned";
  mastery: "all" | "mastered" | "unmastered";
  letter: string;
};
export const defaultWordFilters: WordFilters = {
  learning: "all",
  mastery: "all",
  letter: "all",
};
export function matchesWord(
  word: Word,
  index: number,
  book: Book,
  progress: Record<string, Progress>,
  query: string,
  filters: WordFilters,
) {
  const learned = isLearned(word, index, book, progress);
  const mastered = Boolean(progress[word.id]?.mastered);
  const initial = word.text.trim().charAt(0).toUpperCase();
  return (
    `${word.text} ${word.reading ?? ""} ${word.meaning} ${word.alternatives?.join(" ") ?? ""}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()) &&
    (filters.learning === "all" ||
      learned === (filters.learning === "learned")) &&
    (filters.mastery === "all" ||
      mastered === (filters.mastery === "mastered")) &&
    (filters.letter === "all" ||
      (filters.letter === "other"
        ? !/^[A-Z]$/.test(initial)
        : initial === filters.letter))
  );
}
