<p align="center">
  <img src="assets/logo.png" alt="Firefighting Simulator 2026 — Fire Commander" width="128" />
</p>

<h1 align="center">Firefighting Simulator 2026 — Fire Commander</h1>

<p align="center">Browser driving and firefighting prototype built around an HLF 20, with Farming Simulator 25 vehicle source files in the same repository.</p>

<p align="center">
  <a href="#readme-en"><img alt="English" src="https://img.shields.io/badge/English-EN-0F766E?style=for-the-badge" /></a>
  <a href="#readme-de"><img alt="Deutsch" src="https://img.shields.io/badge/Deutsch-DE-0F766E?style=for-the-badge" /></a>
  <a href="#readme-zh"><img alt="中文" src="https://img.shields.io/badge/%E4%B8%AD%E6%96%87-ZH-0F766E?style=for-the-badge" /></a>
</p>

<p align="center">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-Three.js-F7DF1E?style=flat-square&logo=javascript&logoColor=black" />
  <img alt="version" src="https://img.shields.io/badge/version-2026-0F172A?style=flat-square" />
  <img alt="status" src="https://img.shields.io/badge/status-prototype-0369A1?style=flat-square" />
</p>

<a id="readme-en"></a>

## English

### Overview

Fire Commander is a Three.js scene served from `public/`. The player drives an HLF 20, uses a pump, monitor, and hose, and runs one of four timed missions in a generated city. The page language is Simplified Chinese (`html lang="zh-CN"`). The build string in `public/src/main.js` is `2026.12.07-b5`.

`assets_src/` holds a third-party Farming Simulator 25 mod source for the Lizard HLF 20 (`modDesc.xml` names author SoSi-Modding and version `1.1.0.1`). That tree is not an installable mod zip by itself. The browser loads `public/models/lizard_hlf20.glb` through `public/vehicles/lizard_hlf20.json`. Pump pressure, flow, and tank size in the browser are gameplay numbers. They are not a datasheet for a real HLF 20, and they do not match every figure in the mod description.

### What it does

Driving uses W or ArrowUp for throttle, S or ArrowDown for brake and, near a stop, reverse, A/ArrowLeft and D/ArrowRight to steer, and Shift as the handbrake. Space sounds the horn. L toggles beacons. C cycles chase, cab, and orbit cameras; mouse movement offsets the view and resets when the camera changes. A gamepad can supply throttle, brake, steer, and handbrake through the Gamepad API.

Firefighting controls, from `public/src/main.js`:

| Input | Action |
|---|---|
| P | Pump on or off |
| M | Roof monitor; mouse aims, left button sprays |
| H | Hose; mouse aims, left button sprays |
| F | Connect or disconnect a hydrant when one is near |
| Esc | Pause |
| Enter | Start the selected mission from the menu |

`public/src/systems/water.js` sets the browser tank at 2,000 L, monitor flow 1,200 L/min at 8.5 bar, hose flow 300 L/min at 4.5 bar, idle flow 220 L/min, and hydrant refill 900 L/s. The vehicle JSON description also says a 2,000 L tank and 110 km/h. `assets_src/modDesc.xml` instead records 1,600 L, 320 hp, 110 km/h, and an in-game price of 259,000 for the FS25 mod. Treat both sets as game data.

Missions in `public/src/systems/missions.js`:

| Id | Name | Time limit | Notes in the mission text |
|---|---|---:|---|
| `structure` | 建筑火灾 | 210 s | One structure fire, return to station |
| `vehicle` | 车辆火灾 | 165 s | One vehicle fire, no return required |
| `forest` | 山林火 | 240 s | Five wildland fires, no return required |
| `multi` | 多发火情 | 300 s | Three fires, return to station |

A success score starts at 1200, adds time left times 10 and a water-efficiency term, and subtracts a damage penalty. Ranks are S, A, B, or C from that total. Failure, including timeout, is rank D. These ranks are game scoring only.

The city, fires, smoke, water, and audio are generated in the browser (Canvas minimap, Web Audio API). Settings in the page change shadows, pixel ratio, particle density, volume, and time of day.

### Repository layout

- `public/index.html`, `public/styles.css`, `public/src/main.js` — entry, UI, and loop
- `public/src/core/` — input and audio
- `public/src/systems/` — vehicle, truck, fire, water, missions, vehicle registry
- `public/src/world/` — city, sky, textures
- `public/src/ui/hud.js` — instruments, minimap, results
- `public/models/lizard_hlf20.glb`, `public/models/lizard_hlf20.meta.json`
- `public/vehicles/` — vehicle pack JSON
- `public/vendor/three/` — local Three.js and its `LICENSE`
- `assets_src/` — FS25 I3D, shapes, XML, DDS textures, wheels, lights, hand tools, `l10n/`, `modDesc.xml`
- `tools/serve.py` — static server for `public/` with caching disabled
- `tools/i3d2gltf/convert.py` — converter; imports NumPy and Pillow
- `tools/i3d2gltf/vendor_giants/` — decoder modules vendored from the MIT I3d-Blender-Addon
- `prompts/01-model-conversion.md` — conversion target, not proof that every named output exists
- `tests/vehicle-regression.html` — browser regression page

`prompts/01-model-conversion.md` also names `tools/i3d2gltf/validate_glb.py` and `tools/i3d2gltf/ATTRIBUTION.md`. Those two files are not in the tree. `vendor_giants/__init__.py` points at the missing attribution file. The module header itself says the decoder source is the MIT I3d-Blender-Addon.

### Requirements

- Python 3 to run `tools/serve.py`. That server uses only the standard library.
- A current browser with WebGL. The game is ES modules and is not meant to be opened as a `file://` document.
- NumPy and Pillow if `tools/i3d2gltf/convert.py` is run. This repository has no Python requirements file, so those imports are not pinned here.
- No npm install and no frontend build are required to play.

### Quick start

```bash
python tools/serve.py
```

Open `http://127.0.0.1:8123`. Another port: `python tools/serve.py 9000`.

From the repository root, the regression page is outside `public/`, so the game server does not host it:

```bash
python -m http.server 8124 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8124/tests/vehicle-regression.html`.

A plain static server of the game folder is `python -m http.server 8123 --directory public`. Unlike `tools/serve.py`, it does not send the no-cache headers.

### Notes

- Fire spread, water, and vehicle motion are simplified gameplay. They are not fire-engineering calculations and not a training certificate.
- Do not copy, modify, or redistribute `assets_src/` or the GLB until the FS25 mod license, the GIANTS terms, and the vendored decoder license have been checked. A visible repository is not that permission.
- There is no root `LICENSE` file. `public/vendor/three/LICENSE` covers the bundled Three.js only.
- The regression page and the missing validator mean the asset path should be rechecked after a conversion change. Presence of `lizard_hlf20.glb` shows a model file is shipped; it does not show that `validate_glb.py` was run from this tree.

<a id="readme-de"></a>

## Deutsch

### Überblick

Fire Commander ist eine Three.js-Szene, die aus `public/` bereitgestellt wird. Der Spieler fährt ein HLF 20, nutzt Pumpe, Werfer und Schlauch und fährt eines von vier zeitbegrenzten Einsätzen in einer erzeugten Stadt. Die Seitensprache ist vereinfachtes Chinesisch (`html lang="zh-CN"`). Die Build-Kennung in `public/src/main.js` lautet `2026.12.07-b5`.

`assets_src/` enthält den Quellstand eines fremden Farming-Simulator-25-Mods für den Lizard HLF 20 (`modDesc.xml` nennt den Autor SoSi-Modding und die Version `1.1.0.1`). Dieser Baum ist für sich kein installierbares Mod-ZIP. Der Browser lädt `public/models/lizard_hlf20.glb` über `public/vehicles/lizard_hlf20.json`. Pumpendruck, Durchfluss und Tankgröße im Browser sind Spielwerte. Sie sind kein Datenblatt eines realen HLF 20 und stimmen nicht mit jeder Angabe in der Mod-Beschreibung überein.

### Funktionsumfang

Die Fahrt nutzt W oder Pfeil nach oben für Gas, S oder Pfeil nach unten für Bremse und nahe dem Stillstand für Rückwärts, A/Pfeil links und D/Pfeil rechts zum Lenken sowie Umschalt für die Feststellbremse. Leertaste betätigt die Hupe. L schaltet die Blaulichter. C wechselt Verfolger-, Fahrerhaus- und Orbit-Kamera; die Maus verschiebt den Blick und setzt ihn beim Kamerawechsel zurück. Ein Gamepad kann Gas, Bremse, Lenkung und Feststellbremse über die Gamepad API liefern.

Löschsteuerung aus `public/src/main.js`:

| Eingabe | Wirkung |
|---|---|
| P | Pumpe ein oder aus |
| M | Dachwerfer; Maus zielt, linke Taste sprüht |
| H | Schlauch; Maus zielt, linke Taste sprüht |
| F | Hydranten verbinden oder trennen, wenn einer in der Nähe ist |
| Esc | Pause |
| Enter | Gewählten Einsatz aus dem Menü starten |

`public/src/systems/water.js` setzt den Browser-Tank auf 2.000 L, den Werfer auf 1.200 L/min bei 8,5 bar, den Schlauch auf 300 L/min bei 4,5 bar, den Leerlauf auf 220 L/min und die Hydrantenfüllung auf 900 L/s. Die Fahrzeug-JSON nennt ebenfalls 2.000 L und 110 km/h. `assets_src/modDesc.xml` nennt für den FS25-Mod dagegen 1.600 L, 320 PS, 110 km/h und einen Spielpreis von 259.000. Beide Sätze sind Spieldaten.

Einsätze in `public/src/systems/missions.js`:

| Id | Name | Zeitlimit | Hinweis im Einsatztext |
|---|---|---:|---|
| `structure` | 建筑火灾 | 210 s | Ein Gebäudebrand, Rückkehr zur Wache |
| `vehicle` | 车辆火灾 | 165 s | Ein Fahrzeugbrand, keine Rückkehr verlangt |
| `forest` | 山林火 | 240 s | Fünf Vegetationsbrände, keine Rückkehr verlangt |
| `multi` | 多发火情 | 300 s | Drei Brände, Rückkehr zur Wache |

Eine erfolgreiche Wertung beginnt bei 1200, addiert verbleibende Zeit mal 10 und einen Wassereffizienzterm und zieht einen Schadensabzug ab. Die Ränge sind S, A, B oder C aus dieser Summe. Ein Fehlschlag, einschließlich Zeitablauf, ist Rang D. Die Ränge sind nur Spielwertung.

Stadt, Feuer, Rauch, Wasser und Ton werden im Browser erzeugt (Canvas-Minikarte, Web Audio API). Die Seiteneinstellungen ändern Schatten, Pixelverhältnis, Partikeldichte, Lautstärke und Tageszeit.

### Repository-Struktur

- `public/index.html`, `public/styles.css`, `public/src/main.js` — Einstieg, Oberfläche und Schleife
- `public/src/core/` — Eingabe und Ton
- `public/src/systems/` — Fahrzeug, Löschfahrzeug, Feuer, Wasser, Einsätze, Fahrzeugregister
- `public/src/world/` — Stadt, Himmel, Texturen
- `public/src/ui/hud.js` — Instrumente, Minikarte, Ergebnis
- `public/models/lizard_hlf20.glb`, `public/models/lizard_hlf20.meta.json`
- `public/vehicles/` — JSON der Fahrzeugpakete
- `public/vendor/three/` — lokales Three.js und dessen `LICENSE`
- `assets_src/` — FS25-I3D, Shapes, XML, DDS-Texturen, Räder, Leuchten, Handgeräte, `l10n/`, `modDesc.xml`
- `tools/serve.py` — statischer Server für `public/` ohne Cache
- `tools/i3d2gltf/convert.py` — Konverter; importiert NumPy und Pillow
- `tools/i3d2gltf/vendor_giants/` — Decodermodule aus dem MIT-lizenzierten I3d-Blender-Addon
- `prompts/01-model-conversion.md` — Konvertierungsziel, kein Nachweis, dass jede genannte Ausgabe existiert
- `tests/vehicle-regression.html` — Browser-Regressionsseite

`prompts/01-model-conversion.md` nennt außerdem `tools/i3d2gltf/validate_glb.py` und `tools/i3d2gltf/ATTRIBUTION.md`. Diese beiden Dateien fehlen. `vendor_giants/__init__.py` verweist auf die fehlende Attribution-Datei. Der Modulkopf selbst nennt als Decoder-Quelle das MIT-lizenzierte I3d-Blender-Addon.

### Voraussetzungen

- Python 3 für `tools/serve.py`. Dieser Server nutzt nur die Standardbibliothek.
- Ein aktueller Browser mit WebGL. Das Spiel besteht aus ES-Modulen und ist nicht als `file://`-Dokument gedacht.
- NumPy und Pillow, wenn `tools/i3d2gltf/convert.py` ausgeführt wird. Eine Python-Anforderungsdatei fehlt, die Importe sind hier nicht festgeschrieben.
- Zum Spielen sind weder npm-Installation noch ein Frontend-Build erforderlich.

### Schnellstart

```bash
python tools/serve.py
```

`http://127.0.0.1:8123` öffnen. Anderer Port: `python tools/serve.py 9000`.

Die Regressionsseite liegt außerhalb von `public/`, der Spielserver stellt sie daher nicht bereit. Im Stammverzeichnis:

```bash
python -m http.server 8124 --bind 127.0.0.1
```

Danach `http://127.0.0.1:8124/tests/vehicle-regression.html` öffnen.

Ein einfacher Statikserver des Spielordners ist `python -m http.server 8123 --directory public`. Anders als `tools/serve.py` sendet er keine No-Cache-Header.

### Hinweise

- Brandausbreitung, Wasser und Fahrzeugbewegung sind vereinfachtes Spiel. Sie sind keine brandschutztechnische Berechnung und kein Ausbildungsnachweis.
- `assets_src/` und die GLB nicht kopieren, ändern oder weitergeben, bevor die Lizenz des FS25-Mods, die GIANTS-Bedingungen und die Lizenz des eingebundenen Decoders geprüft sind. Ein sichtbares Repository ist diese Erlaubnis nicht.
- Eine `LICENSE`-Datei im Stamm fehlt. `public/vendor/three/LICENSE` gilt nur für das mitgelieferte Three.js.
- Die Regressionsseite und der fehlende Validator bedeuten, dass der Asset-Pfad nach einer Konvertierungsänderung erneut zu prüfen ist. Das Vorhandensein von `lizard_hlf20.glb` zeigt eine ausgelieferte Modelldatei; es zeigt nicht, dass `validate_glb.py` aus diesem Baum gelaufen ist.

<a id="readme-zh"></a>

## 中文

### 概述

Fire Commander 是从 `public/` 提供的 Three.js 场景。玩家驾驶 HLF 20，使用水泵、车载水炮和水带，并在生成的城市中完成四项限时任务之一。页面语言为简体中文（`html lang="zh-CN"`）。`public/src/main.js` 中的构建标识是 `2026.12.07-b5`。

`assets_src/` 存放第三方 Farming Simulator 25 模组源文件，对象是 Lizard HLF 20（`modDesc.xml` 中的作者为 SoSi-Modding，版本 `1.1.0.1`）。该目录本身不是可直接安装的模组压缩包。浏览器通过 `public/vehicles/lizard_hlf20.json` 加载 `public/models/lizard_hlf20.glb`。浏览器里的泵压、流量和水罐容量是玩法数值，不是真实 HLF 20 的技术规格，也与模组说明中的部分数字不一致。

### 功能

驾驶：W 或上方向键为油门，S 或下方向键为制动并在接近停止时倒车，A/左方向键与 D/右方向键转向，Shift 为手刹。空格鸣笛。L 切换警灯。C 在追尾、驾驶室和环绕视角之间循环；鼠标移动改变观察角度，切换摄像机时偏角重置。手柄可通过 Gamepad API 提供油门、制动、转向和手刹。

灭火操作来自 `public/src/main.js`：

| 输入 | 作用 |
|---|---|
| P | 水泵开或关 |
| M | 车载水炮；鼠标瞄准，按住左键喷射 |
| H | 水带；鼠标瞄准，按住左键喷射 |
| F | 附近有消火栓时连接或断开补水 |
| Esc | 暂停 |
| Enter | 从菜单开始所选任务 |

`public/src/systems/water.js` 将浏览器水罐设为 2,000 L，车载水炮 1,200 L/min、8.5 bar，水带 300 L/min、4.5 bar，空载流量 220 L/min，消火栓补水 900 L/s。车辆 JSON 的说明同样写 2,000 L 和 110 km/h。`assets_src/modDesc.xml` 对 FS25 模组记录的则是 1,600 L、320 hp、110 km/h 以及游戏内价格 259,000。两套数字都只是游戏数据。

`public/src/systems/missions.js` 中的任务：

| Id | 名称 | 时限 | 任务文本中的说明 |
|---|---|---:|---|
| `structure` | 建筑火灾 | 210 秒 | 一处建筑火灾，需返回消防站 |
| `vehicle` | 车辆火灾 | 165 秒 | 一处车辆火灾，不要求返回 |
| `forest` | 山林火 | 240 秒 | 五处林地火点，不要求返回 |
| `multi` | 多发火情 | 300 秒 | 三处火点，需返回消防站 |

成功得分从 1200 起，加上剩余时间乘以 10 以及用水效率项，再减去车辆损伤扣分。等级由该总分划分为 S、A、B 或 C。失败（含超时）为 D。这些等级只属于游戏计分。

城市、火焰、烟雾、水流和声音都在浏览器中生成（Canvas 小地图、Web Audio API）。页面设置可调整阴影、渲染像素比、粒子密度、音量和昼夜。

### 仓库结构

- `public/index.html`、`public/styles.css`、`public/src/main.js` — 入口、界面和主循环
- `public/src/core/` — 输入与音频
- `public/src/systems/` — 车辆、消防车、火灾、供水、任务和车辆注册表
- `public/src/world/` — 城市、天空和纹理
- `public/src/ui/hud.js` — 仪表、小地图和结算
- `public/models/lizard_hlf20.glb`、`public/models/lizard_hlf20.meta.json`
- `public/vehicles/` — 车辆包 JSON
- `public/vendor/three/` — 本地 Three.js 及其 `LICENSE`
- `assets_src/` — FS25 的 I3D、shapes、XML、DDS 纹理、车轮、灯光、手持装备、`l10n/`、`modDesc.xml`
- `tools/serve.py` — 为 `public/` 提供禁用缓存的静态服务
- `tools/i3d2gltf/convert.py` — 转换脚本；导入 NumPy 和 Pillow
- `tools/i3d2gltf/vendor_giants/` — 来自 MIT 许可的 I3d-Blender-Addon 的解码模块
- `prompts/01-model-conversion.md` — 转换目标，不能证明其中列出的每项产物都存在
- `tests/vehicle-regression.html` — 浏览器回归页

`prompts/01-model-conversion.md` 还提到 `tools/i3d2gltf/validate_glb.py` 和 `tools/i3d2gltf/ATTRIBUTION.md`。这两个文件不在目录中。`vendor_giants/__init__.py` 指向缺失的归属文件。模块头本身写明解码器来源是 MIT 许可的 I3d-Blender-Addon。

### 环境要求

- 运行 `tools/serve.py` 需要 Python 3。该服务器只用标准库。
- 需要支持 WebGL 的当前浏览器。游戏使用 ES Modules，不应以 `file://` 直接打开。
- 运行 `tools/i3d2gltf/convert.py` 需要 NumPy 和 Pillow。仓库没有 Python 依赖清单，因此这些导入没有在此固定版本。
- 游玩不需要 npm 安装，也不需要前端构建。

### 快速开始

```bash
python tools/serve.py
```

打开 `http://127.0.0.1:8123`。其他端口：`python tools/serve.py 9000`。

回归页不在 `public/` 内，游戏服务器不会托管它。在仓库根目录执行：

```bash
python -m http.server 8124 --bind 127.0.0.1
```

然后打开 `http://127.0.0.1:8124/tests/vehicle-regression.html`。

也可以用 `python -m http.server 8123 --directory public` 提供游戏目录。与 `tools/serve.py` 不同，它不会发送禁用缓存的响应头。

### 说明

- 火势蔓延、水流和车辆运动是简化玩法，不是消防工程计算，也不是培训认证。
- 在核对 FS25 模组许可、GIANTS 条款以及随附解码器许可之前，不要复制、修改或再分发 `assets_src/` 和 GLB。仓库可见不等于获得这些许可。
- 根目录没有 `LICENSE` 文件。`public/vendor/three/LICENSE` 只覆盖随附的 Three.js。
- 由于回归页存在而校验脚本缺失，转换改动后应重新检查资源路径。存在 `lizard_hlf20.glb` 只说明随附了模型文件，不能说明本目录中曾经运行过 `validate_glb.py`。
