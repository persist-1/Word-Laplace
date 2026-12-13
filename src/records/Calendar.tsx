import { useState } from "react";
import { useStore } from "../store";
import { useActions } from "../context";
import { MonthPicker } from "../Select";
import { Empty, Icon, PageTitle } from "../ui";
import { time } from "../record-filtering";
import { calendarMonth, displayRecords } from "./queries";
export default function Calendar() {
  const s = useStore(),
    a = useActions();
  const [month, setMonth] = useState(
      () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    ),
    [day, setDay] = useState(() => new Date().getDate());
  const year = month.getFullYear(),
    mo = month.getMonth(),
    days = new Date(year, mo + 1, 0).getDate(),
    offset = (new Date(year, mo, 1).getDay() + 6) % 7;
  const { days: byDay, today } = calendarMonth(displayRecords(s), year, mo);
  const records = byDay.get(day) ?? [];
  const totalDays = Array.from(
    { length: Math.ceil((days + offset) / 7) * 7 },
    (_, i) => i - offset + 1,
  );
  return (
    <>
      <PageTitle title="日程记录">
        <MonthPicker
          value={month}
          onChange={(value) => {
            setMonth(value);
            setDay(1);
          }}
        />
      </PageTitle>
      <div className="calendar-layout">
        <div className="calendar-panel">
          <div className="weekdays">
            {["一", "二", "三", "四", "五", "六", "日"].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          <div className="calendar-grid">
            {totalDays.map((n, i) => {
              const valid = n > 0 && n <= days;
              const count = byDay.get(n)?.length ?? 0;
              return (
                <button
                  key={i}
                  disabled={!valid}
                  className={`${day === n ? "selected" : ""} ${n === today ? "today" : ""}`}
                  onClick={() => setDay(n)}
                >
                  <span>{valid ? n : ""}</span>
                  {count ? (
                    <small>
                      <strong className="stat-number">{count}</strong> 条记录
                    </small>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="calendar-legend">
            <span className="status-dot today-dot" />
            今天
          </div>
        </div>
        <aside className="day-records">
          <div className="day-summary">
            <div className="day-title">
              <strong>
                {mo + 1} 月 {day} 日
              </strong>
              <span>
                <strong className="stat-number">{records.length}</strong> 条记录
              </span>
            </div>
            <div className="day-stats">
              <div>
                <span>新学</span>
                <strong>
                  {records
                    .filter((r) => r.mode === "learn")
                    .reduce((sum, r) => sum + r.newCount, 0)}
                  <small> 词</small>
                </strong>
              </div>
              <div>
                <span>复习</span>
                <strong>
                  {records
                    .filter((r) => r.mode === "learn")
                    .reduce((sum, r) => sum + r.reviewCount, 0)}
                  <small> 词</small>
                </strong>
              </div>
            </div>
          </div>
          <div
            className="day-record-list"
            tabIndex={0}
            aria-label="当天任务记录"
          >
            {records.length ? (
              records.map((r) => (
                <button
                  key={r.id}
                  className="day-record"
                  onClick={() => a.report(r, true)}
                >
                  <span className={`record-icon ${r.mode}`}>
                    <Icon name={r.mode === "learn" ? "book" : "test"} />
                  </span>
                  <div>
                    <strong>{r.bookName}</strong>
                    <small>
                      {time(r.started)} · {r.mode === "learn" ? "学习" : "测试"}
                    </small>
                  </div>
                  <Icon name="chevron" size={15} />
                </button>
              ))
            ) : (
              <Empty title="这一天暂无记录" />
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
