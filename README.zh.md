# dsh-plugin-notify-sounds

[![awesome · DSH plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/billcx330/dsh-plugin-notify-sounds)
[![DeepSeek Harness plugin](https://img.shields.io/badge/dsh-plugin-8b5cf6.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-notify-sounds.svg)](https://www.npmjs.com/package/dsh-plugin-notify-sounds)
[![npm downloads](https://img.shields.io/npm/dm/dsh-plugin-notify-sounds.svg)](https://www.npmjs.com/package/dsh-plugin-notify-sounds)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![test](https://github.com/BillCx330/dsh-plugin-notify-sounds/actions/workflows/test.yml/badge.svg)](https://github.com/BillCx330/dsh-plugin-notify-sounds/actions/workflows/test.yml)

[English](README.md) | 中文

**智能体在等你、或干完活时，轻轻响一声。**

人不在窗口前也不怕：最小化、被遮挡、或只是切到别的窗口，都会弹系统通知（**点击即回到窗口**）；页面隐藏时，窗口标题还会亮出「待处理 / 已完成」（Windows 显示在任务栏，macOS 显示在「窗口」菜单 / Mission Control / Dock 窗口列表）。你回来看过一眼之后，它就闭嘴——不会像闹钟一样反复催你。

**快速开始**

1. **安装**：DSH → 左侧栏「插件」→ **添加插件** → 粘贴 `dsh-plugin-notify-sounds@1.9.9` → **安装** → 重启 DSH。（请带上版本号：pnpm 的 `minimumReleaseAge` 会把发布不满 24 小时的版本解析回上一版。）
2. **调整**：打开 **设置 → 提示音**（或 **插件 → 本插件 → 设置**），选择音效并点 **试听**。
3. **保持在线感**：按需打开 **系统通知**、**窗口标题提醒** 或重复提醒。

**目录**：[功能](#-它能做什么) · [设置](#-设置) · [安装](#-安装) · [升级](#-升级) · [兼容与平台](#-兼容与平台行为) · [常见问题](#-常见问题) · [开发](#-开发与测试) · [更新记录](#-更新记录)

## ✨ 它能做什么

| 提醒什么 | 效果 |
|---|---|
| **需要你决策** | 智能体发起审批、计划确认、提问时提示音；审批与提问可分别设音效 |
| **任务完成** | 会话由运行转为空闲时提示音 |
| **人不在窗口前也能感知** | 最小化、被遮挡或只是没在用它时弹系统通知（正文就是审批理由或提问原文，点击回到窗口）；页面隐藏时，窗口标题也会显示「待处理 / 已完成」（Windows 在任务栏；macOS 在「窗口」菜单、Mission Control 与 Dock 的窗口列表） |
| **没看到会再提醒** | 未处理决策按 1 / 5 / 15 / 30 分钟重复提醒，**看过一次就永久停止**，即使再切走也不会重来 |
| **只提醒你关心的** | 子智能体（后台任务）默认完全静默，只提醒主对话，可按需打开 |
| **目标模式只在最终轮提醒** | 目标模式会自动跑多轮；开启后中间轮保持安静，只在目标完成、暂停或被阻塞时响一次。长时间进行中的目标会以阶梯退避持续等待（最多 24 小时兜底），不会在 30 分钟时被丢弃 |
| **该安静时安静** | 静音时段（如 22:00–08:00，可跨午夜）、仅在你离开时提示（页面隐藏或窗口失焦）、总开关一键全静音 |
| **声音随你** | 九种内置音效（彼此响度已对齐）；**最多 3 个自定义音频**，可改名、指派给任意提醒（mp3 / wav / ogg / m4a / flac，每个 ≤15 秒、3 MB）；音量调节；每项独立开关 |
| **检测更新** | 同时查询 npm 官方源与国内镜像的新版本；升级在左侧栏「插件」完成（DSH 0.2.2+）或用命令行安装。检查失败时会列出各自原因，并提示当前版本与 profile lockfile 记录不一致 |

## 🎨 与 DSH 界面风格统一

设置页遵循 DSH 自身的设计体系：行几何与间隔沿用官方设计令牌，并按类别分为五张带边框的圆角卡片——**提示音与音量**、**自定义音频**、**提醒方式**、**重复与静音**、**更新**——与 DSH 官方设置页保持一致。音效选择器复刻官方 `Menu` 下拉的样式与键盘交互，图标沿用同一套图形语言；控件直接实现在插件内，不依赖 DSH 尚未稳定的客户端组件包，DSH 升级不会让设置页空白。

![提示音设置页：提示音、音量与自定义音频](https://raw.githubusercontent.com/BillCx330/dsh-plugin-notify-sounds/main/docs/images/settings-sounds-audio.png)

*提示音选择、音量与自定义音频。*

![提示音设置页：提醒方式](https://raw.githubusercontent.com/BillCx330/dsh-plugin-notify-sounds/main/docs/images/settings-alerts.png)

*提醒方式：子智能体、目标模式、系统通知、窗口标题提醒与仅在你离开时提示。*

![提示音设置页：重复与静音、更新](https://raw.githubusercontent.com/BillCx330/dsh-plugin-notify-sounds/main/docs/images/settings-repeat-updates.png)

*重复提醒、静音时段与更新（图中为中文界面，所有文案均支持本地化）。*

完整功能说明见插件页的概述文档：[DETAIL.zh.md](docs/DETAIL.zh.md)。

## 💡 为什么需要它

DSH 的状态提示只有视觉——状态点、侧栏标记。你一切到别的窗口，就既看不到也听不到，智能体却可能正卡在那里等你一句话。

这个插件把「在等你」和「干完了」变成声音。配合系统通知与标题标记，人走开也知道发生了什么；而你回来处理过之后它就安静——重复提醒也只针对你**从没看过**的决策。

## 🔔 声音

双音铃 · 风铃 · 单音叮 · 水滴 · 脉冲 · 上行琶音 · 金币 · 达成 · 敲门 —— 九种内置音效全部由 Web Audio 现场合成，不含任何音频文件、不发一次网络请求。

也可以换上你自己的音频（mp3 / wav / ogg / m4a / flac，每个 ≤15 秒、3 MB，自动校验并做响度归一化），或者干脆选「无声」只留通知。三种触发（审批 / 提问 / 完成）各选各的音效，设置里随时试听。

## ⚙️ 设置

设置 → **提示音**（位于「通用设置」与「模型」之间）。DSH 0.4 起，同一份设置也会直接显示在左侧栏「插件」→ 本插件的「设置」标签页里（组件行的「配置」页也能进入），共用同一份配置。功能按五张卡片分组：

**提示音与音量** · **自定义音频** · **提醒方式** · **重复与静音** · **更新**

总开关与音量 · 三种触发各自的音效（含试听）· 子智能体提醒 · 目标模式只在最终轮提醒 · 系统通知 · 窗口标题提醒 · 重复提醒间隔 · 静音时段 · 仅在你离开时提示 · 最多 3 个可改名的自定义音频 · 自动检查更新（升级在「插件」页完成）

首次安装默认只播放提示音：总开关开启、音量 30，审批=双音铃、提问=风铃、完成=单音叮。系统通知、窗口标题提醒、重复提醒、静音时段、仅在你离开时提示、目标模式只在最终轮提醒、子智能体提醒默认关闭；自动检查更新默认开启。

改动即时生效，无需重启。

## 📦 安装

### 🖱️ 最简单：在 DSH 里点两下（推荐）

1. 打开 DSH → **左侧栏「插件」**，点**添加插件**；
2. 在输入框粘贴包名**和版本号**（本插件已发布在 [npm](https://www.npmjs.com/package/dsh-plugin-notify-sounds)）：

   ```
   dsh-plugin-notify-sounds@1.9.9
   ```

   版本号不要省：pnpm 的 `minimumReleaseAge` 策略会把刚发布不到 24 小时的版本挡在外面，只写包名会解析回上一个版本。想看最新版本号可到 [npm](https://www.npmjs.com/package/dsh-plugin-notify-sounds?activeTab=versions) 或 [Releases](https://github.com/BillCx330/dsh-plugin-notify-sounds/releases) 查。
   （填 GitHub 仓库地址 `https://github.com/BillCx330/dsh-plugin-notify-sounds` 或本地目录路径也可以，但那样不带版本锁定）
3. 点**安装**，装完**重启 DSH** 一次。

输入框上方的「安装源」是下载源，默认中国大陆镜像源，国内一般不用改。DSH 会提示「插件以你的权限运行」——本插件只读会话状态、在本地发声。对外的网络请求只发生在升级检查时：同时向 npm 官方源与国内镜像查询版本（自动检查每天最多一次，可在设置里关掉；手动点「检查更新」会按需查询）。点击系统通知时请求的是**本机 DSH** 唤窗，不向外部发送任何数据。

### 🛠️ 其他安装方式

**命令行** —— 对你实际使用的 profile 一条命令：

```sh
dsh plugin --profile <你的 profile> add github:BillCx330/dsh-plugin-notify-sounds
```

（Git 安装跟仓库默认分支走，不带版本锁定；要可复现的安装请用上面的 `包名@版本号`。）

**Release 压缩包** —— 从 [Releases](https://github.com/BillCx330/dsh-plugin-notify-sounds/releases) 下载 `.tgz`，用它**在磁盘上的路径**安装：

```sh
dsh plugin --profile <你的 profile> add ./dsh-plugin-notify-sounds-1.9.9.tgz
```

（`dsh plugin add` 把参数原样交给包管理器，所以要给本地文件路径，不能填下载地址。）

**本地目录** —— 开发或试用未发布的改动：

```sh
dsh plugin --profile <你的 profile> add ./dsh-plugin-notify-sounds
```

**手工编辑** —— 在 profile 的 `package.json` 的 `dependencies` 加 `"dsh-plugin-notify-sounds": "github:BillCx330/dsh-plugin-notify-sounds"`，在 `dsh.profile.bundles` 追加 `"dsh-plugin-notify-sounds"`，然后在 profile 目录跑一次包安装（如 `pnpm install`）把依赖装进 `node_modules`。

命令行方式会自动写入 `dsh.profile.bundles` 并装好依赖，无需手工编辑。包内直接带预构建产物、不声明任何生命周期脚本，安装过程不执行构建脚本。安装或升级后请**重启 DSH**（Host 半改动需要重启才生效；部分仅客户端改动可热更）。

## ⬆️ 升级

**升级由包管理器安装**，这样 profile 的 lockfile 会跟着一起更新——DSH 插件无法自己持久地更新自己（管理器拒绝已声明的包，而它的「先移除再安装」会先卸载掉正要完成安装的代码）。所以插件只负责**检查**，并告诉你从哪里装：

- **0.2.2 及以上**（通过 npm/registry 安装的包）：**左侧栏「插件」** → 本插件那一行会显示版本状态，直接点更新（不用再卸载重装）。
- **0.2.1 及更早**：**左侧栏「插件」** → 在「已安装插件」里卸载本插件 → **添加插件** → 粘贴 `dsh-plugin-notify-sounds@<版本>` → 安装 → 重启 DSH。（务必带版本号：pnpm 的 `minimumReleaseAge` 会让刚发布不到 24 小时的版本不参与自动解析，只写包名会装回上一个版本。）
- **`web` profile**：`dsh plugin --profile <你的 profile> add dsh-plugin-notify-sounds@<版本>`。

卸载不会丢东西：偏好和自定义音频都存在 profile 里（`cordis.patch.yml` 与 `notify-sounds/sounds/`），重装后自动恢复——包括升级到 1.9.0 时由旧版内嵌音频自动迁移过来的那份。若想释放磁盘空间，可自行删除 profile 下的 `notify-sounds/sounds/` 目录。

更新行还会提示当前版本与 profile 的 lockfile 记录不一致——那是 1.8.0 之前的自更新留下的状态，按上面方式重装一次即可永久修好。

## 🧩 兼容与平台行为

### 兼容性

支持 DSH **0.2.1 至 0.4.x**（`engines.dsh: >=0.2.1-0 <0.5.0-0`，0.4.0-rc.2 这类预发布版也能安装）。

| DSH 版本 | 支持情况 |
|---|---|
| 0.2.1 | 提示音、设置页与提醒可用；路由走旧版鉴权；导航图标回落为默认齿轮 |
| 0.2.2 | 增加官方 `settings.section.icon` 插槽，支持在插件页就地更新（registry 安装） |
| 0.2.3–0.3.x | 路由通过 `Peer` 鉴权（`principal.kind === "owner"`）；会话状态拆为独立服务（旧 dot key） |
| 0.4.x | 完整支持：插件页图标/标题/简介/概述、插件页「设置」标签页、`uiSession:sessionStatus`、owner-only 路由鉴权 |

- **插件页展示信息（DSH 0.4+）**：`icon.svg`、`locale/en.json` 和 `locale/zh.json` 提供本地化标题、简介与图标；`docs/DETAIL.md` / `docs/DETAIL.zh.md` 提供插件详情页「概述」标签中的使用说明。0.4 之前的宿主会忽略这些内容。
- **从很老版本升级**：**1.6.9 及更早**无法安装新增文件的版本（固定七文件白名单会安全拒绝）。1.9.9 为插件页新增了 `locale/`、`docs/DETAIL*.md` 和 `icon.svg`，这些很旧的安装需要通过包管理器重装一次；重装前旧版本仍可正常使用。

### 平台行为

- **macOS 的标题标记显示在哪儿**：桌面端按系统风格隐藏了标题栏文字（`titleBarStyle: "hiddenInset"`），所以标记不会画在标题栏上。但它改的仍是窗口的真实标题：会出现在「窗口」菜单、Mission Control / App Exposé 的窗口标签，以及 Dock 图标右键的窗口列表里（形如「待处理 会话名 — DeepSeek Harness」）。开关照常可用，设置行里也写明了要去哪儿看；「已完成」仍是未读语义，回到页面就清除。
- **点击通知回到窗口**：Windows 完整实现并实测；macOS / Linux 走系统深链，未验证。
- **窗口关到后台时点通知会慢一点**：这种情况走系统深链、由 Electron 自己把窗口 `show` 回来（否则画面会停在最后一帧），窗口出现比平时慢约 0.5–1.5 秒；停在欢迎页时深链可能不生效。
- **第三方封装的桌面客户端**（如 DSH NEXT）：唤窗依赖官方壳的 Win32 能力与 `dsh://` 协议注册，封装版没有这两样，点击通知不会回到窗口——那是宿主侧缺的，插件无法补。
- **唤窗按窗口标题定位主窗口**：刻意不读取其他进程信息（那会触发杀软主动防御）。若将来 DSH 改变标题格式，唤窗会静默失效——提示音与通知本身不受影响。
- **通知权限**：桌面端放行；受限环境（某些浏览器策略）下被拒时，行内会引导手动允许，其余功能不受影响。
- **macOS 的系统通知**：桌面外壳对权限请求一律放行，所以设置里恒显示「已授权」；**实际是否弹横幅由 macOS 决定**（系统设置 → 通知 → DeepSeek Harness），未签名的开发版可能静默失败——「显示已授权却没通知」多半不是插件的问题。

### 数据、配置与其他边界

- **自定义音频存在哪**：音频按内容哈希存成 `profiles/<profile>/notify-sounds/sounds/<sha256>.<ext>`，配置里只留文件名。**备份或换机要拷整个 profile 目录**——只拷 `cordis.patch.yml` 不会带上音频。卸载插件不会删除已保存的偏好和自定义音频（最多 3 个文件）；想释放空间可自行删除 profile 下的 `notify-sounds/sounds/` 目录。
- **手改配置**：偏好写在 profile 的 `cordis.patch.yml`，值必须符合 schema（音量 0–100、音效为预设之一、时间 `HH:MM`）；写错会让插件不加载，改回即可。设置界面只会写入合法值。
- **多窗口**：提示音、系统通知和重复提醒由同一个 GUI 的所有页面选出一个「发声页」来发（1.7.0 起），所以同一个事件只响一次；窗口标题标记仍是每个窗口各自一份，因为它们各自有标题。发声页关闭后由其他页面立即接管；若是崩溃，约 15–20 秒内接管。
- **从 v1.0.0 升级**：自 v1.1.0 起审批与提问是两条独立轨道，所以提问默认是「风铃」而不是「双音铃」；想恢复可在设置中修改。

## ❓ 常见问题

**没有声音？**
检查总开关与音量、静音时段，以及 **仅在你离开时提示**（开启时当前窗口有焦点不会响）。自定义音频文件读不到（被删除或被杀毒软件隔离）时，会回退到该项默认音效，必要时重新添加音频。也请检查系统输出设备。

**点击系统通知没回到窗口？**
点击回窗在 Windows 已验证；macOS / Linux 走系统深链且未验证；DSH NEXT 等第三方封装不注册 `dsh://` 也没有聚焦 API。窗口关到托盘时会经过深链，可能慢 0.5–1.5 秒；欢迎页上深链可能不生效。详见 [平台行为](#平台行为)。

**插件页为什么没有「更新」按钮？**
就地更新适用于通过 npm/registry 安装的包。本地目录或 Git 安装没有 registry 版本可更新，请用 `dsh plugin --profile <profile> add <包名>@<版本>` 重新安装所需版本。

**卸载后设置和音频还在吗？**
在：偏好和音频库保存在 profile 里（`cordis.patch.yml` 与 `notify-sounds/sounds/`），重装会自动恢复。想释放空间可自行删除 `notify-sounds/sounds/`。

**旧版本（≤1.6.9）为什么不能自动更新？**
那些版本只认最初七个文件；1.9.9 新增了 `locale/`、`docs/DETAIL*.md` 与 `icon.svg`，需要通过包管理器重装一次。

## 🧩 设计与实现

给想改代码的人看的要点（实现细节以源码注释为准）：

- **只读会话状态，不拦截事件**：本插件只读取 `uiSession.sessionStatus`（DSH 聚合的待处理/运行状态，与侧栏状态点同源；0.4+ 的服务键是 `uiSession:sessionStatus`，旧宿主为旧 dot key），不拦截、不阻塞、也不修改审批或提问请求。
- **重复提醒的节拍**：15 秒粒度检查未处理决策；**看过即除名**（决策出现时你正在窗口、或之后回到窗口，都算看过），切走不重新武装；新问题替换旧问题会重置计时。免打扰期间的提醒直接作废，不会顺延到时段结束补发。
- **通知点击回到窗口**：渲染进程唤不起 OS 窗口，点击时 POST 到宿主半边的 `/notify-sounds/focus`（带 connection 围栏），由宿主唤起。Windows 用 DSH 自带的 `koffi` 直接调 `user32.dll`（不引新依赖、只操作窗口、不启动 PowerShell——那会触发杀软主动防御并归因到 DSH）；桌面端/浏览器端按 `Origin` 头自动区分，浏览器端不误唤桌面窗口。
- **通知折叠**：不把 `tag` 交给平台（平台替换旧通知时会吞掉指向它的点击），由插件自己关旧发新，并持有每一代通知对象的引用，避免点击回调被回收成死按钮。
- **标题标记**：只做前缀加/删，与 DSH 自身的标题管理互不干扰；前缀按实际写入的文字记录，语言切换不叠加、不残留。「已完成」是未读消息——离开期间发生的完成才标记，回到页面即清除——不是常驻的「空闲」状态，看过的完成不会在每次切走时重新出现。
- **免打扰即遗忘**：静音时段内发生的决策与完成不记账——不响、不通知、不打标题标记，时段结束也不补发；本该在时段内发出的重复提醒直接作废。
- **冷却与健壮性**：同一会话的同类触发 2 秒内不重复响（另一个会话的决策照常响）；音量经 `Number.isFinite` 防护（手改 YAML 的非法值回落默认）；写入被拒时控件回弹到已接受值并显示错误行；开关写入中禁用，防双击竞写。
- **音量滑杆**：非受控输入，拖动只写 CSS 自定义属性，松手才提交一次，不卡顿、不回弹。
- **主题与排版**：全部使用 `--dsw-alias-*` 令牌，行与卡片几何对齐官方设置页（五个带边框分组）；音效选择在插件内实现同款紧凑下拉，不会撑出横向滚动，也不导入未稳定的客户端组件包。

## 🧪 开发与测试

在 Node.js 24 或 26 下克隆仓库后，先运行一次 `npm install` 安装依赖。测试本身不需要 DSH 环境，也不访问网络——Host 测试使用真实 schema 库，Client 测试在桩化的 Module Loader 与 DOM 中运行。CI 在 Node.js 24 与 26 上运行：

```sh
npm install
npm test
```

## 📜 更新记录

最新版本 **v1.9.9**（2026-12-29）：

- **DSH 0.4 适配**：设置页双入口（设置与插件页）、插件页图标 / 本地化文案 / 概述文档，兼容 DSH 0.2.1–0.4.x。
- **设置页界面**：按官方设置页改为五张带边框圆角卡片分组，控件、菜单与无障碍体验同步打磨。
- **目标模式**：正常进行中的目标采用 2 秒 / 10 秒 / 30 秒阶梯退避轮询（24 小时兜底），30 分钟静默放弃只适用于连续读取失败，切回页面立即复查。
- **加固与修复**：owner-only 路由鉴权、异步音频存储、更稳妥的迁移与更新检查，以及本轮复核修复。

完整历史见 [CHANGELOG.md](https://github.com/BillCx330/dsh-plugin-notify-sounds/blob/main/CHANGELOG.md)。

## 📄 许可

MIT © BillCx330。图标沿用 DSH 图标素材的 MIT 授权，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
