import { createContext, useContext } from "react";
import type { Book, RecordItem } from "./model";
export type Actions = {
  start: (mode: "learn" | "test") => void;
  book: (b: Book) => void;
  report: (r: RecordItem, fromCalendar?: boolean) => void;
  toast: (text: string) => void;
  confirm: (title: string, body: string, action: () => void) => void;
};
export const ActionContext = createContext<Actions>(null!);
export const useActions = () => useContext(ActionContext);
