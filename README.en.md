# BD2ModPreview

[简体中文](README.md) | **English**

A lightweight Spine animation previewer for **Brown Dust 2** mods, used by [BD2ModManager](https://github.com/bruhnn/BD2ModManager).

The `online` branch adds a browser preview mode. Open the character list to load official Spine assets on demand from [Brown-Dust-2-Asset](https://github.com/LLsetnow/Brown-Dust-2-Asset). The web mode cannot read local mod folders or connect to BD2ModManager. To enable Pages, set **Settings → Pages → Build and deployment** to **GitHub Actions**; subsequent pushes to `online` deploy automatically.

This fork adds costume backgrounds for standing illustrations, click interactions with character voices, and synchronized sound effects and dialogue for game skill cutscenes.

## macOS

Download the universal DMG from [GitHub Releases](https://github.com/LLsetnow/BD2ModPreview/releases/tag/v1.0.15-macos.1). Open a mod folder, ZIP/RAR/7z archive, or Spine file. Use **Official Resources** to browse original game assets and play animations. Supports Apple Silicon and Intel Macs on macOS 12 or newer.

Install Xcode Command Line Tools and Rust, then run these commands to build a universal macOS package.

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
pnpm install --frozen-lockfile
pnpm tauri build --target universal-apple-darwin --bundles dmg -- --locked
```

## Standing illustrations: display and backgrounds

Open a recognized standing illustration to show the character with its matching costume background. Pause the animation for a still view, pan or zoom to inspect it, and use **Illustration background** to toggle the background for that preview.

The mapping covers **207 costumes**. Original assets and Mods with recognized skeleton filenames use the same mapping. Backgrounds selected manually are preserved.

![Paused standing illustration with its costume background toggled off and on](docs/media/standing-display.gif)

## Standing illustrations: click interactions and voices

Click the visible character to play its interaction motion once and randomly choose one of its **three official normal voice lines**. The character returns to idle when the motion finishes.

- Repeated clicks replace the previous voice and avoid immediately repeating the same line.
- Dragging pans the view; clicking the background does not trigger the character.
- **Settings → Standing illustration interactions** controls interactions, voice language, and volume.
- The preview's **Character voice** button provides quick mute.
- Choose Japanese or Korean. If the selected language is unavailable for that costume, the preview uses the other available language and reports the actual language.

![Clicking a standing character triggers its motion and a random voice, then returns to idle](docs/media/standing-interaction.gif)

## Skill cutscenes: animation, effects, and dialogue

Supported skill assets open directly in **In-game cutscene (Experimental)**. The complete game timeline plays the animation, sound effects, and character dialogue together.

Pause, resume, restart, seek, and loop keep the audio aligned with the animation. Switching assets or closing a preview stops its sounds. A manual animation or sequence selected while the timeline loads is preserved.

Skill dialogue shares the standing voice language and voice volume settings. **Settings → Skill cutscene audio** provides separate voice and sound effect switches, plus sound effect volume. The preview reports the loaded language, fallback voices, and missing audio.

![Game skill cutscene preview with Japanese audio status and synchronized pause and resume](docs/media/skill-cutscene-audio.gif)

**The GIFs are silent.** The application plays voices and effects from the configured local audio library.

## Playback Version Settings (V1 / V2 / V3)

In **Settings → Playback version**, you can switch the animation playback version. Changes apply to **standing illustrations, skill cutscenes, and dating interactions**:

- **V1**: `18-`
- **V2**: `18+`
- **V3**: `19+` (**default**)

If a character or animation does not have a matching `_v2` or `_v3` variant, the preview automatically falls back to the base animation.

## Local asset library

Preview uses the shared asset library configured in BD2ModManager when available. With no shared directory configured, Preview creates a `Brown-Dust-2-Asset` folder for assets downloaded on demand. The release creates it beside `BD2ModPreview.exe`, and development mode creates it in the project root. Recognized character Mods can reuse the original costume backgrounds and audio from that library.

The relevant layout is:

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

**Extracted audio files and their runtime catalogs must be supplied separately.** They are not bundled in this repository or the EXE. Choosing a library root does not copy the assets.

The verified local extraction currently contains:

| Content | Coverage |
| --- | --- |
| Standing costume backgrounds | 207 costume mappings |
| Standing normal voices | 621 Japanese lines; 549 Korean lines |
| Skill cutscene timelines | 174 cutscenes; 538 audio clips |
| Skill audio files | 174 effects; 360 Japanese voices; 310 Korean voices |

Coverage depends on the files available in your game installation. In this snapshot, 50 missing Korean skill lines can use Japanese fallback; one skill line is absent from both installed languages. Missing audio does not block the animation.

See the detailed documentation for asset formats, mappings, extraction provenance, and playback behavior:

- [Illustration backgrounds](docs/illustration-backgrounds.md)
- [Standing interactions and voices](docs/standing-interactions.md)
- [Skill cutscene audio](docs/skill-cutscene-audio.md)

## Usage

BD2ModManager normally launches the previewer. You can also open a Mod folder manually:

```powershell
BD2ModPreview.exe "D:\Mods\My Costume"
```

The folder must contain a `.skel` or `.json` skeleton, its `.atlas`, and the corresponding PNG textures.

### Manual animations and custom sequences

Use the animation list to choose an individual animation or create a custom sequence. Turn off **Loop Animation** to play once.

For custom audio, choose a folder containing extracted `.ogg`, `.mp3`, or `.wav` clips. Automatic matching uses Spine event audio paths or animation names. **Full-sequence audio** assigns one clip to the complete custom sequence.

## Development

```sh
pnpm install
pnpm dev
pnpm build
node --test tests/*.test.mjs
```

To build the Windows application, use the existing Tauri build workflow:

```sh
pnpm tauri build
```

## Spine Runtime License

This project uses the official Spine runtimes provided by [Esoteric Software](http://esotericsoftware.com/).

These runtimes have their own license terms. **You must have a valid Spine license** to use or distribute projects built with them.

[Spine Runtimes License](http://esotericsoftware.com/spine-runtimes-license)

> This previewer is for educational and debugging purposes. It is not affiliated with or endorsed by Esoteric Software.

## Related project

- [BD2ModManager](https://github.com/bruhnn/BD2ModManager) — Mod manager with built-in support for BD2ModPreview.

## License

Project code is licensed under the [MIT License](LICENSE). Spine runtimes and game media retain their respective licenses.
