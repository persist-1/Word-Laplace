# word-laplace

桌面单词学习、复习与测试应用。主窗口管理词库、记录和设置，小窗口用于随时学习。

双击 **启动应用.cmd** 从项目运行；发行 ZIP 解压后，双击 `word-laplace.exe` 即可使用，无需安装 Node.js。

## 一键打包

双击 **一键打包.cmd**，或运行 `npm run package`。首次缺少依赖时，脚本自动执行 `npm ci`；构建环境使用 Node.js 24 或更新版本。

脚本自动生成 `W.` 图标、运行规则测试、构建界面、制作 Windows x64 便携 ZIP，并验证文件哈希、图标、独立启动、学习流程、窗口衔接和数据恢复。当前 Electron 运行时首次打包后缓存，后续重复利用。

- 发行文件位于 `release/`，最新结果见 `release/latest-release.json`。
- 同时生成 SHA-256 校验文件。验证失败不会更新“最新发行”记录。
- 发行包仅包含运行所需文件，不带入 `demo_v1/`、个人学习数据、测试样例、日志或缓存。

## 数据与原型

- 运行数据位于应用旁的 `data/`；使用本地 JSON 持久保存。移动便携应用时，请连同整个应用文件夹及 `data/` 一起移动。
- 正式应用默认全部未学、历史记录为空。学习任务每次评价和作答后保存；关闭窗口只隐藏，退出请使用托盘菜单。
- `state.json.backup` 保留上一份有效数据；主文件损坏时自动恢复有效备份，并保留损坏原文。没有有效备份时拒绝静默清空数据。
- 原型完整保留在 `demo_v1/`，其数据仍位于自己的 `.runtime/`；两者独立。根目录应用从全新进度开始，不导入原型的学习任务、记录或设置，也不建立自动同步。
- 内置词表为 `words-list/` 的运行副本；导入不修改来源文件，同名词库不覆盖。

## 词库导入与维护

以 UTF-8 JSON 保存 v2 词库。每本词库指定一种语言，跨语言练习使用分组。示例可保存为 `ja-demo.json`。

```json
{
  "schemaVersion": 2,
  "id": "ja-demo",
  "name": "日语入门",
  "language": "ja",
  "translationLanguage": "zh-CN",
  "type": "vocabulary",
  "entries": [
    {"id":"au","text":"会う","reading":"あう","meanings":["见面"],"ja":{"pitchAccent":[1]}},
    {"id":"okane","text":"お金","reading":"おかね","meanings":["钱"],"ja":{"pitchAccent":[0]}}
  ]
}
```

- `text` 只存写法。日语 `reading` 使用完整假名，纯假名词条复用原词。不同读音分条保存。英语可在 `pronunciations` 中分别保存 `locale` 和 `value`。文字练习书用 `type: "script"`，以 `reading` 表示对照读音，允许省略释义。
- 保持词条 ID 稳定。内置目录使用 `words-list/<语言>/<词库 ID>.json`，避开 `custom-` 和 `group-` 前缀。开发、构建和测试都会离线校验并生成运行副本。应用导入也接受旧版 `text/meaning`、`name/trans` 数组。导入不会覆盖原词库。
- `npm run validate:books` 校验全部内置词库。使用 `npm run validate:books -- "文件.json"` 检查单文件。任一错误导致失败，警告需单独复核。
- 日语分级词库和主题词库分别维护在 `words-list/ja/ja-jlpt-*.json` 与 `words-list/ja/ja-topic-*.json`。修订释义或顺序时保留词条 ID，修改写法或读音时先核对学习记录关联。修改后运行 `npm run build` 更新应用。
- 学习检验支持叠加读音方向。原词与读音相同或缺读音时跳过对应题型。日语普通词汇拼写考假名，原词与读音相同时仅提示释义。独立测试按可考词数结算，不修改学习进度。读音与词义不单独计算掌握度，是否标熟由用户决定。

### 日语声调

日语普通词汇可填写 `ja.pitchAccent`，使用东京式词典调型。数组中的非负整数各不相同，最大值为读音拍数。`[0]` 表示平板型，`[2,3]` 表示允许两种调型，未知时省略字段。编辑时用逗号分隔，改写法或读音后请重新确认声调。

点击调号或聚焦后按 Enter 查看音高示意，按 Esc 收起。末尾的「助」表示示意用的后续助词。小窗可在「设置 → 学测配置 → 通用」关闭调号。读音选择题和拼写题答题前隐藏调号，声调不参与判分和进度计算。

内置声调综合 [Kanjium](https://github.com/mifunetoshiro/kanjium)（Uros O.）、[UniDic](https://clrd.ninjal.ac.jp/unidic/download.html) 和 [Open JTalk](https://sourceforge.net/projects/open-jtalk/files/Dictionary/open_jtalk_dic-1.11/) 的词典数据，部分词条另参照国际交流基金教材核验。未确认的词条留空。改编的声调数据沿用 CC BY-SA 4.0。详见[来源与许可](public/JAPANESE-ACCENT-NOTICE.txt)。

### 日语词库来源

22 本「主题日语」词库取自 [JLPT Read 主题词汇](https://jlptread.com/zh/kanji/topics)，共 910 条，包含假名、中文释义、词性和带读音与翻译的例句。各文件的 `source.url` 指向对应主题。词性已统一，个别例句按目标读音调整。助数词等随组合变化的用法不标独立调型。

分级、写法、读音及部分中文简释来自 JLPT Read 的 [N1](https://jlptread.com/zh/kanji/jlpt/n1)、[N2](https://jlptread.com/zh/kanji/jlpt/n2)、[N3](https://jlptread.com/zh/kanji/jlpt/n3)、[N4](https://jlptread.com/zh/kanji/jlpt/n4)、[N5](https://jlptread.com/zh/kanji/jlpt/n5) 词表。正式分发前请另行确认 JLPT Read 的使用授权。

N1～N3 的部分中文义项按写法、读音和英文释义匹配 [Tomoshi 开放词典 v2026-11-16](https://github.com/tomoshi-app/tomoshi-dict-data/releases/tag/v2026-11-16)，经节选、拆分、规范化和部分校正。JMdict © [EDRDG](https://www.edrdg.org/)，中文翻译 © [Y1Z (Tomoshi)](https://tomoshi.app/)。对应词典数据及衍生中文释义遵循 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。

## 维护入口

[项目结构与文件职责](structure.md) 列出各目录和文件。启动、资源准备、打包分别放在 `scripts/launch/`、`scripts/prepare/`、`scripts/packaging/`。桌面回归在 `tests/desktop/`，发行包验收在 `tests/packaging/`。优先使用下方 npm 命令运行。

- 词库解析和规范化在 `src/vocabulary/schema.ts`，读音、拼写目标、题面与提示在 `src/vocabulary/language.ts`。
- 选词、排队和结算统计在 `src/model.ts`，拼写、选项和干扰项在 `src/quiz.ts`。`createSession` 的最后一个参数按 `mode` 区分学习与测试。
- 影响进度和记录的操作放在 `src/state/tasks.ts`。词库导入、成员变更和删除范围放在 `src/state/catalog.ts`。两处都接收状态并返回结果，可直接用 Node 测试。
- 存档缺省值和兼容逻辑在 `src/state/snapshot.ts`。界面通过 `src/store.ts` 提交修改，由 `src/state/saves.ts` 管理保存和重试。Electron 主进程负责合并、落盘和广播，只有写入成功后才能发布新状态。
- 报表与日历查询放在 `src/records/queries.ts`。设置子栏共用 `src/settings/Subtabs.tsx`。两窗共用 `src/style.css` 的样式加载顺序，调整覆盖规则时同时检查主窗和小窗。

## 开发与验证

- `npm run build`：类型检查和前端构建。
- `npm test` 与发行打包使用相同的测试入口，自动发现 `tests/*.test.ts` 和 `tests/*.test.cjs`。
- `npm run check:vocabulary` 在隔离目录检查日语搜索、编辑校验、两种读音题、拼写和独立测试结算。
- `npm run check:storage` 在隔离目录验证写入失败、重试、重载和异常启动数据。
- `npm run check:groups` 验证分组排序、合并进度、跨语种出题、历史重测和删除范围。
- `npm run check:spelling` 验证学习检验、拼写输入、跨日记录、续做与独立测试。
- `npm run check:words`：标熟、复习次数、词汇筛选与分页的隔离桌面检查。
- `npm run check:typography`：中文字体实际加载、两窗独立设置、三档字号、失败恢复及渲染比例检查。
- `npm run check:resize`：主窗口连续拉伸、词库列数和卡片高度、设置响应式分栏检查。
- `npm run check:mini-window`：小窗原生拖动、等比缩放、任务导航和结算位置。
- `npm run check:readability`：六主题连续透明度变化、滑条往返拖动、两窗独立、重启保存和背景合成效果检查；截图方式记录在结果中。
- `npm run check:learning-controls`：小窗标熟与直接结算、干扰项跨轮避重、续做选项稳定、加载重试及增强开关检查。
- `npm run check:ui`、`check:refinements`、`check:workflow`、`check:usability`、`check:motion`、`check:layout`、`check:study`：隔离数据的桌面交互回归，截图位于 `evidence/`。
- `npm run check:package`：重新验证最新 ZIP；不使用个人数据或接管正在运行的实例。

浅深色主题、透明度、三档字号和中文字体由两窗分别保存。窗口配置中，字体大小与中文字体左右分栏；中文默认使用内置朱雀仿宋，可改为系统黑体；已有字体选择照常保留。切换仅影响汉字及中文标点。朱雀字体和授权位于 `public/fonts/zhuque/`，使用时无需安装字体或联网。任务中切换词库会正常保存并中止旧任务；学习阶段条按实际完成量推进，数字进度和作答操作保持可见。

静泊作为普通深色主题提供。主、小窗口可在透明度设置中分别开关“低透明度增强”。开启时轮廓随背景透明度线性增强；关闭时沿用主题字色与边界，背景继续按滑条设定。两窗独立保存。

主窗口可开始或继续学习、测试，导航栏收起后仍可打开进行中的任务。学习小窗可标熟当前词；学习和测试均在小窗置顶按钮左侧直接结束，并保存实际进度与作答。拖动小窗任意一角可等比缩放。巩固和测试的干扰项从整本词库抽取，优先避开最近24组出现过的选项；候选不足时先复用最久未出现者。同一道题续做时保留原选项。

词库详情可标熟或取消标熟。标熟保留学习记录，并从学习、复习及当前学习任务的后续题目中排除，独立测试仍可考查；取消后可参加后续新任务。已学词的字形逐个轻抬并随流光复位，复习过的词保留风痕，标熟词使用主题色细描边与闪烁光晕。词库已学、已复习数字加粗并默认带流光；已复习为该词库所有单词复习次数之和。复习次数仅在完成一次旧词复习时增加，测试和重复评价不增加；旧数据从可确认的逐词完成记录补回次数。
