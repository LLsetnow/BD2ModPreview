# BD2ModPreview

**简体中文** | [English](README.en.md)

用于预览**《棕色尘埃 2》Mod** 的轻量级 Spine 动画查看器，可由 [BD2ModManager](https://github.com/bruhnn/BD2ModManager) 启动。

`online` 分支提供浏览器预览模式：打开左侧角色列表即可按需从 [Brown-Dust-2-Asset](https://github.com/LLsetnow/Brown-Dust-2-Asset) 加载官方 Spine 素材。网页模式不支持读取本地 Mod 文件夹或连接 BD2ModManager。首次启用 Pages 时，在仓库 **Settings → Pages → Build and deployment** 中将来源设为 **GitHub Actions**；之后推送 `online` 分支会自动发布。

本分支新增立绘服装背景、人物点击动作与角色语音，以及与技能过场动画同步的音效和台词。

## macOS 版

从 [GitHub Releases](https://github.com/LLsetnow/BD2ModPreview/releases/tag/v1.0.15-macos.1) 下载通用 DMG。打开 Mod 文件夹、ZIP／RAR／7z 压缩包，或单独的 Spine 文件。点击「官方资源」浏览官方立绘和动画。支持 macOS 12 及以上的 Apple Silicon 和 Intel Mac。

在 macOS 上构建通用安装包，先安装 Xcode 命令行工具和 Rust，然后运行。

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
pnpm install --frozen-lockfile
pnpm tauri build --target universal-apple-darwin --bundles dmg -- --locked
```

## 立绘：静态展示与背景

打开已识别的角色立绘后，会自动显示对应服装的背景。暂停动画即可静态查看，也可以平移、缩放画面，并通过**立绘背景**按钮切换当前预览的背景显示。

背景映射覆盖 **207 套服装**。原版资源和使用已识别骨骼文件名的 Mod 共用同一映射；手动选择的背景会保留。

![暂停查看角色立绘，并切换对应服装背景的显示](docs/media/standing-display.gif)

## 立绘：点击互动与语音

点击人物的可见区域，会播放一次互动动作，并从该服装的**三条官方普通台词**中随机选择一条播放。动作结束后，人物返回待机状态。

- 连续点击会中止上一句语音，并避免紧接着重复同一句。
- 拖拽用于平移画面，点击背景不会触发人物互动。
- 在**设置 → 立绘点击互动**中，可以调整互动开关、语音语言和音量。
- 预览控制栏的**角色语音**按钮可快速静音。
- 支持日语和韩语。当前服装缺少所选语言时，会使用另一种可用语言，并提示实际播放的语言。

![点击人物触发互动动作与随机语音，动作结束后返回待机](docs/media/standing-interaction.gif)

## 技能过场：动画、音效与台词

支持的技能资源打开后，默认进入**游戏过场动画（预览）**，按照完整的游戏时间轴同步播放动画、技能音效和角色台词。

暂停、继续、重播、拖动进度和循环播放都会同步处理声音。切换资源或关闭预览时，会停止当前声音。如果在时间轴加载期间手动选择了其他动画或自定义序列，会保留手动选择。

技能台词与立绘共用语音语言和语音音量设置。在**设置 → 技能演出音频**中，可以分别开关技能台词、技能音效，并单独调整音效音量。预览会显示实际加载的语言、备用语言和缺失音频提示。

![技能过场预览显示日语音频状态，并同步暂停和继续动画与声音](docs/media/skill-cutscene-audio.gif)

**GIF 演示没有声音。** 应用会从配置好的本地音频素材库中播放语音和音效。

## 播放版本设置（V1 / V2 / V3）

在**设置 → 播放版本**中，可以切换当前动画的默认播放版本，修改后会同步作用于**立绘、技能动画和约会内容**：

- **V1**：`18-`
- **V2**：`18+`
- **V3**：`19+`（**默认播放版本**）

若当前角色或动画没有对应的 `_v2` / `_v3` 变体，预览会自动回退到无后缀的原版动画。

## 本地素材库

Preview 会优先使用 BD2ModManager 设置中的共享素材库。未配置共享目录时，Preview 会自动创建 `Brown-Dust-2-Asset` 子目录，保存按需下载的素材。正式版将该目录放在 `BD2ModPreview.exe` 旁边，开发模式将其放在项目根目录。使用已识别骨骼文件名的角色 Mod，可以复用素材库中的原版服装背景和语音。

相关目录结构如下：

```text
Brown-Dust-2-Asset/
├─ spine/
│  ├─ char/
│  └─ cutscenes/
├─ ui/
│  └─ novel_background/
├─ backgrounds/
│  └─ cutscene/
└─ audio/
   ├─ char/
   │  ├─ index.json
   │  ├─ ja-JP/
   │  └─ ko-KR/
   └─ cutscene/
      ├─ index.json
      ├─ timelines/
      ├─ sfx/
      ├─ ja-JP/
      └─ ko-KR/
```

**提取后的音频文件和运行索引需要单独准备**，它们不包含在本仓库或 EXE 中。选择素材库根目录不会复制素材。

当前已验证的本地提取数据包括：

| 内容 | 覆盖范围 |
| --- | --- |
| 立绘服装背景 | 207 套服装映射 |
| 立绘普通台词 | 日语 621 条；韩语 549 条 |
| 技能过场时间轴 | 174 个过场；538 个音频片段 |
| 技能音频文件 | 音效 174 个；日语台词 360 条；韩语台词 310 条 |

实际覆盖范围取决于游戏安装目录中的可用文件。在当前快照中，50 条缺失的韩语技能台词可以使用日语备用音频，另有 1 条台词在已安装的两种语言中均缺失。缺少音频不会阻止动画播放。

素材格式、映射关系、提取来源和播放行为详见：

- [立绘与背景映射](docs/illustration-backgrounds.md)
- [立绘点击互动与语音](docs/standing-interactions.md)
- [技能过场音频](docs/skill-cutscene-audio.md)

## 使用方法

通常由 BD2ModManager 启动预览，也可以手动打开 Mod 文件夹：

```powershell
BD2ModPreview.exe "D:\Mods\My Costume"
```

文件夹中需要包含 `.skel` 或 `.json` 骨骼文件、对应的 `.atlas` 文件，以及所需的 PNG 纹理。

### 手动选择动画与自定义序列

在动画列表中选择单个动画，或创建自定义播放序列。关闭**循环动画**后可单次播放。

使用自定义音频时，选择包含已提取的 `.ogg`、`.mp3` 或 `.wav` 文件的文件夹。自动匹配会使用 Spine 事件中的音频路径或动画名称；**完整序列音频**可为整个自定义序列指定一个音频文件。

## 开发

```sh
pnpm install
pnpm dev
pnpm build
node --test tests/*.test.mjs
```

构建 Windows 应用可使用现有的 Tauri 构建流程：

```sh
pnpm tauri build
```

## Spine 运行时许可

本项目使用 [Esoteric Software](http://esotericsoftware.com/) 提供的官方 Spine 运行时。

Spine 运行时遵循其独立的许可条款。**使用或分发基于这些运行时构建的项目，需要持有有效的 Spine 许可证。**

[Spine 运行时许可](http://esotericsoftware.com/spine-runtimes-license)

> 本预览工具用于学习与调试，与 Esoteric Software 无关联，也未获得其背书。

## 相关项目

- [BD2ModManager](https://github.com/bruhnn/BD2ModManager) — 内置 BD2ModPreview 支持的 Mod 管理器。

## 许可证

项目代码遵循 [MIT 许可证](LICENSE)。Spine 运行时和游戏媒体资源保留各自的许可条款。
