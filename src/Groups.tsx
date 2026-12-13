import { useState } from "react";
import { useActions } from "./context";
import { groupBook, type Book, type BookGroup } from "./model";
import { selectBook, update, useStore } from "./store";
import { saveGroups } from "./state/catalog";
import { Icon, IconButton, Modal, number } from "./ui";
import { Cover } from "./BookCover";
import { learnedCount } from "./state/catalog";

type DialogKind = "new" | "edit" | "add";
export function GroupCard({
  group,
  open,
}: {
  group: BookGroup;
  open: () => void;
}) {
  const s = useStore();
  const { members = [], total } = groupBook(group, s.books);
  const learned = members.reduce(
    (sum, b) => sum + learnedCount(b, s.progress),
    0,
  );
  const percent = Math.round((learned / Math.max(1, total)) * 100);
  const active = s.selected === group.id;
  return (
    <article className={"book-card group-card" + (active ? " selected" : "")}>
      <button
        type="button"
        className="book-open group-open"
        aria-label={"查看分组" + group.name}
        onClick={open}
      >
        <span className="folder-title">
          <Icon name="folder" size={17} />
          <strong title={group.name}>{group.name}</strong>
        </span>
        <div className="cover-tray" aria-hidden="true">
          {members.slice(0, members.length > 6 ? 5 : 6).map((b) => (
            <Cover key={b.id} book={b} small />
          ))}
          {members.length > 6 && (
            <span className="cover-count">+{members.length - 5}</span>
          )}
          {!members.length && (
            <span className="empty-folder">
              <Icon name="plus" size={14} />
              添加词库
            </span>
          )}
        </div>
        <span className="folder-summary">
          <span>
            <strong className="stat-number">{members.length}</strong> 本词库
          </span>
          <span>
            <strong className="stat-number">{number(total)}</strong> 词
          </span>
          {members.length > 0 && (
            <strong className="stat-number">{percent}%</strong>
          )}
        </span>
        <span className="progress-track">
          <i style={{ width: percent + "%" }} />
        </span>
      </button>
      <button
        className="card-select"
        disabled={!members.length}
        aria-label={"选择分组" + group.name}
        aria-pressed={active}
        title={members.length ? "设为当前词库" : "请先添加词库"}
        onClick={() => selectBook(group.id)}
      >
        {active ? <Icon name="check" size={12} /> : <span />}
      </button>
    </article>
  );
}

function GroupEditor({
  group,
  kind,
  close,
  created,
}: {
  group?: BookGroup;
  kind: DialogKind;
  close: () => void;
  created: (id: string) => void;
}) {
  const s = useStore();
  const [name, setName] = useState(group?.name ?? "");
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const books = s.books.filter(
    (b) =>
      !group?.bookIds.includes(b.id) &&
      [b.name, b.lang, b.cover]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const label = name.trim();
    if (!label) return setError("请输入分组名称");
    if (
      s.groups.some(
        (g) =>
          g.id !== group?.id && g.name.toLowerCase() === label.toLowerCase(),
      )
    )
      return setError("已有同名分组，请更换名称");
    const id = group?.id ?? "group-" + crypto.randomUUID();
    update((x) => {
      const valid = ids.filter((key) => x.books.some((b) => b.id === key));
      const groups = group
        ? x.groups.map((g) =>
            g.id === id
              ? { ...g, name: label, bookIds: [...g.bookIds, ...valid] }
              : g,
          )
        : [{ id, name: label, bookIds: valid }, ...x.groups];
      return saveGroups(x, groups);
    });
    if (group) close();
    else created(id);
  }
  return (
    <Modal
      title={
        kind === "new"
          ? "新建分组"
          : kind === "edit"
            ? "重命名分组"
            : "添加词库"
      }
      onClose={close}
    >
      <form className="group-form" onSubmit={submit}>
        <div className="modal-body group-fields">
          {kind !== "add" && (
            <label>
              分组名称
              <input
                aria-label="分组名称"
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                maxLength={60}
              />
            </label>
          )}
          {error && (
            <span className="inline-error" role="alert">
              {error}
            </span>
          )}
          {kind !== "edit" && (
            <>
              <div className="search-box">
                <Icon name="search" size={16} />
                <input
                  aria-label="查找可添加词库"
                  placeholder="搜索词库"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="book-picker">
                {books.map((b) => (
                  <label key={b.id}>
                    <input
                      type="checkbox"
                      aria-label={b.name}
                      checked={ids.includes(b.id)}
                      onChange={() =>
                        setIds((list) =>
                          list.includes(b.id)
                            ? list.filter((key) => key !== b.id)
                            : [...list, b.id],
                        )
                      }
                    />
                    <span>{b.name}</span>
                    <small>{b.lang}</small>
                  </label>
                ))}
                {!books.length && (
                  <p className="muted">
                    {search ? "没有匹配的词库" : "没有可添加的词库"}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
        <div className="modal-footer">
          {kind !== "edit" && (
            <span className="muted picker-count">已选 {ids.length} 本</span>
          )}
          <button type="button" className="button secondary" onClick={close}>
            取消
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={kind === "add" && !ids.length}
          >
            {kind === "new" ? "创建分组" : kind === "edit" ? "保存" : "添加"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function GroupDialog({
  id,
  close,
  created,
}: {
  id: string;
  close: () => void;
  created: (id: string) => void;
}) {
  const s = useStore(),
    a = useActions();
  const [editor, setEditor] = useState<DialogKind | null>(null);
  const [layout, setLayout] = useState("grid");
  const [drag, setDrag] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const group = s.groups.find((g) => g.id === id);
  if (id === "new")
    return <GroupEditor kind="new" close={close} created={created} />;
  if (!group) return null;
  if (editor)
    return (
      <GroupEditor
        group={group}
        kind={editor}
        close={() => setEditor(null)}
        created={created}
      />
    );
  const members = groupBook(group, s.books).members ?? [];
  function replace(ids: string[]) {
    update((x) =>
      saveGroups(
        x,
        x.groups.map((g) => (g.id === id ? { ...g, bookIds: ids } : g)),
      ),
    );
  }
  function move(key: string, index: number) {
    if (index < 0 || index >= members.length || members[index].id === key)
      return;
    const ids = members.map((b) => b.id).filter((v) => v !== key);
    ids.splice(index, 0, key);
    replace(ids);
  }
  function remove(book: Book) {
    replace(members.filter((b) => b.id !== book.id).map((b) => b.id));
  }
  function dissolve() {
    a.confirm(
      "解散分组？",
      "仅解散“" + group!.name + "”，保留全部原词库、学习进度和任务记录。",
      () => {
        update((x) =>
          saveGroups(
            x,
            x.groups.filter((g) => g.id !== id),
          ),
        );
        close();
      },
    );
  }
  return (
    <Modal title={group.name} wide onClose={close}>
      <div className="modal-body group-details">
        <div className="toolbar">
          <span className="muted">{members.length} 本词库</span>
          <IconButton
            name="edit"
            label="重命名分组"
            onClick={() => setEditor("edit")}
          />
          <IconButton name="trash" label="解散分组" onClick={dissolve} />
          <div className="toolbar-spacer" />
          <div className="segmented">
            <IconButton
              name="grid"
              label="组内卡片显示"
              active={layout === "grid"}
              onClick={() => setLayout("grid")}
            />
            <IconButton
              name="list"
              label="组内行式显示"
              active={layout === "list"}
              onClick={() => setLayout("list")}
            />
          </div>
          <button
            type="button"
            className="button primary"
            onClick={() => setEditor("add")}
          >
            <Icon name="plus" size={14} />
            添加词库
          </button>
        </div>
        <div className={"group-members " + layout}>
          {members.map((b, i) => (
            <article
              key={b.id}
              className={
                "group-member" + (target === b.id ? " drop-target" : "")
              }
              draggable
              onDragStart={(e) => {
                setDrag(b.id);
                e.dataTransfer.setData("text/plain", b.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (drag) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setTarget(b.id);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) move(drag, i);
                setDrag(null);
                setTarget(null);
              }}
              onDragEnd={() => {
                setDrag(null);
                setTarget(null);
              }}
            >
              <button
                className="rank-handle"
                title="拖动排序，或使用方向键、Home、End"
                aria-label={"排序" + b.name + "，第" + (i + 1) + "位"}
                onKeyDown={(e) => {
                  const index = (
                    {
                      ArrowUp: i - 1,
                      ArrowLeft: i - 1,
                      ArrowDown: i + 1,
                      ArrowRight: i + 1,
                      Home: 0,
                      End: members.length - 1,
                    } as Record<string, number>
                  )[e.key];
                  if (index === undefined) return;
                  e.preventDefault();
                  const node = e.currentTarget;
                  move(b.id, index);
                  requestAnimationFrame(() => {
                    node.focus();
                    node.scrollIntoView({ block: "nearest" });
                  });
                }}
              >
                <Icon name="grip" size={14} />
                {String(i + 1).padStart(2, "0")}
              </button>
              <button
                className="member-view"
                aria-label={"查看" + b.name}
                onClick={() => a.book(b)}
              >
                <Cover book={b} small />
                <span>
                  <strong title={b.name}>{b.name}</strong>
                  <small>
                    {b.lang}　{number(b.total)} 词
                  </small>
                </span>
              </button>
              <IconButton
                name="minus"
                label={"从分组移出" + b.name}
                onClick={() => remove(b)}
              />
            </article>
          ))}
          {!members.length && <p className="muted">暂无词库</p>}
        </div>
      </div>
    </Modal>
  );
}
