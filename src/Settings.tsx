import { useEffect, useRef, useState, type CSSProperties } from "react";
import { update, useStore } from "./store";
import {
  chordFromEvent,
  shortcutDefinitions,
  themes,
  fontSizes,
  chineseFonts,
  type WindowKind,
} from "./preferences";
import { MotionSettings } from "./learning-motion";
import { useActions } from "./context";
import { Icon, KeyCaps, PageTitle } from "./ui";
import { Select } from "./Select";
import { ScopeSelect } from "./ScopeSelect";
import { checkDirections, learningChecks, directionLabels } from "./model";
const studyTabs = ["学习配置", "测试配置", "通用"];
const windowTabs = ["主窗口", "小窗口", "通用"];

function SettingsSubtabs({
  id,
  label,
  items,
  value,
  onChange,
}: {
  id: string;
  label: string;
  items: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      className="segmented text-segments shortcut-tabs"
      role="tablist"
      aria-label={label}
    >
      {items.map((item, index) => (
        <button
          key={item}
          id={id + "-tab-" + index}
          role="tab"
          aria-controls={id + "-panel"}
          aria-selected={value === item}
          tabIndex={value === item ? 0 : -1}
          className={value === item ? "active" : ""}
          onClick={() => onChange(item)}
          onKeyDown={(event) => {
            const next = (
              {
                ArrowRight: (index + 1) % items.length,
                ArrowLeft: (index + items.length - 1) % items.length,
                Home: 0,
                End: items.length - 1,
              } as Record<string, number>
            )[event.key];
            if (next === undefined) return;
            event.preventDefault();
            onChange(items[next]);
            document.getElementById(id + "-tab-" + next)?.focus();
          }}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
export default function Settings({
  windowConfigRequest = 0,
}: {
  windowConfigRequest?: number;
}) {
  const s = useStore(),
    a = useActions(),
    [tab, setTab] = useState("学测配置"),
    [studyTab, setStudyTab] = useState(studyTabs[0]),
    [editing, setEditing] = useState<string | null>(null),
    [shortcutTab, setShortcutTab] = useState("主窗口"),
    [windowTab, setWindowTab] = useState("主窗口");
  const motionKey = studyTab === "测试配置" ? "testMotion" : "learningMotion";
  const windowKind: WindowKind = windowTab === "小窗口" ? "mini" : "main";
  const appearance = s.windowAppearance[windowKind];
  const [fontStatus, setFontStatus] = useState<"idle" | "loading" | "error">(
    "idle",
  );
  const fontRequest = useRef(0);
  useEffect(() => {
    fontRequest.current++;
    setFontStatus("idle");
    return () => {
      fontRequest.current++;
    };
  }, [windowTab, tab]);
  async function configureChineseFont(value: typeof appearance.chineseFont) {
    const request = ++fontRequest.current;
    const target = windowKind;
    if (value === "zhuque") {
      setFontStatus("loading");
      try {
        const loaded = await document.fonts.load(
          '14px "Lapace Zhuque Chinese"',
          "中文学习",
        );
        if (!loaded.length) throw new Error("Font unavailable");
      } catch {
        if (request === fontRequest.current) setFontStatus("error");
        return;
      }
    }
    if (request !== fontRequest.current) return;
    update((state) => ({
      ...state,
      windowAppearance: {
        ...state.windowAppearance,
        [target]: { ...state.windowAppearance[target], chineseFont: value },
      },
    }));
    setFontStatus("idle");
  }
  useEffect(() => {
    if (windowConfigRequest > 0) {
      setTab("窗口配置");
      setWindowTab("主窗口");
    }
  }, [windowConfigRequest]);
  useEffect(() => {
    void window.desktop?.command(editing ? "pause-shortcuts" : "shortcuts");
  }, [editing]);
  useEffect(
    () => () => {
      void window.desktop?.command("shortcuts");
    },
    [],
  );
  function configureOpacity(value: number) {
    update((x) => ({
      ...x,
      windowAppearance: {
        ...x.windowAppearance,
        [windowKind]: { ...x.windowAppearance[windowKind], opacity: value },
      },
    }));
  }
  function configureTheme(theme: typeof appearance.theme) {
    update((x) => ({
      ...x,
      windowAppearance: {
        ...x.windowAppearance,
        [windowKind]: { ...x.windowAppearance[windowKind], theme },
      },
    }));
  }
  return (
    <>
      <PageTitle title="设置" />
      <div className="segmented text-segments settings-tabs">
        {["学测配置", "窗口配置", "状态与快捷键"].map((x) => (
          <button
            key={x}
            onClick={() => setTab(x)}
            className={tab === x ? "active" : ""}
          >
            {x}
          </button>
        ))}
      </div>
      {tab === "学测配置" ? (
        <div className="settings-panel">
          <SettingsSubtabs
            id="study"
            label="学测配置栏目"
            items={studyTabs}
            value={studyTab}
            onChange={setStudyTab}
          />
          <div
            id="study-panel"
            role="tabpanel"
            aria-labelledby={"study-tab-" + studyTabs.indexOf(studyTab)}
            className={
              studyTab === "通用" ? "study-general" : "learning-settings"
            }
          >
            {studyTab === "通用" ? (
              <>
                <div className="setting-row">
                  <div>
                    <strong>默认词库</strong>
                  </div>
                  <ScopeSelect
                    label="默认词库"
                    className="settings-book-select"
                  />
                </div>
                <label className="setting-row merge-setting">
                  <strong>
                    合并重复词汇
                    <small>
                      仅限分组，同写法同释义只出一次，学习进度同步到原词库
                    </small>
                  </strong>
                  <input
                    type="checkbox"
                    aria-label="合并重复词汇"
                    checked={s.mergeDuplicates}
                    onChange={() =>
                      update((x) => ({
                        ...x,
                        mergeDuplicates: !x.mergeDuplicates,
                      }))
                    }
                  />
                </label>
              </>
            ) : (
              <>
                <section className="learning-defaults" aria-label={studyTab}>
                  {studyTab === "学习配置" ? (
                    <>
                      <div className="setting-row learning-counts">
                        <label htmlFor="default-new-count">
                          <strong>默认新词数量</strong>
                          <input
                            id="default-new-count"
                            type="number"
                            min="0"
                            step="1"
                            value={s.learningDefaults.newCount}
                            onChange={(event) =>
                              update((x) => ({
                                ...x,
                                learningDefaults: {
                                  ...x.learningDefaults,
                                  newCount: Math.max(
                                    0,
                                    Math.trunc(Number(event.target.value) || 0),
                                  ),
                                },
                              }))
                            }
                          />
                        </label>
                        <label htmlFor="default-review-count">
                          <strong>默认复习数量</strong>
                          <input
                            id="default-review-count"
                            type="number"
                            min="0"
                            step="1"
                            value={s.learningDefaults.reviewCount}
                            onChange={(event) =>
                              update((x) => ({
                                ...x,
                                learningDefaults: {
                                  ...x.learningDefaults,
                                  reviewCount: Math.max(
                                    0,
                                    Math.trunc(Number(event.target.value) || 0),
                                  ),
                                },
                              }))
                            }
                          />
                        </label>
                      </div>
                      <fieldset className="learning-checks">
                        <legend>
                          学习检验
                          <span aria-live="polite">
                            {s.learningChecks.length
                              ? `每词 ${checkDirections(s.learningChecks).length} 题`
                              : "跳过检验"}
                          </span>
                        </legend>
                        <div className="filter-choices">
                          {learningChecks.map(({ id, label }) => (
                            <label key={id}>
                              <input
                                type="checkbox"
                                checked={s.learningChecks.includes(id)}
                                onChange={() =>
                                  update((state) => ({
                                    ...state,
                                    learningChecks:
                                      state.learningChecks.includes(id)
                                        ? state.learningChecks.filter(
                                            (key) => key !== id,
                                          )
                                        : [...state.learningChecks, id],
                                  }))
                                }
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    </>
                  ) : (
                    <>
                      {(
                        [
                          ["scope", "词汇范围", ["已学词汇", "全部词汇"]],
                          ["order", "出题顺序", ["乱序测试", "顺序测试"]],
                          [
                            "direction",
                            "出题方向",
                            Object.entries(directionLabels).map(
                              ([value, label]) => ({ value, label }),
                            ),
                          ],
                        ] as const
                      ).map(([key, label, options]) => (
                        <div key={key} className="setting-row">
                          <strong>{label}</strong>
                          <Select
                            label={label}
                            options={options}
                            value={s.testDefaults[key]}
                            onChange={(value) =>
                              update((x) => ({
                                ...x,
                                testDefaults: {
                                  ...x.testDefaults,
                                  [key]: value,
                                },
                              }))
                            }
                          />
                        </div>
                      ))}
                    </>
                  )}
                </section>
                <MotionSettings
                  key={motionKey}
                  test={studyTab === "测试配置"}
                  value={s[motionKey]}
                  onChange={(value) =>
                    update((x) => ({ ...x, [motionKey]: value }))
                  }
                />
              </>
            )}
          </div>
        </div>
      ) : tab === "窗口配置" ? (
        <div className="settings-panel">
          <SettingsSubtabs
            id="window"
            label="窗口配置栏目"
            items={windowTabs}
            value={windowTab}
            onChange={setWindowTab}
          />
          <div
            id="window-panel"
            className="window-settings-content"
            role="tabpanel"
            aria-labelledby={`window-tab-${windowTabs.indexOf(windowTab)}`}
          >
            {windowTab !== "通用" ? (
              <>
                <section>
                  <div className="setting-row opacity-setting-row">
                    <div>
                      <strong>窗口透明度</strong>
                      <small>仅背景与组件底色，文字保持清晰</small>
                    </div>
                    <div className="opacity-setting-controls">
                      <div className="range-control">
                        <input
                          aria-label="窗口透明度"
                          type="range"
                          min=".05"
                          max="1"
                          step=".05"
                          value={appearance.opacity}
                          style={
                            {
                              "--range-progress": `${((appearance.opacity - 0.05) / 0.95) * 100}%`,
                            } as CSSProperties
                          }
                          onChange={(e) =>
                            configureOpacity(Number(e.target.value))
                          }
                        />
                        <output>{Math.round(appearance.opacity * 100)}%</output>
                      </div>
                      <button
                        type="button"
                        className="readability-switch"
                        role="switch"
                        aria-checked={appearance.readabilityEnabled !== false}
                        onClick={() =>
                          update((state) => ({
                            ...state,
                            windowAppearance: {
                              ...state.windowAppearance,
                              [windowKind]: {
                                ...state.windowAppearance[windowKind],
                                readabilityEnabled:
                                  state.windowAppearance[windowKind]
                                    .readabilityEnabled === false,
                              },
                            },
                          }))
                        }
                      >
                        低透明度增强{" "}
                        <span className="switch-track" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="setting-row typography-row">
                    <div className="typography-field">
                      <label htmlFor={`font-size-${windowKind}`}>
                        <strong>字体大小</strong>
                      </label>
                      <div className="font-size-control">
                        <input
                          id={`font-size-${windowKind}`}
                          aria-label="字体大小"
                          aria-valuetext={
                            fontSizes.find(
                              (size) => size.id === appearance.fontSize,
                            )?.name
                          }
                          type="range"
                          min="0"
                          max="2"
                          step="1"
                          style={
                            {
                              "--range-progress": `${fontSizes.findIndex((size) => size.id === appearance.fontSize) * 50}%`,
                            } as CSSProperties
                          }
                          value={fontSizes.findIndex(
                            (size) => size.id === appearance.fontSize,
                          )}
                          onChange={(event) => {
                            const fontSize =
                              fontSizes[Number(event.target.value)].id;
                            update((x) => ({
                              ...x,
                              windowAppearance: {
                                ...x.windowAppearance,
                                [windowKind]: {
                                  ...x.windowAppearance[windowKind],
                                  fontSize,
                                },
                              },
                            }));
                          }}
                        />
                        <div className="font-size-stops" aria-hidden="true">
                          {fontSizes.map((size) => (
                            <span
                              className={
                                appearance.fontSize === size.id ? "active" : ""
                              }
                              key={size.id}
                            >
                              {size.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="typography-field">
                      <strong>中文字体</strong>
                      <div className="chinese-font-control">
                        <Select
                          label="中文字体"
                          value={appearance.chineseFont}
                          options={chineseFonts.map((font) => ({
                            value: font.id,
                            label: font.name,
                          }))}
                          onChange={(value) =>
                            void configureChineseFont(
                              value as typeof appearance.chineseFont,
                            )
                          }
                        />
                        {fontStatus === "loading" ? (
                          <div className="font-load-status" role="status">
                            <span className="spinner" />
                            <span>载入字体</span>
                            <button
                              onClick={() => {
                                fontRequest.current++;
                                setFontStatus("idle");
                              }}
                            >
                              取消
                            </button>
                          </div>
                        ) : fontStatus === "error" ? (
                          <div
                            className="font-load-status error-text"
                            role="alert"
                          >
                            <span>字体载入失败</span>
                            <button
                              onClick={() =>
                                void configureChineseFont("zhuque")
                              }
                            >
                              重试
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </section>
                <section className="theme-section">
                  <h2>主题</h2>
                  <div
                    className="theme-columns"
                    role="radiogroup"
                    aria-label="主题"
                  >
                    {(
                      [
                        { id: "light", name: "浅色" },
                        { id: "dark", name: "深色" },
                      ] as const
                    ).map((group) => (
                      <section
                        className="theme-column"
                        key={group.id}
                        aria-label={`${group.name}主题`}
                      >
                        <h3>{group.name}</h3>
                        <div className="theme-options">
                          {themes
                            .filter((theme) => theme.group === group.id)
                            .map((theme) => (
                              <button
                                key={theme.id}
                                role="radio"
                                aria-checked={appearance.theme === theme.id}
                                tabIndex={
                                  appearance.theme === theme.id ? 0 : -1
                                }
                                aria-label={theme.name}
                                className={`theme-option ${appearance.theme === theme.id ? "selected" : ""}`}
                                onClick={() => configureTheme(theme.id)}
                                onKeyDown={(event) => {
                                  const index = themes.indexOf(theme);
                                  const next =
                                    event.key === "ArrowRight" ||
                                    event.key === "ArrowDown"
                                      ? (index + 1) % themes.length
                                      : event.key === "ArrowLeft" ||
                                          event.key === "ArrowUp"
                                        ? (index + themes.length - 1) %
                                          themes.length
                                        : event.key === "Home"
                                          ? 0
                                          : event.key === "End"
                                            ? themes.length - 1
                                            : -1;
                                  if (next < 0) return;
                                  event.preventDefault();
                                  configureTheme(themes[next].id);
                                  event.currentTarget
                                    .closest("[role=radiogroup]")
                                    ?.querySelectorAll<HTMLButtonElement>(
                                      "[role=radio]",
                                    )
                                    [next]?.focus();
                                }}
                              >
                                <span
                                  className="theme-swatches"
                                  aria-hidden="true"
                                >
                                  {[
                                    theme.action,
                                    theme.primary,
                                    theme.secondary,
                                  ].map((color) => (
                                    <i
                                      key={color}
                                      style={{ backgroundColor: color }}
                                    />
                                  ))}
                                </span>
                                <strong>{theme.name}</strong>
                                <small>{theme.description}</small>
                                {appearance.theme === theme.id ? (
                                  <Icon name="check" size={15} />
                                ) : null}
                              </button>
                            ))}
                        </div>
                      </section>
                    ))}
                  </div>
                </section>
              </>
            ) : (
              <>
                <details className="disclosure window-info">
                  <summary>窗口信息</summary>
                  <dl>
                    <div>
                      <dt>退出应用</dt>
                      <dd>托盘菜单 → 退出；最小化不退出</dd>
                    </div>
                  </dl>
                </details>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="settings-panel">
          <div
            className="segmented text-segments shortcut-tabs"
            role="tablist"
            aria-label="快捷键栏目"
          >
            {["主窗口", "小窗口", "通用"].map((group, index) => (
              <button
                key={group}
                id={`shortcut-tab-${index}`}
                role="tab"
                aria-selected={shortcutTab === group}
                aria-controls="shortcut-panel"
                tabIndex={shortcutTab === group ? 0 : -1}
                className={shortcutTab === group ? "active" : ""}
                onClick={() => {
                  setEditing(null);
                  setShortcutTab(group);
                }}
                onKeyDown={(event) => {
                  const groups = ["主窗口", "小窗口", "通用"];
                  const next =
                    event.key === "ArrowRight"
                      ? (index + 1) % 3
                      : event.key === "ArrowLeft"
                        ? (index + 2) % 3
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? 2
                            : -1;
                  if (next < 0) return;
                  event.preventDefault();
                  setEditing(null);
                  setShortcutTab(groups[next]);
                  document.getElementById(`shortcut-tab-${next}`)?.focus();
                }}
              >
                {group}
              </button>
            ))}
          </div>
          <section
            className="shortcut-group"
            id="shortcut-panel"
            role="tabpanel"
            aria-labelledby={`shortcut-tab-${["主窗口", "小窗口", "通用"].indexOf(shortcutTab)}`}
          >
            {shortcutDefinitions
              .filter((item) => item.group === shortcutTab)
              .map(({ id: key, label }) => (
                <div className="setting-row" key={key}>
                  <strong>{label}</strong>
                  <button
                    aria-label={`修改${label}快捷键`}
                    className={`shortcut ${editing === key ? "editing" : ""}`}
                    onClick={() => setEditing(key)}
                    onBlur={() => setEditing(null)}
                    onKeyDown={(e) => {
                      if (editing !== key) return;
                      e.preventDefault();
                      if (["Control", "Alt", "Shift", "Meta"].includes(e.key))
                        return;
                      if (e.key === "Escape") {
                        setEditing(null);
                        return;
                      }
                      if (!e.ctrlKey || !e.altKey) {
                        a.toast("请使用 Ctrl + Alt 组合键");
                        return;
                      }
                      e.stopPropagation();
                      const value = chordFromEvent(e.nativeEvent);
                      if (
                        Object.entries(s.shortcuts).some(
                          ([k, v]) => k !== key && v === value,
                        )
                      ) {
                        a.toast("该快捷键已被使用");
                        return;
                      }
                      update((x) => ({
                        ...x,
                        shortcuts: { ...x.shortcuts, [key]: value },
                      }));
                      void window.desktop
                        ?.command("shortcuts")
                        .then((result) => {
                          const status = result as Record<string, boolean>;
                          a.toast(
                            status?.[key] === false
                              ? "快捷键被其他应用占用，请更换"
                              : "快捷键已更新",
                          );
                        });
                      setEditing(null);
                    }}
                  >
                    {editing === key ? (
                      "请按组合键"
                    ) : (
                      <KeyCaps keys={s.shortcuts[key]?.split("+") || []} />
                    )}
                  </button>
                </div>
              ))}
            {shortcutTab === "小窗口" ? (
              <div className="setting-row">
                <strong>小窗作答</strong>
                <span className="shortcut readonly">
                  <KeyCaps keys={["1", "2", "3", "4"]} separator="/" />
                </span>
              </div>
            ) : null}
          </section>
          <details className="disclosure">
            <summary>快捷键说明</summary>
            <p>
              小窗获得焦点时可按数字作答；输入文字时不触发。全局快捷键在桌面版中生效，被其他应用占用时会提示冲突。
            </p>
          </details>
        </div>
      )}
    </>
  );
}
