import { inheritAccent } from "./vocabulary/japanese-accent";
import { getState } from "./store";
import { groupWords, type Word, type Book } from "./model";
const cache = new Map<string, Word[]>();
export async function loadWords(id: string): Promise<Word[]> {
  if (id.startsWith("custom-")) return getState().extraWords[id] || [];
  if (!cache.has(id)) {
    const response = await fetch(`./data/${id}.json`);
    if (!response.ok) throw new Error("暂时无法读取词库");
    cache.set(id, await response.json());
  }
  const state = getState();
  const deleted = new Set(state.deletedWords);
  return [
    ...(cache.get(id) || [])
      .filter((w) => !deleted.has(w.id))
      .map((w) => {
        const edited = state.wordChanges[w.id];
        return edited ? inheritAccent(w, edited) : w;
      }),
    ...(state.extraWords[id] || []),
  ];
}
export async function loadScope(
  id: string,
  members?: Book[],
  onProgress?: (count: number) => void,
): Promise<Word[]> {
  if (!members) return loadWords(id);
  const words: Word[] = [];
  for (const [index, book] of members.entries()) {
    if (!getState().books.some((b) => b.id === book.id))
      throw new Error("成员已删除");
    const loaded = await loadWords(book.id);
    for (const word of groupWords(book, loaded)) words.push(word);
    onProgress?.(index + 1);
  }
  return words;
}
