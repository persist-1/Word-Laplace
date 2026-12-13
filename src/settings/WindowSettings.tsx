import { useEffect, useState, useRef, type CSSProperties } from "react";
import { update, useStore } from "../store";
import { Icon } from "../ui";
import {
  themes,
  fontSizes,
  chineseFonts,
  type WindowKind,
  type WindowAppearance,
} from "../preferences";
import { Select } from "../Select";
import { SettingsSubtabs, windowTabs, type PanelProps } from "./Subtabs";
export function WindowSettings({
  value: windowTab,
  onChange: setWindowTab,
}: PanelProps) {
  const s = useStore();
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
  }, [windowTab]);
  async function configureChineseFont(value: typeof appearance.chineseFont) {
    const request = ++fontRequest.current;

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
    patch({ chineseFont: value });
    setFontStatus("idle");
  }

  function patch(changes: Partial<WindowAppearance>) {
    update((state) => ({
      ...state,
      windowAppearance: {
        ...state.windowAppearance,
        [windowKind]: { ...state.windowAppearance[windowKind], ...changes },
      },
    }));
  }
  return (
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
                        patch({ opacity: Number(e.target.value) })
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
                      patch({
                        readabilityEnabled:
                          appearance.readabilityEnabled === false,
                      })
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
                        patch({ fontSize });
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
                      <div className="font-load-status error-text" role="alert">
                        <span>字体载入失败</span>
                        <button
                          onClick={() => void configureChineseFont("zhuque")}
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
                            tabIndex={appearance.theme === theme.id ? 0 : -1}
                            aria-label={theme.name}
                            className={`theme-option ${appearance.theme === theme.id ? "selected" : ""}`}
                            onClick={() => patch({ theme: theme.id })}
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
                              patch({ theme: themes[next].id });
                              event.currentTarget
                                .closest("[role=radiogroup]")
                                ?.querySelectorAll<HTMLButtonElement>(
                                  "[role=radio]",
                                )
                                [next]?.focus();
                            }}
                          >
                            <span className="theme-swatches" aria-hidden="true">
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
  );
}
