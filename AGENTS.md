# AGENTS.md — 协作开发规约 (Fire Commander)

本仓库由多个 AI 模型 / 人类开发者并行编辑。本文件是**唯一协作契约**：
任何参与者动手前先读它，改完按第 5 节自证。

---

## 1. 项目是什么

* 浏览器端 3D 消防车模拟游戏，Three.js r180，**无构建步骤**、**可离线运行**。
* 主角车辆：FS25 模组 lizardHLF20（LIZARD HLF 20 救援消防车）转换而来的 GLB。
* 界面语言：**简体中文**。代码注释、文档、提交信息用中文或英文，见第 7 节。
* 静态站点根目录是 public/；python tools/serve.py 启动本地服务器（默认 8123）。

---

## 2. 环境与命令（Windows / PowerShell 5.1）

| 目的 | 命令 |
|---|---|
| 启动开发服务器 | python tools/serve.py 8123 |
| 重建车辆模型 | python -m tools.i3d2gltf.convert |
| 语法自检 | python -m compileall tools |

**没有 node / npm / Blender / gh CLI。** 不要写需要 npm install 或前端打包的方案；
不要引入 CDN 依赖（游戏必须能离线跑）。网络只能用
python -c "import urllib.request; urllib.request.urlopen(url, timeout=60).read()" 这类方式。

---

## 3. 铁律（违反即回滚）

1. **不引入构建步骤。** 浏览器端只允许原生 ES Modules + importmap。
   新增第三方库必须下载源码放进 public/vendor/，并写明来源与许可证。
2. **不破坏离线能力。** 运行时不得请求任何外部 URL。
3. **不重新引入受版权保护的原始资源。** assets_src/ 是 FS25 模组原始资产，
   **不进 git**（.gitignore 已排除）。仓库只分发转换产物 public/models/*.glb。
4. **不复制 GPL 代码。** tools/i3d2gltf/vendor_giants/ 只允许放 MIT 的
   ConGan98/I3d-Blender-Addon 解码器；任何 _ref_*.py（GPL-3.0 参考实现）
   **不得留在仓库里**。
5. **不破坏 window.GAME 调试接口。** public/src/main.js 末尾必须导出
   window.GAME = { G, vehicle, truck, city, fire, water, missions, camera, scene,
   renderer, hud, audio, input, sky, registry, BUILD, ... }。自动化测试全靠它。
6. **不改 public/vendor/three/。** 需要新能力时先确认 r180 已有。

---

## 4. 多模型并行编辑协议

并行冲突几乎都来自「谁都在改同一批文件」。下面这套流程把冲突消除在结构上。

### 4.1 一个任务 = 一个分支 = 一个文件所有权集合

* 每个任务开一个分支 task/<slug>（例：task/vehicle-pack、task/fire-spread）。
* **分支基线永远是 main 的最新提交**，开工前先 git fetch 并 rebase origin/main。
* 任务开始时在 TASKS.md 登记一行：

~~~
| 任务 | 分支 | 负责人 | 拥有文件 | 状态 |
|---|---|---|---|---|
| 车辆包接口 | task/vehicle-pack | mcode-A | public/src/systems/registry.js, public/vehicles/** | 进行中 |
~~~

### 4.2 文件所有权（exclusive ownership）

* 登记在 TASKS.md 的**拥有文件**归该任务独占，其他任务不得修改。
* 想改别人拥有的文件：**先在 TASKS.md 提出请求**，由主控分配，不要直接动手。
* 未登记的新文件谁建谁拥有，但必须补登记。

### 4.3 高频冲突文件

| 文件 | 归属规则 |
|---|---|
| public/src/main.js | 只能由主控 / 集成任务改。其他任务通过 window.GAME 或新模块暴露能力。 |
| public/index.html、public/styles.css | 需要改 UI 时先登记后独占；或新增独立片段 + 独立 CSS 文件避免冲突。 |
| public/models/*.meta.json | 由转换器生成，不要手改；改 convert.py 后重新生成。 |
| public/vehicles/** | 车辆包任务独占；其他任务通过 manifest 提需求。 |

### 4.4 先定接口，再并行实现

跨任务契约必须**先落成代码里的接口文件**再分头实现：

* 新增系统 → 新建 public/src/systems/<name>.js，导出一个类，构造函数只依赖
  scene / city 等已有系统，**不要 import main.js**（会成环）。
* 新增可配置项 → 走 G.settings 或车辆包 manifest，不要新增散落的全局常量。
* 需要暴露给别的任务 → 挂到 window.GAME，并在 TASKS.md 写明字段名。

### 4.5 提交纪律

* 一个提交只做一件事，首行用 feat / fix / docs / refactor / test / chore 前缀。
* 提交前必须自检（第 5 节）。**未通过自检的提交不允许 push**。
* 合并到 main 由主控执行，优先 rebase；解决冲突的一方负责跑完整回归。
* 禁止 git push --force 到 main（task/* 分支可以）。

### 4.6 回归顺序（合并前必跑）

~~~
python tools/serve.py 8123          # 终端 A
~~~

浏览器里依次确认：

1. 打开 http://127.0.0.1:8123/ ，菜单出现、控制台无 error；
2. 进入任务 → truck.usedFallback === false（四轮绑定正确、轮胎不悬空）；
3. W 加速 / S 制动 / 倒车 / A D 转向 正常；
4. P 开泵 → M 或 H 出水 → 火焰强度下降、水罐读数下降；
5. F 靠近消火栓补水；
6. 任务结算界面出现，评级正常；
7. 换车（若本任务涉及车辆包）后重复 2-6。

---

## 5. 自检清单（每个任务都要过）

- [ ] window.GAME 里相关字段可用，BUILD 号已递增。
- [ ] 浏览器控制台**零 error**（warning 可接受）。
- [ ] 帧率 >= 45 fps；renderer.info.render.triangles 无异常暴涨。
- [ ] 车辆不穿地、不飞出世界（位置 y 无绝对值 > 100 的跳变）。
- [ ] 车辆模型仍是真实 GLB（truck.usedFallback === false）。
- [ ] 轮胎与轮毂同心、落地、不悬空（前后轮 y 差 < 0.05 m）。
- [ ] 离线可用：断网后刷新仍能进入任务。
- [ ] 新增文件在 TASKS.md 登记；.gitignore 没漏。

---

## 6. 车辆包接口（为「以后换别的消防车」预留）

新增车辆 = 新增一个**车辆包**，不动游戏逻辑。完整说明见
docs/VEHICLE_PACK.md，要点：

* public/vehicles/index.json —— 车辆注册表（id / 名称 / manifest 路径）。
* public/vehicles/<id>.json —— manifest：模型路径、物理参数（质量 / 碰撞盒 / 质心）、
  车轮定义、装备参数（水罐 / 水炮流量 / 压力 / 补水速率）、灯光节点、
  可选的 fs25 导出段。
* public/src/systems/registry.js —— VehicleRegistry：加载注册表、读 manifest、
  用 manifest 重配 Vehicle / WaterSystem / Truck。
* tools/i3d2gltf/convert.py —— 转换任意 FS25 车辆模组时同时输出 manifest。
* tools/fs25pack/ —— 反向导出成 FS25 模组包的打包器骨架。

新增一款消防车的工作流：

1. 拿到该模组的 *.i3d + *.i3d.shapes + 车辆 XML + 车轮 / 警灯 i3d；
2. 改 tools/i3d2gltf/convert.py 顶部的资源路径与节点名常量，
   运行 python -m tools.i3d2gltf.convert --vehicle <id>；
3. 产出的 public/models/<id>.glb、<id>.meta.json 与 public/vehicles/<id>.json 一起提交；
4. 在 public/vehicles/index.json 注册，菜单即可选车。

---

## 7. 代码风格与语言

* 原生 ES Modules；每个文件顶部一句职责注释。
* 不用 TypeScript / JSX / 打包器。
* 数值常量带单位注释（水：L、L/min、bar；长度：m；质量：kg）。
* update(dt) 等每帧路径避免分配临时对象/向量，复用模块级变量。
* 提交前删除临时探针脚本（probe_*.py、_probe*.py）。
* 面向用户的文案、README、HUD 用中文；代码标识符英文。

---

## 8. 许可与署名

* 本项目自有代码：MIT（见 LICENSE）。
* public/vendor/three/：three.js，MIT。
* tools/i3d2gltf/vendor_giants/：来自 ConGan98/I3d-Blender-Addon，MIT（见 ATTRIBUTION.md）。
* assets_src/：GIANTS / Farming Simulator 版权素材，**不随本仓库分发**。
* public/models/*.glb：由用户提供的模组转换而来，权利归原作者；再分发前请自行确认授权。
