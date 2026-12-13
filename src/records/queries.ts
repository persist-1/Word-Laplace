import { finishRecord, type RecordItem } from "../model.ts";
import type { State } from "../state/snapshot.ts";
export function displayRecords({
  session,
  records,
}: Pick<State, "session" | "records">): RecordItem[] {
  if (!session || session.phase === "done") return records;
  const live = { ...finishRecord(session), ended: undefined, status: "进行中" };
  return [live, ...records.filter((r) => r.id !== session.id)];
}
export function calendarMonth(
  records: RecordItem[],
  year: number,
  month: number,
  now = new Date(),
) {
  const days = new Map<number, RecordItem[]>();
  for (const record of records) {
    const date = new Date(record.started);
    if (date.getFullYear() !== year || date.getMonth() !== month) continue;
    const day = date.getDate(),
      list = days.get(day);
    if (list) list.push(record);
    else days.set(day, [record]);
  }
  const today =
    now.getFullYear() === year && now.getMonth() === month
      ? now.getDate()
      : null;
  return { days, today };
}
