import { useEffect, useState } from "react";
import { PageTitle } from "./ui";
import { StudySettings } from "./settings/StudySettings";
import { WindowSettings } from "./settings/WindowSettings";
import { ShortcutSettings } from "./settings/ShortcutSettings";

export default function Settings({
  windowConfigRequest = 0,
}: {
  windowConfigRequest?: number;
}) {
  const [tab, setTab] = useState("学测配置");
  const [studyTab, setStudyTab] = useState("学习配置");
  const [shortcutTab, setShortcutTab] = useState("主窗口");
  const [windowTab, setWindowTab] = useState("主窗口");
  useEffect(() => {
    if (windowConfigRequest > 0) {
      setTab("窗口配置");
      setWindowTab("主窗口");
    }
  }, [windowConfigRequest]);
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
        <StudySettings value={studyTab} onChange={setStudyTab} />
      ) : tab === "窗口配置" ? (
        <WindowSettings value={windowTab} onChange={setWindowTab} />
      ) : (
        <ShortcutSettings value={shortcutTab} onChange={setShortcutTab} />
      )}
    </>
  );
}
