import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultRecordFilters,
  localDateKey,
  recordInterval,
  matchesRecord,
  recordDateBounds,
} from "../src/record-filtering.ts";
import type { RecordItem } from "../src/model.ts";
const now = new Date(2026, 10, 4, 12);
const record = (
  started: number,
  mode = "learn",
  status = "已完成",
  bookId = "book-a",
) => ({ started, mode, status, bookId }) as RecordItem;
test("今天按本地自然日包含首尾，排除昨天和明天", () => {
  const filters = defaultRecordFilters();
  assert.ok(
    matchesRecord(record(new Date(2026, 10, 4, 0).getTime()), filters, now),
  );
  assert.ok(
    matchesRecord(
      record(new Date(2026, 10, 4, 23, 59, 59).getTime()),
      filters,
      now,
    ),
  );
  assert.equal(
    matchesRecord(
      record(new Date(2026, 10, 3, 23, 59, 59).getTime()),
      filters,
      now,
    ),
    false,
  );
  assert.equal(
    matchesRecord(record(new Date(2026, 10, 5).getTime()), filters, now),
    false,
  );
});
test("昨天和最近七天跨月计算，最后一天包含今天", () => {
  assert.deepEqual(
    recordDateBounds(defaultRecordFilters("yesterday"), new Date(2026, 10, 1)),
    ["2026-10-31", "2026-10-31"],
  );
  assert.deepEqual(recordDateBounds(defaultRecordFilters("week"), now), [
    "2026-10-29",
    "2026-11-04",
  ]);
  assert.deepEqual(recordDateBounds(defaultRecordFilters("month"), now), [
    "2026-10-06",
    "2026-11-04",
  ]);
});
test("不同条件取交集，同一状态内可多选，自定义日期包含末日", () => {
  const filters = {
    ...defaultRecordFilters("custom"),
    from: "2026-10-01",
    to: "2026-11-04",
    book: "book-a",
    types: ["test"],
    statuses: ["已中止", "提前结束"],
  };
  const stamp = new Date(2026, 10, 4, 23, 59).getTime();
  assert.ok(matchesRecord(record(stamp, "test", "已中止"), filters, now));
  assert.ok(matchesRecord(record(stamp, "test", "提前结束"), filters, now));
  assert.equal(
    matchesRecord(record(stamp, "test", "已完成"), filters, now),
    false,
  );
  assert.equal(
    matchesRecord(record(stamp, "learn", "已中止"), filters, now),
    false,
  );
  assert.equal(
    matchesRecord(record(stamp, "test", "已中止", "book-b"), filters, now),
    false,
  );
  assert.equal(
    matchesRecord(
      record(new Date(2026, 10, 5).getTime(), "test", "已中止"),
      filters,
      now,
    ),
    false,
  );
});
test("全部时间不受日期限制，清空类型选择不会被当作全部类型", () => {
  const filters = defaultRecordFilters("all");
  assert.ok(
    matchesRecord(record(new Date(2020, 0, 1).getTime()), filters, now),
  );
  assert.equal(
    matchesRecord(record(now.getTime()), { ...filters, types: [] }, now),
    false,
  );
  assert.equal(localDateKey(new Date(2026, 0, 2)), "2026-01-02");
});

test("记录按本地日期显示，跨午夜补日期，跨年补年份", () => {
  const night = new Date(2026, 11, 28, 23, 30).getTime();
  assert.equal(recordInterval(night), "12/28 · 23:30");
  assert.equal(recordInterval(night, night + 60000), "12/28 · 23:30 — 23:31");
  assert.equal(recordInterval(night, new Date(2026, 11, 29, 0, 0).getTime()), "12/28 23:30 — 12/29 00:00");
  assert.equal(recordInterval(night, new Date(2026, 11, 31, 8, 20).getTime()), "12/28 23:30 — 12/31 08:20");
  assert.equal(recordInterval(night, new Date(2027, 0, 1, 8, 20).getTime()), "2026/12/28 23:30 — 2027/01/01 08:20");
});
