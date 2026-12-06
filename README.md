# 🚒 Firefighting Simulator 2026 — Fire Commander / HLF 20

> **一款以德国 HLF 20 救援消防车为核心的 3D 消防驾驶与灭火模拟项目。**  
> 项目将浏览器端 Three.js 实时模拟、消防任务系统，以及 Farming Simulator 25（FS25）车辆资产与 GIANTS I3D/XML 资源放在同一代码仓库中。

<p align="center">
  <strong>FIRE COMMANDER · HLF 20 · EMERGENCY RESPONSE SIMULATION</strong><br/>
  <em>Drive. Respond. Deploy. Extinguish.</em>
</p>

---

## 目录

- [项目简介](#项目简介)
- [项目组成](#项目组成)
- [当前功能](#当前功能)
- [技术架构](#技术架构)
- [项目目录](#项目目录)
- [环境要求](#环境要求)
- [启动与运行](#启动与运行)
- [游戏操作](#游戏操作)
- [任务类型](#任务类型)
- [消防系统设计](#消防系统设计)
- [FS25 车辆资产](#fs25-车辆资产)
- [I3D 到 glTF 的资产转换计划](#i3d-到-gltf-的资产转换计划)
- [开发与调试](#开发与调试)
- [已知限制与开发状态](#已知限制与开发状态)
- [路线图](#路线图)
- [贡献指南](#贡献指南)
- [许可与第三方资产](#许可与第三方资产)

---

## 项目简介

**Fire Commander（消防指挥官）** 是一个围绕 HLF 20（Hilfeleistungslöschgruppenfahrzeug 20，救援消防车）构建的消防模拟原型。项目重点不是单纯展示一辆 3D 消防车，而是尝试把车辆驾驶、城市环境、火灾演化、供水和灭火作业组合成一个可交互的任务循环。

当前仓库包含两条相互关联、但运行方式不同的内容线：

| 子项目 | 说明 | 主要目录 |
|---|---|---|
| 浏览器端消防模拟 | 基于 Three.js 的实时 3D 驾驶、城市、火灾、水泵与任务模拟 | `public/` |
| FS25 HLF 20 车辆资产 | GIANTS I3D 场景、车辆 XML、纹理、灯光及本地化资源 | `assets_src/` |
| 资产解析与转换工具 | FS25 `.i3d.shapes` 数据读取及 glTF 转换相关代码 | `tools/i3d2gltf/` |
| 开发提示与技术规格 | 资产转换目标、格式约束和验收要求 | `prompts/` |

**请注意：** 浏览器模拟器是仓库中可直接启动的主要体验；FS25 资产目录是车辆资源/模组源文件。两者并不代表已经完成一键互通，也不代表仓库当前已经提供可直接安装的完整 FS25 发布包。

## 项目组成

### 1. 浏览器端：Fire Commander

浏览器端使用 Three.js 构建实时 3D 场景，提供消防车驾驶、摄像机切换、火灾粒子效果、灭火水流、任务目标和仪表 HUD。

### 2. 车辆资产：Lizard HLF 20

`assets_src/` 保存 HLF 20 相关的 GIANTS I3D/XML 模型资源、形状数据、DDS 纹理、车轮、警灯、前部爆闪灯、手持水枪及多语言文本。

### 3. 资产工具链：I3D / Shapes

`tools/i3d2gltf/` 包含 FS25 Shapes 数据读取器及相关参考实现。仓库中的转换提示文件定义了进一步生成 glTF 2.0 / GLB 车辆模型的目标和验收标准。

---

## 当前功能

以下功能以当前仓库代码为准。它们描述的是项目中已有的实现，不代表已经完成真实消防装备认证或专业训练验证。

### 驾驶与车辆

- 基于车辆质量、车轮和碰撞盒的车辆运动模拟
- 四轮配置：前轮转向、车轮驱动参数
- 油门、制动、转向和手刹输入
- 车辆速度、挡位、燃油与损伤状态显示
- 追尾视角、驾驶室视角、环绕视角三种摄像机模式
- 键盘与浏览器 Gamepad API 输入支持

### 消防与灭火

- 水罐容量、泵状态、压力和流量模拟
- 车载水炮（Monitor）与手持/车载水带模式切换
- 鼠标瞄准和持续喷水操作
- 水流粒子、水滴效果与喷射方向
- 消火栓接近检测和补水逻辑
- 火焰、烟雾、火场照明与燃烧强度变化
- 火势蔓延及喷水抑制逻辑

### 城市与任务

- 程序化城市环境和道路布局
- 消防站、消火栓及可燃目标
- 小地图、罗盘、任务目标和剩余时间显示
- 任务完成/失败结算、分数和等级评价
- 白天、黄昏、夜间等时间设置入口
- 阴影、渲染像素比、粒子密度与音量设置入口

### 界面与音频

- 中文主菜单、任务选择、操作说明和暂停界面
- 车辆仪表盘、燃油、水罐、水压和流量 HUD
- 任务提示、操作反馈和结算界面
- Web Audio API 合成提示音与喇叭音效

---

## 技术架构

| 技术 | 用途 |
|---|---|
| HTML5 | 游戏界面和 HUD 结构 |
| CSS3 | 菜单、仪表盘、任务面板和响应式界面 |
| JavaScript ES Modules | 游戏逻辑与模块组织 |
| Three.js | WebGL 3D 渲染、场景、相机、几何体和灯光 |
| WebGL | 浏览器端图形渲染 |
| Canvas 2D | 小地图绘制 |
| Web Audio API | 浏览器音频与提示音 |
| Gamepad API | 游戏手柄输入 |
| Python 标准库 | 本地静态开发服务器 |
| Python + NumPy | I3D Shapes 资产解析相关工具 |

### 浏览器端模块关系

```text
public/index.html
       │
       ▼
public/src/main.js ─────────────── 游戏入口 / 主循环
       │
       ├── core/
       │    ├── input.js           键盘、鼠标、手柄输入
       │    └── audio.js           音频与提示音
       │
       ├── world/
       │    ├── city.js            城市、道路、消防站、消火栓
       │    ├── sky.js             天空与环境光照
       │    └── textures.js        火焰、烟雾、水滴纹理
       │
       ├── systems/
       │    ├── vehicle.js         车辆运动与车轮
       │    ├── truck.js           HLF 20 车辆表现与装备
       │    ├── fire.js            火灾、粒子、蔓延与灭火
       │    ├── water.js           水罐、水泵、流量与补水
       │    └── missions.js        任务状态、目标与结算
       │
       └── ui/
            └── hud.js             仪表盘、小地图、提示与成绩
```

### 资产工具目录

```text
tools/
├── serve.py
└── i3d2gltf/
    ├── i3d_shapes.py
    └── vendor_giants/
        ├── shapes_cipher.py
        ├── shapes_entity.py
        ├── shapes_keyconst.py
        ├── shapes_reader.py
        └── xml_parser.py
```

---

## 项目目录

```text
firefighting-simulator-2026-minimax/
│
├── assets_src/                     # FS25 HLF 20 原始车辆资源
│   ├── handTools/                  # 手持消防装备
│   ├── l10n/                       # 多语言文本
│   ├── shared/                     # 警灯、爆闪灯等共享资源
│   ├── textures/                   # DDS 纹理
│   ├── wheels/                     # 车轮模型
│   ├── lizardHLF20.i3d             # HLF 20 主场景
│   ├── lizardHLF20.i3d.shapes      # GIANTS 形状数据
│   ├── lizardHLF20.xml             # 车辆配置
│   └── modDesc.xml                 # FS25 模组描述
│
├── prompts/
│   └── 01-model-conversion.md      # I3D → GLB 技术规格与验收标准
│
├── public/                         # 浏览器端游戏静态资源
│   ├── index.html                  # 游戏入口与界面结构
│   ├── styles.css                  # 游戏 UI 样式
│   ├── src/
│   │   ├── core/
│   │   ├── systems/
│   │   ├── ui/
│   │   ├── world/
│   │   └── main.js
│   └── vendor/three/               # 本地 Three.js 库及扩展
│
└── tools/
    ├── serve.py                    # 本地开发服务器
    └── i3d2gltf/                   # I3D Shapes 解析相关工具
```

---

## 环境要求

### 最低运行环境

- Windows、macOS 或 Linux
- Python 3.7 或更高版本（推荐使用较新的 Python 3）
- 支持 WebGL 2.0 的现代浏览器
- 推荐 Chrome、Edge 或 Firefox 的近期版本
- 建议使用独立显卡或具备硬件加速的图形环境

浏览器端使用仓库内的 Three.js 模块，不需要通过 npm 安装前端依赖，也不需要执行前端打包构建。

### 资产解析环境

如需运行或继续开发 I3D Shapes 解析相关代码，建议准备：

- Python 3
- NumPy
- 与具体转换脚本相匹配的其他 Python 依赖

当前仓库的 `tools/serve.py` 仅用于运行浏览器端静态文件，不负责执行资产转换。

---

## 启动与运行

### 方法一：使用项目自带服务器（推荐）

**1. 克隆仓库**

```bash
git clone https://github.com/giengenbw/firefighting-simulator-2026-minimax.git
cd firefighting-simulator-2026-minimax
```

**2. 启动本地服务器**

```bash
python tools/serve.py
```

Windows 如果使用 Python Launcher，也可以执行：

```powershell
py tools/serve.py
```

服务器默认监听：

```text
http://127.0.0.1:8123
```

**3. 打开浏览器**

在浏览器地址栏访问：

[http://127.0.0.1:8123](http://127.0.0.1:8123)

如果端口 8123 已被占用，可以指定其他端口：

```bash
python tools/serve.py 9000
```

然后访问：

```text
http://127.0.0.1:9000
```

### 方法二：使用 Python 内置静态服务器

在项目根目录执行：

```bash
python -m http.server 8123 --directory public
```

然后打开：

```text
http://127.0.0.1:8123
```

> **重要：** 请通过本地 HTTP 服务器访问游戏，不建议直接双击打开 `public/index.html`。ES Modules、资源加载和浏览器安全策略可能导致 file:// 模式下无法正常工作。

---

## 游戏操作

### 键盘与鼠标

| 按键 / 输入 | 功能 |
|---|---|
| `W` / `↑` | 油门 / 前进 |
| `S` / `↓` | 制动 / 倒车 |
| `A` / `←` | 向左转向 |
| `D` / `→` | 向右转向 |
| `Shift` | 手刹 |
| `Space` | 鸣笛 |
| `L` | 开关警灯与警笛提示 |
| `P` | 启动 / 关闭水泵 |
| `M` | 展开 / 收起车载水炮 |
| `H` | 展开 / 收起水带模式 |
| `F` | 在消火栓附近连接 / 断开补水 |
| `C` | 切换摄像机视角 |
| `Esc` | 暂停 / 恢复 |
| 鼠标移动 | 瞄准水炮或水带 |
| 鼠标左键（按住） | 持续喷水 |
| `Enter` | 在瞄准状态下触发喷水；菜单中可快速进入任务 |

### 推荐灭火流程

1. 在主菜单选择任务并进入城市。
2. 驾驶 HLF 20 前往火场。
3. 停稳车辆，根据任务情况展开车载水炮或水带。
4. 按 `P` 启动水泵。
5. 使用鼠标调整喷射方向，按住鼠标左键喷水。
6. 留意水罐余量、水压、流量和火势变化。
7. 水量不足时，前往消火栓附近按 `F` 补水。
8. 完成任务目标；需要返站的任务应返回消防站。

---

## 任务类型

当前任务定义位于 `public/src/systems/missions.js`。

| 任务 | 目标 | 任务时间 |
|---|---|---:|
| 建筑火灾 | 扑灭市区建筑火灾，按任务要求补水并返回消防站 | 210 秒 |
| 车辆火灾 | 快速处置道路车辆火灾，控制火势 | 165 秒 |
| 山林火 | 处置多处林地火点，控制火线蔓延 | 240 秒 |
| 多发火情 | 依次处理多个火点，并按要求返回消防站 | 300 秒 |

任务运行由 `MissionRunner` 管理，主要状态包括：

```text
TRAVEL → FIGHT → REFILL → FIGHT → RETURN → COMPLETE
                     └──────────────────────→ FAIL
```

实际状态会根据任务配置、火点数量、剩余水量、是否需要返站以及剩余时间发生变化。

### 评分机制

当前结算逻辑综合考虑：

- 任务基础分
- 剩余时间奖励
- 用水效率奖励
- 车辆损伤扣分
- 任务成功等级（S / A / B / C；失败为 D）

评分参数属于游戏玩法逻辑，并非真实消防作业评价标准。

---

## 消防系统设计

### 火灾系统（FireSystem）

文件：`public/src/systems/fire.js`

主要职责：

- 管理火点实体和燃烧强度
- 按火点类型设置燃料与燃烧参数
- 计算火点蔓延机会
- 使用 GPU Shader 粒子表现火焰和烟雾
- 根据喷水射线与火点范围的相交情况降低火势
- 管理火场动态点光源与地面/建筑烧灼表现

### 供水系统（WaterSystem）

文件：`public/src/systems/water.js`

主要参数与状态：

| 参数 | 当前模拟值 |
|---|---:|
| 水罐容量 | 2,000 L |
| 车载水炮目标流量 | 1,200 L/min |
| 水带目标流量 | 300 L/min |
| 水泵空载目标流量 | 220 L/min |
| 车载水炮目标压力 | 8.5 bar |
| 水带目标压力 | 4.5 bar |
| 消火栓补水速率 | 900 L/s（游戏逻辑参数） |

以上是浏览器游戏中的简化玩法参数。它们不应被当作真实 HLF 20 车辆的技术规格或专业消防设备性能数据。FS25 车辆 XML / 模组描述中的水罐数据与浏览器模拟参数可能不同。

### 车辆系统（Vehicle / Truck）

- `vehicle.js`：车辆运动、轮胎/车轮、转向、碰撞和车辆状态。
- `truck.js`：消防车外观、警灯、车载水炮、水带及喷射方向等表现。

### 城市系统（City）

文件：`public/src/world/city.js`

负责程序化生成道路、建筑、消防站、消火栓、可燃目标及场景碰撞信息，为驾驶和任务系统提供空间数据。

---

## FS25 车辆资产

`assets_src/` 包含 Lizard HLF 20 相关的 Farming Simulator 25 资源文件。

### 车辆资源

- 主车体：`lizardHLF20.i3d`
- 车辆形状数据：`lizardHLF20.i3d.shapes`
- 车辆配置：`lizardHLF20.xml`
- 模组描述：`modDesc.xml`
- 车轮模型：`wheels/`
- 警灯资源：`shared/beaconlights/`
- 前部爆闪灯：`shared/frontblitzer/`
- 手持装备：`handTools/`
- 纹理：`textures/` 与共享资源目录
- 本地化：`l10n/`

### 模组描述中记录的车辆信息

根据 `assets_src/modDesc.xml` 中的说明：

| 项目 | 模组描述数据 |
|---|---|
| 车辆名称 | Lizard HLF 20 |
| 版本 | 1.1.0.1 |
| 功率 | 320 hp |
| 最高速度 | 110 km/h |
| 水罐 | 1,600 L |
| 价格 | 259,000（游戏内货币） |
| 多人支持 | 声明支持 |

模组描述还列出了动画仪表、车门、卷帘门和踏板、倒车摄像头（需要相应 DLC）、拖车钩、蓝色警灯、照明桅杆、卷盘安装点、可单独取出的水枪、绞盘以及 Emergency Pack 兼容性等功能。实际可用性以目标游戏版本、依赖 DLC 和模组运行环境为准。

> **资产说明：** `assets_src/` 是仓库中的源资源目录。仅凭存在 `modDesc.xml` 并不能证明当前仓库已经生成可直接安装的最终 ZIP 模组包。

---

## I3D 到 glTF 的资产转换计划

项目提示文档 `prompts/01-model-conversion.md` 记录了将 FS25 的 GIANTS `.i3d` 与加密 `.i3d.shapes` 转换为浏览器可加载 GLB 的技术目标。

目标输出包括：

- `public/models/lizard_hlf20.glb`：合并后的 HLF 20 车辆模型
- `public/models/lizard_hlf20.meta.json`：车辆节点、车轮、警灯等元数据
- `tools/i3d2gltf/convert.py`：可重复运行的转换入口
- `tools/i3d2gltf/validate_glb.py`：GLB 结构与数据验证工具
- `tools/i3d2gltf/ATTRIBUTION.md`：上游代码与许可证归属

转换目标包括保留节点名称、车轮位置、材质和纹理，合并车轮/警灯/爆闪灯场景，并验证几何体、索引、顶点、纹理和模型尺寸。

**当前状态：** 仓库中已有 `i3d_shapes.py` Shapes 读取实现和转换规格文档，但当前仓库文件树尚未包含上述完整转换入口、GLB 验证脚本或最终 `public/models/lizard_hlf20.glb` 产物。因此不能将资产转换描述为已经完成。后续开发应按提示文档中的验收标准逐项验证。

---

## 开发与调试

### 修改游戏代码

浏览器端源码位于 `public/src/`。主要入口为：

```text
public/src/main.js
```

修改 JavaScript、HTML 或 CSS 后，使用项目自带服务器重新加载页面即可。服务器会发送禁用缓存的响应头，便于本地开发时观察变更。

### 查看浏览器日志

打开浏览器开发者工具：

- Console：查看 JavaScript 异常、资源加载问题和启动日志
- Network：检查模块、模型、纹理等资源是否成功加载
- Performance：分析帧率、主线程占用和渲染耗时

游戏入口会输出当前构建标识，便于定位运行版本。

### 常见问题

**页面空白或无法启动**

- 确认使用 HTTP 地址访问，而不是直接打开 HTML 文件。
- 检查终端中的 Python 服务器是否仍在运行。
- 打开浏览器 Console 查看模块路径或 JavaScript 错误。

**Three.js 场景没有显示**

- 检查浏览器是否启用硬件加速和 WebGL。
- 更新显卡驱动及浏览器。
- 尝试降低画质、阴影或粒子设置。

**端口被占用**

```bash
python tools/serve.py 9000
```

**游戏运行卡顿**

- 降低渲染像素比。
- 关闭或降低阴影质量。
- 降低粒子密度。
- 关闭其他占用 GPU 的程序。

---

## 已知限制与开发状态

本仓库目前更适合定义为**可运行的浏览器端消防模拟原型 + FS25 车辆资源与资产转换开发区**，而不是已经完成全部生产级功能的商业游戏。

当前需要注意：

1. **资产转换链尚未闭环：** 已有 Shapes 读取代码和转换规格，但缺少规格中计划的完整转换入口、GLB 验证脚本及最终 GLB 产物。
2. **车辆模型集成需进一步确认：** 浏览器端车辆表现与 FS25 源资产存在关联目标，但不能据此推断浏览器已加载最终真实 HLF 20 GLB 模型。
3. **消防物理为简化模拟：** 水流、泵压、燃烧和火势蔓延使用游戏逻辑参数，不构成真实消防工程计算。
4. **任务与城市属于原型实现：** 当前任务、城市和火点系统适合玩法验证，尚不能代表完整开放世界内容规模。
5. **无已声明的自动化测试/构建流水线：** 当前 README 不假设项目已有 CI、单元测试或发布流程。
6. **FS25 发布包需单独验证：** 需要在目标 Farming Simulator 25 环境中检查模组描述、资源引用、DLC 依赖和多人兼容性。

---

## 路线图

以下是建议的工程演进方向，不代表已经实现。

### Phase 1 — 核心模拟稳定性
- [x] Three.js 浏览器端基础场景
- [x] HLF 20 驾驶与基础车辆状态
- [x] 火焰、烟雾和喷水粒子系统
- [x] 水罐、水泵、车载炮与水带逻辑
- [x] 任务流程、HUD 和成绩结算
- [ ] 完善不同设备上的输入与性能适配
- [ ] 建立可重复的功能回归测试

### Phase 2 — 真实车辆资产集成
- [x] 收集 HLF 20 I3D、XML、Shapes 和纹理资源
- [x] 建立 FS25 Shapes 数据读取基础
- [ ] 完成确定性 I3D → GLB 转换工具
- [ ] 完成 GLB 结构与几何数据验证
- [ ] 将真实车体、车轮、警灯和爆闪灯接入浏览器场景
- [ ] 校准车辆节点、轮胎位置和动画

### Phase 3 — 更完整的消防玩法
- [ ] 更丰富的消防装备和部署流程
- [ ] 更细化的水源、泵浦与供水管理
- [ ] 更多类型的事故现场与动态任务
- [ ] 更完整的交通、行人和环境交互
- [ ] 更深入的车辆损伤与任务评价

### Phase 4 — 发布与质量保障
- [ ] 建立桌面与移动端性能基准
- [ ] 建立自动化测试与发布检查
- [ ] 完善无障碍与本地化
- [ ] 完成 FS25 模组环境验证和独立发布文档

---

## 贡献指南

欢迎提交 Issue、Bug 报告、玩法建议和代码改进。

建议的贡献流程：

1. Fork 本仓库。
2. 创建独立功能分支。
3. 保持修改范围清晰，避免将无关资源与代码混在同一提交。
4. 本地运行游戏，验证受影响功能。
5. 在 Pull Request 中说明修改内容、验证方式和已知限制。

### 建议的提交信息

```text
feat: add new firefighting mission
fix: correct water pump state handling
perf: optimize fire particle rendering
docs: improve Chinese project documentation
assets: update HLF 20 vehicle resources
```

### 代码约定

- 浏览器端使用原生 JavaScript ES Modules。
- 新增系统应尽量保持职责单一，并放置在对应模块目录。
- 对影响游戏平衡的数值注明单位和用途。
- 不要把游戏玩法参数描述为真实车辆或消防设备规格。
- 修改资产转换代码时，记录上游来源、许可证和验证结果。

---

## 许可与第三方资产

当前仓库包含 GIANTS I3D/XML/Shapes/DDS 等游戏资源，以及第三方工具代码。**仓库公开可见不等于其中所有模型、纹理、音效和第三方代码均可自由再分发。**

在复制、修改或再发布任何资源前，请核实：

- 原始 FS25 车辆模组及模型资源的授权范围
- GIANTS 相关格式与游戏资源的使用条款
- `tools/i3d2gltf/vendor_giants/` 中上游代码的原始许可证
- 第三方纹理、模型、音效和字体的授权与署名要求

如需为整个项目添加统一许可证，应先确认所有纳入资源均有兼容授权；不要仅凭仓库代码结构推定全部资产采用同一许可证。

---

## 项目信息

- **项目名称：** Firefighting Simulator 2026 — Fire Commander
- **核心车辆：** HLF 20（Hilfeleistungslöschgruppenfahrzeug 20）
- **主要平台：** Web Browser
- **3D 引擎：** Three.js
- **资产方向：** Farming Simulator 25 / GIANTS I3D
- **主要语言：** JavaScript、HTML、CSS、Python
- **界面语言：** 中文（简体）

<p align="center">
  <strong>Built around the spirit of emergency response.</strong><br/>
  <sub>Fire Commander · HLF 20 · Development Project</sub>
</p>
