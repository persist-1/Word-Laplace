# 项目架构

按维护任务查找代码。下方只列入仓库维护的目录和文件，点击文件名可打开源码。目录名从仓库根目录算起。

## 从哪里改起

| 任务 | 入口与分工 |
| --- | --- |
| 启动桌面应用 | `启动应用.cmd` 检查依赖和构建结果，`electron/main.cjs` 管理窗口，`src/main.tsx` 启动界面。 |
| 更新内置词库 | 编辑 `words-list/` 里的源文件，运行 `npm run validate:books` 检查，再用 `npm run build` 更新索引和应用。保留词库与词条 ID，避免进度关联中断。 |
| 增加语言或题型 | 先看 `src/vocabulary/` 的字段和出题规则，再看 `src/model.ts` 的任务队列、`src/quiz.ts` 的候选项和 `src/state/tasks.ts` 的结算。 |
| 排查保存问题 | 从 `src/store.ts` 追到 `src/state/saves.ts` 的保存队列，经预加载桥接交给主进程合并并写盘。 |
| 验证改动 | `npm test` 跑规则测试。桌面回归先构建，再按需运行 `npm run check:名称`。例如 `check:groups` 对应 `tests/desktop/groups.mjs`。 |
| 发布便携版 | `npm run package` 生成图标、跑规则测试、构建并制作候选 ZIP。通过 `check:package` 验收后才更新发行记录。其余桌面回归按需单独运行。 |

## 目录总览

```text
.
├── electron/                 Electron 主进程、窗口桥接与磁盘存储
├── shared/                   主进程、界面和构建工具共用的配置
├── src/                      React 界面与应用逻辑
│   ├── vocabulary/           词库格式和语言规则
│   ├── state/                存档、词库和任务状态变更
│   ├── records/              任务查询、日历和报告
│   ├── settings/             设置子页和子标签
│   └── styles/               按界面区域拆分的样式
├── words-list/               内置词库源文件
│   ├── en/                   英语
│   └── ja/                   日语
├── public/                   随前端构建复制的静态资源
│   ├── fonts/                内置字体与授权
│   │   └── zhuque/           朱雀仿宋
│   └── icons/                界面 SVG 图标
├── scripts/                  本地启动与发行工具
│   ├── launch/               从源码工作区启动
│   ├── prepare/              准备词库和图标
│   └── packaging/            生成并发布便携包
└── tests/                    规则测试、桌面回归与发行验收
    ├── fixtures/             可重复使用的测试数据
    ├── desktop/              Electron 窗口和交互
    │   └── assertions/       多个场景共用的界面断言
    └── packaging/            验收便携 ZIP
```

## 根目录

| 文件 | 职责 |
| --- | --- |
| [README.md](README.md) | 运行、打包、词库维护、来源与常用验证命令。 |
| [structure.md](structure.md) | 项目地图与逐文件职责。新增或迁移文件时同步更新。 |
| [.gitignore](.gitignore) | 控制哪些本地内容不进入版本管理。 |
| [package.json](package.json) | 应用版本、Electron 入口、依赖和 npm 命令。 |
| [package-lock.json](package-lock.json) | 锁定依赖版本和完整性信息，供 npm ci 复现安装。 |
| [tsconfig.json](tsconfig.json) | TypeScript 模块解析、类型检查和源码范围。 |
| [vite.config.ts](vite.config.ts) | React 插件、开发端口、相对资源路径及构建输出配置。 |
| [index.html](index.html) | Vite 页面入口，提供 React 挂载点。 |
| [启动应用.cmd](启动应用.cmd) | Windows 双击启动，缺少依赖或构建结果时先准备。 |
| [一键打包.cmd](一键打包.cmd) | Windows 双击打包，检查环境后调用 npm run package。 |

## 桌面运行时

### `electron/` · 主进程与桥接

| 文件 | 职责 |
| --- | --- |
| [main.cjs](electron/main.cjs) | 应用生命周期、主窗与小窗、托盘、全局快捷键和进程间通信。 |
| [preload.cjs](electron/preload.cjs) | 通过受限接口让渲染端调用窗口和存储能力、订阅更新。 |
| [state-update.cjs](electron/state-update.cjs) | 按窗口上次快照合并增量修改，避免旧任务覆盖新任务。 |
| [state-file.cjs](electron/state-file.cjs) | 读写本地存档，维护备份，处理损坏和恢复。 |

### `shared/` · 跨端配置

| 文件 | 职责 |
| --- | --- |
| [mini-window.json](shared/mini-window.json) | 小窗基准宽高和可缩放范围。 |
| [shortcuts.json](shared/shortcuts.json) | 快捷键定义与默认组合。 |
| [theme-primary.json](shared/theme-primary.json) | 各主题主色，供界面与图标使用。 |
| [theme-secondary.json](shared/theme-secondary.json) | 各主题辅助色，配合主色绘制图标。 |

## 应用源码

### `src/` · 启动和共享界面

| 文件 | 职责 |
| --- | --- |
| [main.tsx](src/main.tsx) | 加载字体和样式，初始化状态并挂载 React，读取失败时提供重试。 |
| [App.tsx](src/App.tsx) | 按窗口类型组织页面，管理主窗导航、弹窗和任务入口。 |
| [desktop.d.ts](src/desktop.d.ts) | 声明预加载接口的 TypeScript 类型。 |
| [context.ts](src/context.ts) | 定义共享操作接口，向组件提供操作上下文。 |
| [ui.tsx](src/ui.tsx) | 复用的图标、按钮、标熟控件、弹窗和徽章等组件。 |
| [Select.tsx](src/Select.tsx) | 可搜索的下拉框与月份选择器。 |
| [preferences.ts](src/preferences.ts) | 主题、字体、动画及快捷键的类型、默认值和转换。 |

### `src/` · 词库管理与读取

| 文件 | 职责 |
| --- | --- |
| [books.json](src/books.json) | 构建生成的内置词库索引，记录名称、语言、数量和封面。随源文件提交，勿手改。 |
| [Library.tsx](src/Library.tsx) | 词库首页，组织搜索、筛选、卡片和列表。 |
| [BookCover.tsx](src/BookCover.tsx) | 渲染词库封面与缩略封面。 |
| [BookDialog.tsx](src/BookDialog.tsx) | 词库详情，组织词条浏览、编辑、标熟与分页。 |
| [Groups.tsx](src/Groups.tsx) | 分组卡片和管理弹窗，处理成员与拖拽排序。 |
| [ScopeSelect.tsx](src/ScopeSelect.tsx) | 筛选并选择单个词库或分组，供设置与开局复用。 |
| [WordFilters.tsx](src/WordFilters.tsx) | 词条筛选面板与条件编辑。 |
| [word-filtering.ts](src/word-filtering.ts) | 定义词条筛选条件、默认值和匹配规则。 |
| [word-source.ts](src/word-source.ts) | 加载并缓存内置词条，叠加用户增删改，按成员读取分组。 |
| [wordbook-import.ts](src/wordbook-import.ts) | 解析用户导入的 JSON，处理 v2、旧数组格式及导入错误。 |

### `src/vocabulary/` · 词条与语言规则

| 文件 | 职责 |
| --- | --- |
| [schema.ts](src/vocabulary/schema.ts) | 解析和校验 v2 数据，规范化字段并转换为应用词条。构建与导入共用。 |
| [language.ts](src/vocabulary/language.ts) | 处理写法、读音、提示和拼写目标，判断词条可用的题型。 |
| [japanese-accent.ts](src/vocabulary/japanese-accent.ts) | 按假名分拍、校验调型、计算音高示意和补充旧编辑的声调。 |

### `src/` · 任务与小窗

| 文件 | 职责 |
| --- | --- |
| [model.ts](src/model.ts) | 核心数据类型、分组选词、任务队列、学习检验和结果统计。 |
| [quiz.ts](src/quiz.ts) | 字素拆分、随机挖空、拼写判定、选项生成与干扰项避重。 |
| [StartDialog.tsx](src/StartDialog.tsx) | 学习或测试开局参数、选词范围及启动操作。 |
| [MiniFrame.tsx](src/MiniFrame.tsx) | 小窗外框、四角拖动与等比缩放。 |
| [Mini.tsx](src/Mini.tsx) | 小窗任务阶段、题面、答题操作和结算入口。 |
| [Spelling.tsx](src/Spelling.tsx) | 拼写空位、组合输入、填空计数与提交。 |
| [PitchAccent.tsx](src/PitchAccent.tsx) | 复用的声调数字、按需展开的多调型音高图。 |
| [learning-motion.tsx](src/learning-motion.tsx) | 切词和答题反馈动画，以及设置中的预览控件。 |

### `src/` · 状态入口

| 文件 | 职责 |
| --- | --- |
| [store.ts](src/store.ts) | 初始化、订阅与更新状态，协调切库、开局、窗口操作和保存。 |

### `src/state/` · 状态变更与保存

| 文件 | 职责 |
| --- | --- |
| [snapshot.ts](src/state/snapshot.ts) | 存档结构、初始值和读取时的兼容处理。 |
| [catalog.ts](src/state/catalog.ts) | 词库导入与删除、分组成员维护、词条变更及已学数计算。 |
| [tasks.ts](src/state/tasks.ts) | 评价、提交答案、标熟、结束任务与写入记录。 |
| [saves.ts](src/state/saves.ts) | 排队保存状态，处理写入失败和重试。 |

### `src/` · 记录与设置入口

| 文件 | 职责 |
| --- | --- |
| [Records.tsx](src/Records.tsx) | 任务记录页，切换展示方式并打开详情。 |
| [RecordFilters.tsx](src/RecordFilters.tsx) | 任务类型、状态、日期等筛选控件。 |
| [record-filtering.ts](src/record-filtering.ts) | 日期区间、跨日时间显示与记录匹配规则。 |
| [Settings.tsx](src/Settings.tsx) | 设置主页面，组织各配置栏目。 |

### `src/records/` · 记录子视图

| 文件 | 职责 |
| --- | --- |
| [queries.ts](src/records/queries.ts) | 生成展示用记录与月历数据。 |
| [Calendar.tsx](src/records/Calendar.tsx) | 按月浏览，展示每日统计和选中日期的任务。 |
| [RecordDialog.tsx](src/records/RecordDialog.tsx) | 单次任务报告、结果筛选与按筛选结果重测。 |

### `src/settings/` · 配置子页

| 文件 | 职责 |
| --- | --- |
| [Subtabs.tsx](src/settings/Subtabs.tsx) | 配置子标签及键盘切换行为。 |
| [StudySettings.tsx](src/settings/StudySettings.tsx) | 学习、测试和通用配置，包括各自的动画设置。 |
| [WindowSettings.tsx](src/settings/WindowSettings.tsx) | 主窗、小窗和通用配置，包含主题、字体与透明度。 |
| [ShortcutSettings.tsx](src/settings/ShortcutSettings.tsx) | 快捷键分区、组合键录入与修改。 |

## 界面样式

### `src/` · 样式入口与跨区域规则

| 文件 | 职责 |
| --- | --- |
| [brand.css](src/brand.css) | 品牌配色与基础设计变量。 |
| [style.css](src/style.css) | 汇集各区域样式，确定加载和覆盖顺序。 |
| [typography.css](src/typography.css) | 中英文字体、内置字体加载及三档字号。 |
| [groups.css](src/groups.css) | 分组预览、成员排序、管理弹窗与词库工具栏。 |
| [readability.css](src/readability.css) | 静泊主题和低透明度下的文字、轮廓增强。 |

### `src/styles/` · 按界面区域划分

| 文件 | 职责 |
| --- | --- |
| [base.css](src/styles/base.css) | 主题变量、基础控件、应用框架与通用布局。 |
| [surfaces.css](src/styles/surfaces.css) | 窗口与面板的背景透明度，保持文字不透明。 |
| [controls.css](src/styles/controls.css) | 搜索下拉框、选项、弹出层与交互状态。 |
| [navigation.css](src/styles/navigation.css) | 分页栏、页码输入和统计数字。 |
| [dialogs.css](src/styles/dialogs.css) | 弹窗遮罩、滚动区与操作区布局。 |
| [library.css](src/styles/library.css) | 词库首页、卡片、封面与行式列表。 |
| [book-detail.css](src/styles/book-detail.css) | 词库详情、概要和词条区域。 |
| [filters.css](src/styles/filters.css) | 筛选按钮、已选计数及条件面板。 |
| [records.css](src/styles/records.css) | 任务记录列表、卡片和答题报告。 |
| [calendar.css](src/styles/calendar.css) | 月份选择器、日历与当日任务布局。 |
| [settings.css](src/styles/settings.css) | 设置导航、配置面板与表单布局。 |
| [mini.css](src/styles/mini.css) | 小窗框架、缩放热区、任务进度、题面和作答区域。 |
| [pitch-accent.css](src/styles/pitch-accent.css) | 调号、音高示意和声调编辑布局。 |
| [motion.css](src/styles/motion.css) | 置顶状态、切词过渡和答题反馈。 |
| [compact.css](src/styles/compact.css) | 紧凑布局下的尺寸和间距修正。 |

## 词库与静态资源

### `words-list/en/` · 英语词库

| 文件 | 职责 |
| --- | --- |
| [Daliy_Words.json](words-list/en/Daliy_Words.json) | 日常英语。文件名沿用现有词库 ID。 |
| [IELTS_Basic.json](words-list/en/IELTS_Basic.json) | 雅思核心词汇。 |
| [IELTS_Listen_Basic.json](words-list/en/IELTS_Listen_Basic.json) | 雅思听力基础。 |

### `words-list/ja/` · 日语分级词库

| 文件 | 职责 |
| --- | --- |
| [ja-jlpt-n5.json](words-list/ja/ja-jlpt-n5.json) | JLPT N5 词汇、假名读音和中文释义。 |
| [ja-jlpt-n4.json](words-list/ja/ja-jlpt-n4.json) | JLPT N4 词汇、假名读音和中文释义。 |
| [ja-jlpt-n3.json](words-list/ja/ja-jlpt-n3.json) | JLPT N3 词汇、假名读音和中文释义。 |
| [ja-jlpt-n2.json](words-list/ja/ja-jlpt-n2.json) | JLPT N2 词汇、假名读音和中文释义。 |
| [ja-jlpt-n1.json](words-list/ja/ja-jlpt-n1.json) | JLPT N1 词汇、假名读音和中文释义。 |

### `words-list/ja/` · 主题日语词库

每个主题可单独学习、测试或加入分组。跨主题重复的词条分别记录进度。

| 文件 | 词库 | 词条数 |
| --- | --- | ---: |
| [ja-topic-numbers.json](words-list/ja/ja-topic-numbers.json) | 主题日语-数字 | 45 |
| [ja-topic-colors.json](words-list/ja/ja-topic-colors.json) | 主题日语-颜色 | 39 |
| [ja-topic-days-and-months.json](words-list/ja/ja-topic-days-and-months.json) | 主题日语-日期与月份 | 44 |
| [ja-topic-family.json](words-list/ja/ja-topic-family.json) | 主题日语-家庭 | 43 |
| [ja-topic-body.json](words-list/ja/ja-topic-body.json) | 主题日语-身体 | 43 |
| [ja-topic-feelings.json](words-list/ja/ja-topic-feelings.json) | 主题日语-情绪 | 41 |
| [ja-topic-jobs.json](words-list/ja/ja-topic-jobs.json) | 主题日语-职业 | 42 |
| [ja-topic-food.json](words-list/ja/ja-topic-food.json) | 主题日语-食物 | 44 |
| [ja-topic-fruits-and-vegetables.json](words-list/ja/ja-topic-fruits-and-vegetables.json) | 主题日语-水果和蔬菜 | 38 |
| [ja-topic-japanese-dishes.json](words-list/ja/ja-topic-japanese-dishes.json) | 主题日语-和食与日本料理 | 40 |
| [ja-topic-weather.json](words-list/ja/ja-topic-weather.json) | 主题日语-天气 | 44 |
| [ja-topic-seasons.json](words-list/ja/ja-topic-seasons.json) | 主题日语-季节 | 41 |
| [ja-topic-animals.json](words-list/ja/ja-topic-animals.json) | 主题日语-动物 | 41 |
| [ja-topic-transportation.json](words-list/ja/ja-topic-transportation.json) | 主题日语-交通 | 38 |
| [ja-topic-clothes.json](words-list/ja/ja-topic-clothes.json) | 主题日语-服装 | 39 |
| [ja-topic-school.json](words-list/ja/ja-topic-school.json) | 主题日语-学校 | 44 |
| [ja-topic-traditional-culture.json](words-list/ja/ja-topic-traditional-culture.json) | 主题日语-日本传统文化 | 37 |
| [ja-topic-new-year.json](words-list/ja/ja-topic-new-year.json) | 主题日语-日本新年 | 45 |
| [ja-topic-folk-tales.json](words-list/ja/ja-topic-folk-tales.json) | 主题日语-日本民间故事 | 40 |
| [ja-topic-doraemon.json](words-list/ja/ja-topic-doraemon.json) | 主题日语-哆啦A梦 | 42 |
| [ja-topic-anime-and-manga.json](words-list/ja/ja-topic-anime-and-manga.json) | 主题日语-动漫与漫画 | 40 |
| [ja-topic-japanese-history.json](words-list/ja/ja-topic-japanese-history.json) | 主题日语-日本历史 | 40 |

### `public/` · 应用图标

| 文件 | 职责 |
| --- | --- |
| [app-icon.png](public/app-icon.png) | 应用窗口图标，由图标工具生成。 |
| [tray.png](public/tray.png) | 系统托盘图标，由图标工具生成。 |
| [JAPANESE-ACCENT-NOTICE.txt](public/JAPANESE-ACCENT-NOTICE.txt) | 日语声调数据署名、来源和许可。 |

### `public/fonts/zhuque/` · 内置字体

| 文件 | 职责 |
| --- | --- |
| [ZhuqueFangsong-Regular.ttf](public/fonts/zhuque/ZhuqueFangsong-Regular.ttf) | 朱雀仿宋常规字重，供中文显示使用。 |
| [LICENSE.txt](public/fonts/zhuque/LICENSE.txt) | 字体许可全文。 |
| [NOTICE.md](public/fonts/zhuque/NOTICE.md) | 字体来源与使用说明。 |

### `public/icons/` · 界面图标

| 文件 | 职责 |
| --- | --- |
| [arrow-down.svg](public/icons/arrow-down.svg) | 向下箭头。 |
| [arrow-left.svg](public/icons/arrow-left.svg) | 向左箭头。 |
| [arrow-right.svg](public/icons/arrow-right.svg) | 向右箭头。 |
| [arrow-up.svg](public/icons/arrow-up.svg) | 向上箭头。 |
| [box.svg](public/icons/box.svg) | 盒子。 |
| [check.svg](public/icons/check.svg) | 勾选。 |
| [chevron-down.svg](public/icons/chevron-down.svg) | 向下折角。 |
| [chevron-left.svg](public/icons/chevron-left.svg) | 向左折角。 |
| [chevron-right.svg](public/icons/chevron-right.svg) | 向右折角。 |
| [chevron-up.svg](public/icons/chevron-up.svg) | 向上折角。 |
| [chevrons-down-up.svg](public/icons/chevrons-down-up.svg) | 向内折角，表示收拢。 |
| [chevrons-up-down.svg](public/icons/chevrons-up-down.svg) | 向外折角，表示展开。 |
| [circle-alert.svg](public/icons/circle-alert.svg) | 圆形提醒。 |
| [circle-check.svg](public/icons/circle-check.svg) | 圆形确认。 |
| [circle-minus.svg](public/icons/circle-minus.svg) | 圆形减号。 |
| [circle-pause.svg](public/icons/circle-pause.svg) | 暂停。 |
| [circle-play.svg](public/icons/circle-play.svg) | 开始或继续。 |
| [circle-plus.svg](public/icons/circle-plus.svg) | 圆形加号。 |
| [circle-question-mark.svg](public/icons/circle-question-mark.svg) | 圆形问号。 |
| [external-link.svg](public/icons/external-link.svg) | 打开外部链接。 |
| [file.svg](public/icons/file.svg) | 文件。 |
| [folder-open.svg](public/icons/folder-open.svg) | 打开的文件夹。 |
| [folder.svg](public/icons/folder.svg) | 文件夹。 |
| [funnel.svg](public/icons/funnel.svg) | 筛选。 |
| [grip.svg](public/icons/grip.svg) | 拖拽手柄。 |
| [heart.svg](public/icons/heart.svg) | 心形。 |
| [house.svg](public/icons/house.svg) | 主页。 |
| [mail.svg](public/icons/mail.svg) | 邮件。 |
| [map-pin.svg](public/icons/map-pin.svg) | 位置标记。 |
| [message-circle-more.svg](public/icons/message-circle-more.svg) | 消息气泡。 |
| [mouse-pointer-click.svg](public/icons/mouse-pointer-click.svg) | 鼠标点击。 |
| [pen-line.svg](public/icons/pen-line.svg) | 编辑。 |
| [send-horizontal.svg](public/icons/send-horizontal.svg) | 发送。 |
| [star.svg](public/icons/star.svg) | 星标。 |
| [tag.svg](public/icons/tag.svg) | 标签。 |
| [thumbs-down.svg](public/icons/thumbs-down.svg) | 拇指向下。 |
| [thumbs-up.svg](public/icons/thumbs-up.svg) | 拇指向上。 |
| [trash-2.svg](public/icons/trash-2.svg) | 删除。 |
| [triangle-alert.svg](public/icons/triangle-alert.svg) | 三角警告。 |
| [user.svg](public/icons/user.svg) | 用户。 |

## 启动、准备与打包

应用运行逻辑在 `electron/`、`src/` 和 `shared/`。构建脚本按工作阶段存放。打包时只复制前端产物、主进程和共享配置，并写入精简应用清单。工具和测试代码留在开发仓库。

### `scripts/launch/` · 本地启动

| 文件 | 职责 |
| --- | --- |
| [desktop.cjs](scripts/launch/desktop.cjs) | npm start 的入口，配置临时目录和 Electron 启动环境。 |

### `scripts/prepare/` · 构建资源

| 文件 | 职责 |
| --- | --- |
| [wordbooks.mjs](scripts/prepare/wordbooks.mjs) | 离线读取源词库，校验格式、路径与 ID，更新索引和运行副本。传入 --validate 时只检查。 |
| [icons.cjs](scripts/prepare/icons.cjs) | 准备图标生成环境，调用 Electron 渲染进程。 |
| [icon-renderer.cjs](scripts/prepare/icon-renderer.cjs) | 读取主题色，绘制应用、托盘和 Windows 可执行文件所用图标。 |

### `scripts/packaging/` · 便携包制作

| 文件 | 职责 |
| --- | --- |
| [package.mjs](scripts/packaging/package.mjs) | 编排图标、测试、构建、Windows x64 打包、验收和发布。 |
| [archive.mjs](scripts/packaging/archive.mjs) | 遍历文件、计算 SHA-256 并生成 ZIP。验收脚本复用遍历与哈希计算。 |
| [files.mjs](scripts/packaging/files.mjs) | 清理临时打包目录前检查真实路径，防止误删目录外的文件。 |

## 测试

规则测试由 `npm test` 自动发现。桌面场景和便携包验收分别通过 `package.json` 中的命令显式运行。新增场景按被测对象归类，共用断言放入对应子目录。

### `tests/` · 规则测试

| 文件 | 职责 |
| --- | --- |
| [import.test.ts](tests/import.test.ts) | 用户词库导入、字段转换和异常输入。 |
| [learning.test.ts](tests/learning.test.ts) | 选词、学习检验、拼写、干扰项和任务结算。 |
| [records.test.ts](tests/records.test.ts) | 任务筛选、日期范围、时间显示与统计。 |
| [state.test.ts](tests/state.test.ts) | 状态初始化、词库和任务变更、保存与重试。 |
| [storage.test.cjs](tests/storage.test.cjs) | 主进程存档、备份恢复和窗口间状态合并。 |
| [vocabulary.test.ts](tests/vocabulary.test.ts) | 词库 v2、日语读音与拼写、分组出题和内置库更新。 |

### `tests/fixtures/` · 测试数据

| 文件 | 职责 |
| --- | --- |
| [initial-state.json](tests/fixtures/initial-state.json) | 预设进度和记录，供测试构造初始场景。 |
| [state.cjs](tests/fixtures/state.cjs) | 克隆初始数据，按当前词库目录和日期调整测试样本。 |

### `tests/desktop/` · 桌面回归

| 文件 | 职责 |
| --- | --- |
| [groups.mjs](tests/desktop/groups.mjs) | 分组排序、跨语种选词、重复词合并、共享进度和删除范围。 |
| [layout.mjs](tests/desktop/layout.mjs) | 顶栏、统计数字、字号独立设置和按钮对齐。 |
| [learning-controls.mjs](tests/desktop/learning-controls.mjs) | 标熟、直接结算、干扰项避重、续做、加载重试和增强开关。 |
| [mini-window.mjs](tests/desktop/mini-window.mjs) | 使用系统鼠标验证原生拖动、等比缩放和任务导航。 |
| [motion.mjs](tests/desktop/motion.mjs) | 切词和答题动画、设置预览、窗口置顶与主题切换。 |
| [readability.mjs](tests/desktop/readability.mjs) | 六主题透明度、低透明度增强、两窗独立保存与屏幕合成效果。 |
| [refinements.mjs](tests/desktop/refinements.mjs) | 下拉搜索、默认词库同步、学习默认值、日历和透明度。 |
| [resize.mjs](tests/desktop/resize.mjs) | 连续调整窗口大小，检查词库列数、卡片高度与设置分栏。 |
| [spelling.mjs](tests/desktop/spelling.mjs) | 拼写输入、续做、学习检验、独立测试与跨日记录。 |
| [storage.mjs](tests/desktop/storage.mjs) | 模拟存储失败、重试、重载和异常启动数据。 |
| [study.mjs](tests/desktop/study.mjs) | 词库导入成功与失败、日历滚动、学习阶段和独立测试。 |
| [typography.mjs](tests/desktop/typography.mjs) | 字体加载、字号比例、两窗设置和字体失败恢复。 |
| [ui.mjs](tests/desktop/ui.mjs) | 从导航到学习、测试与报告的主流程，含等待、取消和错误恢复。 |
| [usability.mjs](tests/desktop/usability.mjs) | 记录组合筛选、快捷键、多主题和最小窗口交互。 |
| [vocabulary.mjs](tests/desktop/vocabulary.mjs) | 日语检索与编辑、声调开关和曲线、最小小窗、双向读音题、假名拼写及独立测试报告。 |
| [words.mjs](tests/desktop/words.mjs) | 词条状态、标熟、复习统计、筛选和分页。 |
| [workflow.mjs](tests/desktop/workflow.mjs) | 中止任务、记录卡片与报告、快捷键和两窗主题衔接。 |

### `tests/desktop/assertions/` · 共享断言

| 文件 | 职责 |
| --- | --- |
| [icon-centers.mjs](tests/desktop/assertions/icon-centers.mjs) | 读取实际渲染位置，比较图标与按钮中心的偏差。 |

### `tests/packaging/` · 发行验收

| 文件 | 职责 |
| --- | --- |
| [portable.mjs](tests/packaging/portable.mjs) | 解压指定候选包或最新 ZIP，验证清单、哈希、图标、独立启动、任务流程及数据恢复。 |
