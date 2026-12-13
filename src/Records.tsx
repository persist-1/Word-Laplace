import { useEffect, useState } from "react";
import { useStore } from "./store";
import { useActions } from "./context";
import { Select } from "./Select";
import RecordFilterControl from "./RecordFilters";
import {
  defaultRecordFilters,
  matchesRecord,
  recordRangeLabel,
  time,
} from "./record-filtering";
import { Badge, Empty, Icon, IconButton, PageTitle, number } from "./ui";
import { displayRecords } from "./records/queries";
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
