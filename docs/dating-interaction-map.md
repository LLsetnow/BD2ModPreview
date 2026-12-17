# 约会互动图谱制作与接入指南（以艾尼尔 Dating24 为例）

本文记录如何从游戏约会资源分析出完整的交互树、确定身体部位与物件名称、提取限时触点时间窗，并将互动图谱与同步语音音效接入 BD2ModPreview。后续为其他 `illust_datingN` 角色制作图谱时，可按相同流程复用。

---

## 一、文件与仓库归属

- **BD2ModPreview**（图谱逻辑、界面与多语言标注）
  - [src/utils/dating24Map.ts](../src/utils/dating24Map.ts)：交互树层级生成（`datingMapRows`）、关键帧定位配置（`datingMapLocation`）与限时动作区间（`datingMapTiming`）。
  - [src/components/DatingMapPanel.vue](../src/components/DatingMapPanel.vue)：图谱侧边栏 UI（音频开关/日韩语切换、阶段/工具切换、限时时间轴滑块、可滚动交互树）。
  - [src/components/Preview.vue](../src/components/Preview.vue) 与 [src/composables/usePreview.ts](../src/composables/usePreview.ts)：`Dating24` 入口按钮、面板布局、暂停/播放与图谱状态绑定。
  - [src/composables/useDatingInteractions.ts](../src/composables/useDatingInteractions.ts)：运行时触点过滤、场景 ↔ 图谱双向选中/悬停联动、关键帧跳转（`locateMapPoint`）与时间轴定位（`seekMapTimeline`）。
  - [src/utils/datingAudio.ts](../src/utils/datingAudio.ts) 与 [src/composables/useDatingAudio.ts](../src/composables/useDatingAudio.ts)：音频事件解析、日/韩语切换与按动画时间戳偏移（`offset`）播放。
  - [src/utils/datingScenes.ts](../src/utils/datingScenes.ts)：运行时配置加载与缺失逻辑修补（如第 3 阶段 1 秒长按补丁 `restoreDating24Stage3Hold`）。
  - [src/locales/zh-CN.json](../src/locales/zh-CN.json)、[en-US.json](../src/locales/en-US.json)、[ja-JP.json](../src/locales/ja-JP.json)、[ko-KR.json](../src/locales/ko-KR.json)：`datingMap` 字段，保存界面文案与全部 58 个触点的多语言部位名称。
- **Brown-Dust-2-Asset**（底层原始素材，只读读取）
  - `audio/dating/illust_dating24.json`：运行时约会交互与音频事件表。
  - `spine-4.2/illust/illust_dating/illust_dating24_1` / `illust_dating24_2`：Spine 骨骼、图集与贴图。
  - `audio/dating/<sha256>.ogg`：按 SHA-256 命名的语音与音效文件。

---

## 二、制作流程

### 1. 解析运行时配置并排查导出缺口

1. **以运行时 JSON 为准**
   Preview 运行时读取素材库中的 `audio/dating/illust_dating24.json`（而非编辑器导出参考 `.prefab.json`）。遍历 `scene.groups`（5 个阶段）、`tools`（第 5 阶段含默认 `tool: 0` 与 `tool: 30`）及 `scene.points`（共 64 条）。
2. **过滤占位点与规范化同 ID 编号**
   - `sourceActionType === 2 && !drag` 的点（如 `point1_0_gyro`～`point5_0_gyro`、`point5_0_gyro_tool30`）属于陀螺仪占位，不作为可点击触点展示在树或场景中，过滤后剩余 58 个可交互触点。
   - 同一阶段中同一 `id` 可能绑定多个骨骼（如 `point4_3_touch1` / `point4_3_touch2`、`point5_7_drag1` / `point5_7_drag2`），通过正则 `/_(?:touch|drag)([12])$/` 统一映射为 `3a` / `3b`、`7a` / `7b`，确保节点标识 `group:tag` 唯一。
3. **验证交互机制并补齐导出缺失**
   使用 `@esotericsoftware/spine-player` 的 Node 无头脚本加载真实 `.skel` / `.atlas`，逐条驱动点击、连点、长按、拖拽和超时流程：
   - **限时子分支卡死修复**：第 4、5 阶段展开的子分支（`4:8`、`4:16`、`4:22`、`5:14`）到期移除隐藏点后，原代码未播收尾动画导致角色停留在展开姿势、常规触点移出屏幕。在 `DATING24_HIDDEN_GROUP_END` 中补入对应的 `mix*_end` 收尾动画播放。
   - **第 3 阶段推进点接通**：`illust_dating24.json` 导出时遗漏了 `point3_2_touch` 的长按配置。用 `UnityPy` 核对游戏原始 AssetBundle 中的 Prefab 参数后，在 `loadDatingScene` 的 `restoreDating24Stage3Hold` 中恢复 1 秒长按触发 `mix3_2_1_long` 的配置（同时保留短按 `mix3_2_1`），并调整 `cancelHold` 使未满 1 秒早松手时不切断原本的短按语音音效。

### 2. 采样 Spine 骨骼提取关键帧与限时窗口

在 Dating24 中，隐藏和限时触发点存在两种不同的控制方式：

1. **由 `hidden.points` 控制的展开分支**（如 `4:8`、`4:16`、`4:22`、`5:14`）：
   点击父触点后会解锁 `hidden.points` 列表，持续时间为“父动画剩余时长 + `hidden.duration`（5 秒）”。图谱中将其定位帧设为父动画展开末端（约 `1.07 s`，超长则钳位至动画总长），并在跳转定位时同步写入 `hidden` 状态，使子触点立即出现在画布上并可继续点击。
2. **由骨骼位置控制显隐的推进/限时点**（`1:2`、`3:3`、`4:22`、`5:3`、`5:12`、`5:24`）：
   这些触点并未放入 `hidden.points`，且在 Spine 中 `bone.active` 始终为 `true`——平时骨骼被停放在画布外约 `worldX = -9200 ~ -10624` 的位置，只在动画播放到特定时段时才移入视野（所有有效在屏触点均位于世界坐标 `[-1500, +1500]` 内）。
   通过在 Node 中以 `0.01–0.1 s` 步长驱动 `AnimationState` 采样整段动画并记录 `bone.localToWorld(cornersCenter)`，精确测定了以下 4 个限时窗口与所有 6 个定位关键帧：

| 触发点 | 动画名 | 出现触点 | 有效时间窗 | 图谱定位帧 |
| --- | --- | --- | --- | --- |
| `1:1`（连点 4 次） | `mix1_1_4` | `1:2` | — | `0.69 s` |
| `3:2`（长按 1 秒） | `mix3_2_1_long` | `3:3` | `0.34 – 1.53 s` | `0.76 s` |
| `4:21`（连点 3 次） | `mix4_21_3` | `4:22` | — | `0.75 s` |
| `5:2` | `mix5_2_1` | `5:3` | `0.28 – 1.87 s` | `0.72 s` |
| `5:11` | `mix5_11_1` | `5:12` | `0.34 – 2.27 s` | `0.88 s` |
| `5:23`（工具 30） | `mix5_23_1` | `5:24` | `12.78 – 16.80 s` | `14.00 s` |

同时在 `useDatingInteractions.ts` 的 `updateMarkers` 中增加世界坐标范围校验（`|worldX| < 4000 && |worldY| < 4000`），避免停放在屏幕外的占位骨骼被渲染为可见标记或污染 `visibleMapKeys`。

### 3. 确定身体部位与物件名称

1. **视觉渲染与坐标投影**：利用 Spine 渲染器导出各阶段待机图、关键帧图及局部特写图，将每个触点多边形中心点实时投影到图上并标号，人工目视核对触点落点。所有左右按角色本人区分，不照抄画面左右；同名处再分上部、下部或中央。以第 4 阶段低头姿势为例：`4:3a` 是右臀，`4:3b` 是左臀。
2. **图集附件核对易混淆道具**：针对姿态中不容易看清的道具，直接在 `.atlas` 文件中检索对应插槽和附件命名进行确认（例如第 4 阶段毛巾旁蓝色物体在 `illust_dating24_1.atlas` 中确认为冰淇淋，第 5 阶段床头桌红色瓶子在 `illust_dating24_2.atlas` 中确认为酱汁瓶）。
3. **四语词条整理**：根据核对结果编写简短可定位的中文名称，再同步翻译为英文、日文、韩文，写入 4 个语言包的 `datingMap.points`。

### 4. 构建交互树与双向联动

1. **树结构排序**：`datingMapRows` 按阶段和工具筛选后，先按父子关系（`checkpoints` 与 `hidden.points`）组装嵌套层级；根节点中将主线分支（如 `4:21`）与含推进/分支的触点排在常规触点前。
2. **类型标注**：在节点右侧标注交互方式——`transition`（推进）、`drag`（拖拽）、`hold`（长按）、`timed`（限时）、`repeat`（连点 N 下）、`tap`（点击）。
3. **双向绑定**：
   - **场景 → 树**：点击画布触点更新 `activeMapKey`，树自动选中并滚动到视野内；鼠标悬停画布触点通过 `sceneHoveredKey` 高亮对应树行。
   - **树 → 场景**：悬停树行通过 `hoveredMapKey` 高亮画布标记（拖拽点同时显示目标区虚线框）；点击已在屏幕内的树节点只高亮并触发波纹提示；点击未出现的隐藏/限时节点则暂停播放、跳转到预设关键帧、开启时间轴并补齐隐藏倒计时状态。

### 5. 音画同步机制

1. **统一事件解析（`resolveDatingAudioCues`）**：
   - 根据 `ui.standingVoiceLanguage`（`ja-JP` / `ko-KR`）优先匹配对应语言哈希或 `event:/Voices/<name>_JP|_KR`。
   - 对 `motion` 与 `end` 动作支持按规范化动画名（去除 `_v2`/`_v3` 后缀并归一编号补零）查找 `soundMotionFXName`，找不到时回退到 `soundFXName`（兼容 `2:1` 过场将 `motion2_2` 放在 `soundFXName[1]`，以及 `4:8`、`4:16`、`4:22`、`5:14` 将 `mix*_end` 放在 `soundFXName` 末尾的情况）。
   - 进入第 5 阶段播放入场 `switchAnimation`（`motion5_0`）时，自动匹配 `5:0` 的音频事件。
2. **暂停、进度拖动与语言切换同步**：
   - 在 `useDatingAudio.ts` 中为 `playEvents` 增加 `offset`（支持静态秒数或动态回调）和解码去重缓存 `pendingBuffers`。
   - 暂停或拖动时间轴时立即 `audio.stop()`；点击恢复播放时，若当前动画尚未结束，从 `entry.getAnimationTime()` 的精确偏移处调用 `source.start(startTime, offset)` 续播；运行中切换日/韩语音或重新开启音频开关时也会按当前动画时间戳自动同步。

---

## 三、如何验证与扩展到其他角色

### 验证清单
1. **类型检查与构建**：`npm run build`（执行 `vue-tsc --noEmit && vite build`）。
2. **单元测试**：`node --test tests/*.test.mjs`，其中 [tests/dating24-map.test.mjs](../tests/dating24-map.test.mjs) 校验树层级、耗时变体名解析、四语全量词条完整性与音频索引回退规则；[tests/dating-scenes.test.mjs](../tests/dating-scenes.test.mjs) 校验第 3 阶段长按恢复逻辑。
3. **浏览器端到端检查**：在无头 Edge 中加载本地素材与真实 `Preview.vue`，验证入口开关、画布点击↔交互树同步、悬停高亮、隐藏/限时定位、时间轴拖动显隐、以及恢复播放时语音音效的实际触发偏移。

### 全场景接入与维护（Dating1–24）

- [通用图谱逻辑](../src/utils/datingMap.ts)直接读取运行时场景，按阶段、工具和原始点 key 建树。过滤无拖拽行为的陀螺仪占位，保留真实拖拽；同阶段、同工具的重号按骨骼排序区分。Dating24 仍走原有命名、时间窗和关键帧。
- [Spine 采样脚本](../scripts/generate-dating-map-checkpoints.mjs)按场景读取骨骼和图集元数据，不加载贴图或音频。按阶段、工具和播放变体采样待机、点按、连点及长按成功动画，使用与触点标记相同的世界坐标限制。以实际采样到的连续窗口生成[定位表](../src/data/dating-map-checkpoints.json)。仅观察到可见帧、不能唯一归因的触点也能定位，但不凭姿势推断树上的父节点。
- 未采到定位帧的点仍在树上；触发前置互动后可通过当前可见标记定位。Dating1–23 的专名按原始点 key 另行维护；没有可靠画面证据的点保留编号。见[视觉命名验收](./dating-map-visual-qa/README.md)，其中区分了逐图复核与像素匹配，并附有逐点证据。
- 触点骨骼落在标记范围内不代表在所有画面比例下都可见，也不代表拖拽、计分、结束动作和音频都已实测。更新素材后应重新生成并手测；不要把骨骼采样当成完整的端到端验收。

从 BD2ModPreview 仓库根目录执行：

```text
node scripts/generate-dating-map-checkpoints.mjs ../Brown-Dust-2-Asset src/data/dating-map-checkpoints.json
node --test tests/*.test.mjs
node tests/dating-map-browser-smoke.mjs
npm run build
```

生成器可选第三个路径参数输出逐场景审计 JSON。浏览器冒烟测试使用本机 Edge（或设置 `EDGE_PATH`），验证真实图谱组件的选中、切换、悬停和语言事件，不加载游戏图片。单元测试在邻接资源库或 `BD2_ASSET_ROOT` 可用时检查全部场景及真实骨骼定位帧。

### 当前覆盖：资源提交 bbb9883a

以下是本地资源库内 24 份原始场景配置的统计。Dating23 的旧导出兼容修补另外会在运行时注入一个真实拖拽点，不计入原始配置总数。

| 场景 | 阶段 | 图谱触点 | 新采样定位 | 可定位但未判定父点 | 未采到跳转帧 |
| --- | ---: | ---: | ---: | ---: | ---: |
| illust_dating1 | 3 | 68 | 0 | 0 | 0 |
| illust_dating2 | 3 | 60 | 0 | 0 | 0 |
| illust_dating3 | 2 | 39 | 4 | 0 | 0 |
| illust_dating4 | 2 | 58 | 0 | 0 | 0 |
| illust_dating5 | 2 | 50 | 5 | 0 | 2 |
| illust_dating6 | 6 | 49 | 20 | 0 | 0 |
| illust_dating7 | 2 | 63 | 14 | 2 | 0 |
| illust_dating8 | 3 | 62 | 6 | 0 | 12 |
| illust_dating9 | 2 | 77 | 25 | 16 | 0 |
| illust_dating10 | 3 | 58 | 16 | 8 | 0 |
| illust_dating11 | 4 | 61 | 27 | 2 | 0 |
| illust_dating12 | 3 | 87 | 26 | 13 | 0 |
| illust_dating13 | 3 | 52 | 17 | 4 | 0 |
| illust_dating14 | 2 | 132 | 68 | 24 | 0 |
| illust_dating15 | 3 | 68 | 14 | 0 | 2 |
| illust_dating16 | 2 | 119 | 7 | 0 | 5 |
| illust_dating17 | 2 | 62 | 17 | 0 | 0 |
| illust_dating18 | 7 | 88 | 27 | 3 | 0 |
| illust_dating19 | 2 | 58 | 2 | 0 | 1 |
| illust_dating20 | 7 | 83 | 29 | 13 | 0 |
| illust_dating21 | 3 | 53 | 14 | 3 | 1 |
| illust_dating22 | 2 | 50 | 3 | 0 | 0 |
| illust_dating23 | 4 | 74 | 28 | 3 | 0 |
| illust_dating24 | 5 | 58 | 沿用精校图谱 | — | — |
| 合计 | 77 | 1629 | 369 | 91（含在 369 中） | 23 |

默认版未采到跳转帧的待复核点（阶段/工具/触点 ID）：

- `illust_dating5`：`2/1/32`、`2/2/31`。
- `illust_dating8`：`1/0/32`、`1/0/31`、`1/0/27`、`1/0/26`、`1/2/27`、`1/2/22`、`1/2/21`、`1/12/27`、`3/2/26`、`3/2/24`、`3/12/23`、`3/12/25`。
- `illust_dating15`：`1/0/9`、`2/0/19`。
- `illust_dating16`：`1/21/12`、`1/21/11`、`1/22/12`、`1/22/11`、`2/0/44`。
- `illust_dating19`：`1/0/14`。
- `illust_dating21`：`2/0/14`。
