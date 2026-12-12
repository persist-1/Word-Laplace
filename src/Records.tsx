import { useEffect, useState } from "react";
import { useStore, type State } from "./store";
import { useActions } from "./context";
import { MonthPicker, Select } from "./Select";
import RecordFilterControl from "./RecordFilters";
import {
  defaultRecordFilters,
  matchesRecord,
  recordRangeLabel,
  time,
  recordInterval,
} from "./record-filtering";
import { Badge, Empty, Icon, IconButton, Modal, PageTitle, number } from "./ui";
import {
  finishRecord,
  directionLabels,
  type Answer,
  type Direction,
  type RecordItem,
  type Result,
} from "./model";
export function displayRecords(state: State): RecordItem[] {
  const session = state.session;
  if (!session || session.phase === "done") return state.records;
  const live = { ...finishRecord(session), ended: undefined, status: "进行中" };
  if (session.mode === "learn") {
    live.newCount = session.all.filter(
      (c) => c.kind === "new" && session.completed.includes(c.word.id),
    ).length;
    live.reviewCount = session.all.filter(
      (c) => c.kind === "review" && session.completed.includes(c.word.id),
    ).length;
  }
  return [live, ...state.records.filter((r) => r.id !== session.id)];
}
const labels: Record<Result, string> = {
  correct: "正确",
  wrong: "错误",
  unknown: "不知道",
  unanswered: "未答",
};
const date = (v: number) =>
  new Date(v).toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" });
export default function Records({
  focusId = "",
  onLocated,
}: {
  focusId?: string;
  onLocated?: () => void;
}) {
  const s = useStore(),
    a = useActions();
  const [filters, setFilters] = useState(() => defaultRecordFilters()),
    [search, setSearch] = useState(""),
    [layout, setLayout] = useState("list"),
    [page, setPage] = useState(1),
    [size, setSize] = useState(6);
  const allRecords = displayRecords(s);
  const records = allRecords.filter(
    (r) =>
      matchesRecord(r, filters) &&
      r.bookName
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase().trim()),
  );
  const pages = Math.max(1, Math.ceil(records.length / size)),
    currentPage = Math.min(page, pages);
  useEffect(() => {
    if (!focusId) return;
    setFilters(defaultRecordFilters("all"));
    setSearch("");
    const index = allRecords.findIndex((record) => record.id === focusId);
    if (index >= 0) setPage(Math.floor(index / size) + 1);
  }, [focusId]);
  useEffect(() => {
    if (!focusId) return;
    const row = document.getElementById(`record-${focusId}`);
    if (row) {
      row.scrollIntoView({ block: "center" });
      row.focus();
      onLocated?.();
    }
  }, [focusId, currentPage, filters, search]);
  return (
    <>
      <PageTitle
        title="任务记录"
        count={`${recordRangeLabel(filters)} · ${records.length} 条`}
      />
      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" />
          <input
            aria-label="查找任务"
            placeholder="按词库名称查找"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <RecordFilterControl
          value={filters}
          onChange={(value) => {
            setFilters(value);
            setPage(1);
          }}
          books={[
            ...new Map(
              [
                ...s.books,
                ...s.groups,
                ...allRecords
                  .filter((r) => r.group)
                  .map((r) => ({ id: r.bookId, name: r.bookName })),
              ].map((b) => [b.id, b]),
            ).values(),
          ]}
        />
        <div className="toolbar-spacer" />
        <div className="segmented">
          <IconButton
            name="grid"
            label="任务卡片显示"
            active={layout === "grid"}
            onClick={() => setLayout("grid")}
          />
          <IconButton
            name="list"
            label="任务行式显示"
            active={layout === "list"}
            onClick={() => setLayout("list")}
          />
        </div>
      </div>
      <div className={`records-list ${layout === "grid" ? "record-grid" : ""}`}>
        {layout === "list" ? (
          <div className="record-columns">
            <span>任务 / 词库</span>
            <span>开始时间</span>
            <span>词数</span>
            <span>状态</span>
            <span />
          </div>
        ) : null}
        {records.length ? (
          records
            .slice((currentPage - 1) * size, currentPage * size)
            .map((r) => (
              <button
                className={`record-row ${layout === "grid" ? "record-card" : ""}`}
                id={`record-${r.id}`}
                key={r.id}
                onClick={() => a.report(r)}
              >
                <span className="record-name">
                  <span className={`record-icon ${r.mode}`}>
                    <Icon name={r.mode === "learn" ? "book" : "test"} />
                  </span>
                  <span>
                    <strong>{r.bookName}</strong>
                    <small>
                      {r.mode === "learn" ? "学习记录" : "独立测试"}
                    </small>
                  </span>
                </span>
                <span className="record-date">
                  {date(r.started)}
                  <small>{time(r.started)}</small>
                </span>
                <span className="tabular record-word-count">
                  {r.mode === "learn" ? (
                    <>
                      <strong className="stat-number">
                        {r.newCount + r.reviewCount}
                      </strong>
                      <small>
                        {" "}
                        / <strong className="stat-number">
                          {r.total}
                        </strong>{" "}
                        词完成
                      </small>
                    </>
                  ) : (
                    <>
                      <strong className="stat-number">
                        {
                          r.answers.filter(
                            (answer) => answer.result !== "unanswered",
                          ).length
                        }
                      </strong>
                      <small>
                        {" "}
                        /{" "}
                        <strong className="stat-number">
                          {number(r.total)}
                        </strong>{" "}
                        词已答
                      </small>
                    </>
                  )}
                </span>
                <span>
                  <Badge tone={r.status === "已完成" ? "success" : "neutral"}>
                    {r.status}
                  </Badge>
                </span>
                <Icon name="chevron" size={16} />
              </button>
            ))
        ) : (
          <div className="records-empty">
            <Empty
              title={
                !allRecords.length
                  ? "暂无任务记录"
                  : filters.range === "today" &&
                      !search &&
                      filters.book === "all" &&
                      filters.types.length === 2 &&
                      filters.statuses.length === 4
                    ? "今天暂无任务记录"
                    : "暂无符合条件的记录"
              }
            />
            {allRecords.length ? (
              <button
                className="button secondary"
                onClick={() => {
                  setFilters(defaultRecordFilters("all"));
                  setSearch("");
                  setPage(1);
                }}
              >
                查看全部记录
              </button>
            ) : null}
          </div>
        )}
      </div>
      <div className="pagination record-pagination">
        <span>
          <strong className="stat-number">{records.length}</strong> 条记录
        </span>
        <div>
          <Select
            label="每页任务数量"
            value={String(size)}
            onChange={(value) => {
              setSize(Number(value));
              setPage(1);
            }}
            options={[6, 12, 30, 90, 150].map((n) => ({
              value: String(n),
              label: `${n} 条 / 页`,
            }))}
          />
          <IconButton
            name="back"
            label="上一页任务"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          />
          <span aria-label="任务页码">
            {currentPage} / {pages}
          </span>
          <IconButton
            name="chevron"
            label="下一页任务"
            disabled={currentPage >= pages}
            onClick={() => setPage(currentPage + 1)}
          />
        </div>
      </div>
    </>
  );
}
function Donut({ record }: { record: RecordItem }) {
  const counts = Object.fromEntries(
    (Object.keys(labels) as Result[]).map((key) => [
      key,
      record.answers.filter((a) => a.result === key).length,
    ]),
  ) as Record<Result, number>;
  const total = record.total || 1;
  let cursor = 0;
  const colors: Record<Result, string> = {
    correct: "var(--success)",
    wrong: "var(--destructive)",
    unknown: "var(--warning)",
    unanswered: "var(--unanswered)",
  };
  const segments = (Object.keys(labels) as Result[]).map((key) => {
    const start = cursor;
    cursor += (counts[key] / total) * 100;
    return `${colors[key]} ${start}% ${cursor}%`;
  });
  return (
    <div className="report-summary">
      <div
        className="donut"
        role="img"
        aria-label={`正确率 ${Math.round((counts.correct / total) * 100)}%`}
        style={{ background: `conic-gradient(${segments.join(",")})` }}
      >
        <div>
          <strong>
            {Math.round((counts.correct / total) * 100)}
            <span>%</span>
          </strong>
          <small>正确率</small>
        </div>
      </div>
      <div className="report-counts">
        {(Object.keys(labels) as Result[]).map((key) => (
          <div key={key}>
            <span className={`status-dot ${key}`} />
            <span>{labels[key]}</span>
            <strong>{counts[key]}</strong>
          </div>
        ))}
      </div>
      <div className="report-metadata">
        <div>
          <span>测试总词数</span>
          <strong>{number(record.total)}</strong>
        </div>
        <div>
          <span>已答词数</span>
          <strong>
            {number(
              record.answers.filter((a) => a.result !== "unanswered").length,
            )}
          </strong>
        </div>
        <div>
          <span>开始时间</span>
          <strong>{time(record.started)}</strong>
        </div>
      </div>
    </div>
  );
}
export type RetestSelection = {
  wordIds: string[];
  merge?: boolean;
  linked?: Map<string, string[]>;
  filter: string;
  direction: Direction;
};
export function RecordDialog({
  record,
  onClose,
  onLocate,
  onRetest,
}: {
  record: RecordItem;
  onClose: () => void;
  onLocate?: () => void;
  onRetest?: (selection: RetestSelection) => void;
}) {
  const [filter, setFilter] = useState("全部单词"),
    [layout, setLayout] = useState("list"),
    [page, setPage] = useState(1),
    [size, setSize] = useState(30);
  const answered = record.answers.filter((a) => a.result !== "unanswered");
  function origins(word: Answer["word"]) {
    if (!record.group) return null;
    const ids = word.linked ?? [word.id];
    const names = record.group.members
      .filter((b) => ids.some((id) => id.startsWith(b.id + ":")))
      .map((b) => b.name);
    return <small className="word-origins">{names.join("、")}</small>;
  }
  const longest = answered.toSorted((a, b) => b.ms - a.ms)[0],
    shortest = answered.toSorted((a, b) => a.ms - b.ms)[0];
  let list: Answer[] = record.answers;
  if (filter === "耗时最高") list = longest ? [longest] : [];
  else if (filter === "耗时最低") list = shortest ? [shortest] : [];
  else if (filter !== "全部单词")
    list = list.filter((x) => labels[x.result] === filter);
  return (
    <Modal
      title={record.mode === "learn" ? "学习记录" : "测试报告"}
      wide
      onClose={onClose}
    >
      <div
        className={`modal-body report-body ${record.mode === "learn" && !record.answers.length ? "learning-only-report" : ""}`}
      >
        <div className="report-title">
          <div>
            <h3>{record.bookName}</h3>
            <span className="muted">
              {recordInterval(record.started, record.ended)}
            </span>
          </div>
          <Badge tone={record.status === "已完成" ? "success" : "neutral"}>
            {record.status}
          </Badge>
        </div>
        {onLocate ? (
          <button className="locate-record" onClick={onLocate}>
            在任务记录中查看
            <Icon name="arrow" size={14} />
          </button>
        ) : null}
        {record.reason ? (
          <p className="record-reason">{record.reason} · 进度和作答已保存</p>
        ) : null}
        {record.mode === "test" ? (
          <Donut record={record} />
        ) : (
          <div className="learning-record-summary">
            <div>
              <span>新学词汇</span>
              <strong>
                {record.newCount}
                <small> 词</small>
              </strong>
            </div>
            <div>
              <span>复习词汇</span>
              <strong>
                {record.reviewCount}
                <small> 词</small>
              </strong>
            </div>
            <div>
              <span>学习检验</span>
              <strong>
                {record.checks?.length === 0
                  ? "已跳过"
                  : record.phase === "learn"
                    ? "未开始"
                    : record.phase === "quiz" && record.status === "进行中"
                      ? "进行中"
                      : record.status === "已完成"
                        ? "已完成"
                        : "未完成"}
              </strong>
            </div>
          </div>
        )}
        {record.mode === "learn" && record.words?.length ? (
          <details className="disclosure learning-word-details">
            <summary>
              学习进度 · {record.newCount + record.reviewCount} / {record.total}{" "}
              词完成
            </summary>
            <div className="learning-word-list">
              {record.words.map((card) => (
                <div key={card.word.id}>
                  <strong>{card.word.text}</strong>
                  <span>
                    {card.word.meaning}
                    {origins(card.word)}
                  </span>
                  <small>
                    {card.kind === "new" ? "新词" : "复习"} ·{" "}
                    {card.excluded && !card.completed
                      ? "已标熟，跳过"
                      : card.completed
                        ? "已完成"
                        : card.stage === 2
                          ? "待再次确认"
                          : card.stage === 1
                            ? "待巩固"
                            : "未完成"}
                  </small>
                </div>
              ))}
            </div>
          </details>
        ) : null}
        {record.mode === "test" && longest ? (
          <div className="timing-row">
            <span>
              <Icon name="clock" size={15} />
              最长 <strong>{longest.word.text}</strong>{" "}
              {(longest.ms / 1000).toFixed(1)}s
            </span>
            <span>
              最短 <strong>{shortest.word.text}</strong>{" "}
              {(shortest.ms / 1000).toFixed(1)}s
            </span>
          </div>
        ) : null}
        {record.mode === "test" || record.answers.length ? (
          <>
            <div className="toolbar report-toolbar">
              <Select
                label="筛选测试结果"
                value={filter}
                onChange={(value) => {
                  setFilter(value);
                  setPage(1);
                }}
                options={[
                  "全部单词",
                  "正确",
                  "错误",
                  "不知道",
                  "未答",
                  "耗时最高",
                  "耗时最低",
                ]}
              />
              <span className="muted">{list.length} 条</span>
              <div className="toolbar-spacer" />
              {record.mode === "test" && onRetest ? (
                <button
                  className="button primary"
                  disabled={!list.length}
                  onClick={() =>
                    onRetest({
                      wordIds: [...new Set(list.map(({ word }) => word.id))],
                      filter,
                      direction: list[0].direction,
                      merge: record.group?.merge,
                      linked: record.group?.merge
                        ? new Map(
                            list.map(({ word }) => [
                              word.id,
                              word.linked ?? [word.id],
                            ]),
                          )
                        : undefined,
                    })
                  }
                >
                  <Icon name="test" size={15} />
                  测试筛选词
                </button>
              ) : null}
              <div className="segmented">
                <IconButton
                  name="grid"
                  label="报告卡片显示"
                  active={layout === "grid"}
                  onClick={() => setLayout("grid")}
                />
                <IconButton
                  name="list"
                  label="报告行式显示"
                  active={layout === "list"}
                  onClick={() => setLayout("list")}
                />
              </div>
            </div>
            <div className={`answer-list ${layout}`}>
              {list.slice((page - 1) * size, page * size).map((answer, i) => (
                <div
                  className={`answer-row result-${answer.result}`}
                  key={`${answer.word.id}-${answer.direction}-${i}`}
                >
                  <div>
                    <strong className="word-text">{answer.word.text}</strong>
                    <small>{answer.word.meaning}</small>
                    {origins(answer.word)}
                  </div>
                  <div className="answer-choice">
                    <small>{directionLabels[answer.direction]}</small>
                    <span>
                      {answer.result === "unanswered"
                        ? "—"
                        : answer.result === "unknown"
                          ? "不知道"
                          : answer.choice}
                    </span>
                    {answer.result === "wrong" ? (
                      <small>正确：{answer.correct}</small>
                    ) : null}
                  </div>
                  <Badge tone={answer.result}>{labels[answer.result]}</Badge>
                  <span className="answer-time">
                    {answer.result === "unanswered"
                      ? "—"
                      : `${(answer.ms / 1000).toFixed(1)}s`}
                  </span>
                </div>
              ))}
            </div>
            {!list.length ? (
              <Empty
                title={
                  record.mode === "learn" && !record.answers.length
                    ? "暂无学习检验作答"
                    : "没有符合条件的单词"
                }
              />
            ) : null}
            <div className="pagination">
              <span>{list.length} 条结果</span>
              <div>
                <Select
                  label="每页结果数量"
                  value={String(size)}
                  onChange={(value) => {
                    setSize(Number(value));
                    setPage(1);
                  }}
                  options={[30, 90, 150].map((n) => ({
                    value: String(n),
                    label: `${n} 条 / 页`,
                  }))}
                />
                <IconButton
                  name="back"
                  label="上一页结果"
                  disabled={page === 1}
                  onClick={() => setPage((x) => x - 1)}
                />
                <span>
                  {page} / {Math.max(1, Math.ceil(list.length / size))}
                </span>
                <IconButton
                  name="chevron"
                  label="下一页结果"
                  disabled={page * size >= list.length}
                  onClick={() => setPage((x) => x + 1)}
                />
              </div>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
export function Calendar() {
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
  const allRecords = displayRecords(s);
  const records = allRecords.filter((r) => {
    const d = new Date(r.started);
    return (
      d.getFullYear() === year && d.getMonth() === mo && d.getDate() === day
    );
  });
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
              const count = valid
                ? allRecords.filter((r) => {
                    const d = new Date(r.started);
                    return (
                      d.getFullYear() === year &&
                      d.getMonth() === mo &&
                      d.getDate() === n
                    );
                  }).length
                : 0;
              return (
                <button
                  key={i}
                  disabled={!valid}
                  className={`${day === n ? "selected" : ""} ${n === 2 && mo === 10 ? "today" : ""}`}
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
