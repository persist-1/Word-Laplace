import { useEffect, useState } from "react";
import { update, useStore } from "../store";
import { chordFromEvent, shortcutDefinitions } from "../preferences";
import { useActions } from "../context";
import { KeyCaps } from "../ui";
import { SettingsSubtabs, windowTabs, type PanelProps } from "./Subtabs";
export function ShortcutSettings({ value: shortcutTab, onChange }: PanelProps) {
  const s = useStore(),
    a = useActions();
  const [editing, setEditing] = useState<string | null>(null);
  // Only intercept global shortcuts while recording a replacement.
  useEffect(() => {
    const desktop = window.desktop;
    if (!editing || !desktop) return;
    void desktop.command("pause-shortcuts");
    return () => {
      void desktop.command("shortcuts");
    };
  }, [editing]);
  return (
    <div className="settings-panel">
      <SettingsSubtabs
        id="shortcut"
        label="快捷键栏目"
        items={windowTabs}
        value={shortcutTab}
        onChange={(group) => {
          setEditing(null);
          onChange(group);
        }}
      />
      <section
        className="shortcut-group"
        id="shortcut-panel"
        role="tabpanel"
        aria-labelledby={`shortcut-tab-${windowTabs.indexOf(shortcutTab)}`}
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
  );
}
