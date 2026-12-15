import { SettingsSubtabs, type PanelProps } from "./Subtabs";
import { update, useStore } from "../store";
import { MotionSettings } from "../learning-motion";
import { Select } from "../Select";
import { ScopeSelect } from "../ScopeSelect";
import { checkDirections, learningChecks, directionLabels } from "../model";
const studyTabs = ["学习配置", "测试配置", "通用"];
export function StudySettings({
  value: studyTab,
  onChange: setStudyTab,
}: PanelProps) {
  const s = useStore();
  const motionKey = studyTab === "测试配置" ? "testMotion" : "learningMotion";
  return (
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
        className={studyTab === "通用" ? "study-general" : "learning-settings"}
      >
        {studyTab === "通用" ? (
          <>
            <div className="setting-row">
              <div>
                <strong>默认词库</strong>
              </div>
              <ScopeSelect label="默认词库" className="settings-book-select" />
            </div>
            <label className="setting-row merge-setting">
              <strong>
                合并重复词汇
                <small>
                  组内同语种、写法、读音和释义相同的词只考一次，同步学习进度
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
            <label className="setting-row merge-setting">
              <strong>小窗显示日语声调</strong>
              <input
                type="checkbox"
                checked={s.showMiniAccent}
                onChange={() =>
                  update((x) => ({ ...x, showMiniAccent: !x.showMiniAccent }))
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
                    {(
                      [
                        ["newCount", "default-new-count", "默认新词数量"],
                        ["reviewCount", "default-review-count", "默认复习数量"],
                      ] as const
                    ).map(([key, id, label]) => (
                      <label key={key} htmlFor={id}>
                        <strong>{label}</strong>
                        <input
                          id={id}
                          type="number"
                          min="0"
                          step="1"
                          value={s.learningDefaults[key]}
                          onChange={(event) => {
                            const count = Math.max(
                              0,
                              Math.trunc(Number(event.target.value) || 0),
                            );
                            update((state) => ({
                              ...state,
                              learningDefaults: {
                                ...state.learningDefaults,
                                [key]: count,
                              },
                            }));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <fieldset className="learning-checks">
                    <legend>
                      学习检验
                      <span aria-live="polite">
                        {s.learningChecks.length
                          ? `每词${s.learningChecks.some((id) => id === "reading" || id === "written") ? "最多" : ""} ${checkDirections(s.learningChecks).length} 题`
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
                                learningChecks: state.learningChecks.includes(
                                  id,
                                )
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
  );
}
