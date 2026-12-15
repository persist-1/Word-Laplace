import { PitchAccent } from "../PitchAccent";
import { useState } from "react";
import { Select } from "../Select";
import { time, recordInterval } from "../record-filtering";
import { Badge, Empty, Icon, IconButton, Modal, number } from "../ui";
import {
  directionLabels,
  type Answer,
  type Direction,
  type RecordItem,
  type Result,
} from "../model";
const labels: Record<Result, string> = {
  correct: "正确",
  wrong: "错误",
  unknown: "不知道",
  unanswered: "未答",
};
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

  function origins(word: Answer["word"]) {
    if (!record.group) return null;
    const ids = word.linked ?? [word.id];
    const names = record.group.members
      .filter((b) => ids.some((id) => id.startsWith(b.id + ":")))
      .map((b) => b.name);
    return <small className="word-origins">{names.join("、")}</small>;
  }
  let longest: Answer | undefined, shortest: Answer | undefined;
  for (const answer of record.answers) {
    if (answer.result === "unanswered") continue;
    if (!longest || answer.ms > longest.ms) longest = answer;
    if (!shortest || answer.ms < shortest.ms) shortest = answer;
  }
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
                  <strong>
                    {card.word.text}
                    <PitchAccent word={card.word} />
                  </strong>
                  <span>
                    {card.word.reading &&
                    card.word.reading !== card.word.text &&
                    card.word.reading !== card.word.meaning
                      ? card.word.reading + " · "
                      : ""}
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
        {record.mode === "test" && longest && shortest ? (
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
                    <strong className="word-text">
                      {answer.word.text}
                      <PitchAccent word={answer.word} />
                    </strong>
                    <small>
                      {[
                        answer.word.reading !== answer.word.text &&
                        answer.word.reading !== answer.word.meaning
                          ? answer.word.reading
                          : "",
                        answer.word.meaning,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {origins(answer.word)}
                  </div>
                  <div className="answer-choice">
                    <small>
                      {answer.word.type === "script" &&
                      answer.direction === "foreign"
                        ? "文字 → 读音"
                        : answer.word.type === "script" &&
                            answer.direction === "chinese"
                          ? "读音 → 文字"
                          : directionLabels[answer.direction]}
                    </small>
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
