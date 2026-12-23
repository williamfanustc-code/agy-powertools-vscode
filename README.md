<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools — VS Code 扩展适配版</h1>
  <p><strong>让 <a href="https://github.com/WhiteBr1ck/agy-powertools">Agy Powertools</a> 零侵入运行在 VS Code / Qoder / Cursor / Windsurf / VSCodium 的 <code>google.google-antigravity</code> 扩展中</strong></p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/badge/Upstream-v2.20.16-2563eb" height="20" alt="Upstream v2.20.16" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/IDE-VS%20Code%20%7C%20Qoder%20%7C%20Cursor%20%7C%20Windsurf-0f172a" height="20" alt="Supported IDEs" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D20.18-339933" height="20" alt="Node.js >= 20.18" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p>
    <a href="#功能适配状态">功能适配状态</a> |
    <a href="#快速安装">快速安装</a> |
    <a href="#配置宿主-ide-调试端口必须">调试端口配置</a> |
    <a href="#常见问题排查">常见问题</a> |
    <a href="#跟进上游更新">同步上游</a>
  </p>
</div>

---

## 项目简介

本仓库基于上游项目 **[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)**（当前已同步至 **`v2.20.16`**）维护，专门解决原版插件在 **VS Code 系 IDE 扩展宿主**（QoderCN / Qoder / VS Code / Cursor / Windsurf / VSCodium 的官方 `google.google-antigravity` 扩展）中无法自动启动、无法发现调试端口及 OOPIF iframe 注入受限的问题。

> **说明**：如果你使用的是 **Antigravity 独立桌面客户端**，建议直接安装原版 [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)。

### 相比原版新增的扩展适配能力

- **零侵入官方扩展**：以标准 `agy` 插件安装至 `~/.gemini/config/plugins/agy-powertools`，不修改 `google.google-antigravity` 扩展目录内任何文件，官方扩展自动升级后依然有效。
- **零 Token 开销自动拉起**：在 VS Code 扩展模式下 `agy --hub` 默认不启动 `sidecars/`，本仓库新增轻量 MCP Stdio 保活宿主（`scripts/vscode-mcp-host.mjs`，`tools/list` 返回 `[]`，**消耗 0 上下文 Token**），随 IDE 自动启停；并在保存插件设置或异常崩溃重启后自动保留配置并自愈。
- **多 IDE CDP 自动发现与存活端口回退**：自动扫描 `QoderCN`、`Qoder`、`Code`、`Code - Insiders`、`Cursor`、`Windsurf`、`VSCodium` 与原生 `Antigravity` 的 `DevToolsActivePort`；在 Linux 下当重复打开 IDE 图标导致短命单实例覆写 `DevToolsActivePort` 时，自动回退探测存活主进程的真实 CDP 端口。
- **OOPIF iframe 精准注入**：支持在 `extensionView=true` / `extensionVariant=vs-code` 的主会话 iframe 中挂载，自动排除 `/artifact`、`/terminal`、`/diff` 等无关面板。
- **兼容 Node.js 20.18+**：在系统默认 `node` 较旧时自动锁定高版本 Node 路径，并在 Node 20.x 下自动为 sidecar 追加 `--experimental-websocket`。

---

## 功能适配状态

下表明确列出上游 `Agy Powertools` 各模块在 **VS Code 扩展模式** 下的实际适配情况：

### ✅ 已完整适配

| 分类 | 功能列表 |
| :--- | :--- |
| **界面与外观** | 13 种界面语言切换与 `custom-i18n.json`、紧凑排版、用户气泡着色、自定义字体与自定义 CSS 主题、长文本粘贴自动折叠 |
| **输入框与遥测** | 上下文占用分类环、近期 Token 生成速度与缓存命中率、输入框 5 小时 / 周额度指示与额度光环、工作状态光束、Git 分支栏 |
| **会话与效率** | 思维链实时翻译、意图预测、提示词增强（快捷键）、右侧任务概览与进度条、工具调用详情、原位编辑重发、会话分支（Fork）、Markdown 导出、全文检索、侧边栏文件夹拖拽与折叠 |
| **用量与同步** | Powertools 用量仪表盘（含 CLI / ACP 统计与费用估算）、本地目录 / SSH / WebDAV 多设备同步、安全监控、外部子智能体（Codex / Claude） |
| **后台与自愈** | 随 `agy --hub` 自动启停、保存设置保留 MCP 保活配置、重启自动清理失效 PID 记录、Linux 存活 IDE 端口自动回退 |

### 🔄 部分适配（需手动操作或有使用差异）

| 功能 | 适配说明与替代方式 |
| :--- | :--- |
| **多账号切换** | 支持在面板中切换并保存账号凭据，但**不会自动重启宿主 IDE**；切换后请按提示执行 **`Developer: Reload Window`（重载窗口）** 使 `agy --hub` 加载新凭据。 |
| **插件版本更新** | 请**不要**在插件面板内直接点击「在线更新」，否则上游包会覆盖本仓库的 VS Code 适配文件。请通过本仓库执行 `git pull && ./install.sh` 更新。 |
| **`node:sqlite` 加速** | Node `20.18`–`22.12` 下自动使用零依赖回退解析；升级本机 Node 到 `>= 22.13` 并重新运行安装脚本即可启用原生 `node:sqlite`。 |

### ❌ 未适配 / 不适用于 VS Code 扩展模式

| 功能 | 未适配原因与替代方案 |
| :--- | :--- |
| **独立桌面版免 TUN Electron 代理 & 代理冷启动重启** | VS Code 扩展宿主下已主动禁用，避免误杀或反复重启宿主 IDE；请直接在 VS Code / Qoder / Cursor 设置中配置 `http.proxy` 或使用系统代理。 |
| **桌面快捷方式改写 & 自动带调试端口重启客户端** | 包括 macOS 自动冷启动重启、Windows 快捷方式改写均已主动禁用；请按下方指引在宿主 IDE 启动参数中手动添加 `--remote-debugging-port=0`。 |
| **独立窗口标题栏快捷面板 & 系统任务栏角标** | 受限于 VS Code Webview iframe 沙箱机制，无法接管宿主 IDE 外层原生标题栏与系统托盘图标。 |

---

## 界面预览

> 以下界面截图来自上游原版项目，展示已适配的输入框指标、右侧概览与用量仪表盘效果：

<p align="center">
  <img src="docs/images/hero-workspace.png" alt="Agy Powertools 使用界面" width="100%" />
</p>

---

## 快速安装

### 前置要求

- **Node.js `>= 20.18`**（推荐 `>= 22.13`）
- 宿主 IDE 已安装官方 **`google.google-antigravity`** 扩展

### 1. 克隆并安装

```bash
git clone https://github.com/williamfanustc-code/agy-powertools-vscode.git
cd agy-powertools-vscode
```

- **Linux / macOS**：
  ```bash
  ./install.sh
  ```
- **Windows (PowerShell)**：
  ```powershell
  .\install.ps1
  ```
- **或直接使用 Node**：
  ```bash
  node scripts/install.mjs
  ```

安装完成后，在 IDE 中执行 **`Developer: Reload Window`（重载窗口）** 或重启 IDE 即可。

### 2. 配置宿主 IDE 调试端口（必须）

插件需要通过 Chrome DevTools Protocol (CDP) 连接宿主 IDE，才能向 Antigravity Webview iframe 注入增强界面。**强烈推荐使用 `--remote-debugging-port=0`（动态分配空闲端口）**，避免固定端口被残留后台子进程占用导致连不上：

- **Linux 桌面启动器（以 QoderCN 为例，VS Code / Cursor 同理）**：
  1. 将系统 `.desktop` 文件复制到用户目录（例如 `~/.local/share/applications/qoder-cn-ide.desktop`）；
  2. 在 `Exec=` 行中加入 `--remote-debugging-port=0`：
     ```ini
     Exec=/usr/share/qoder-cn-ide/qoder-cn-ide --remote-debugging-port=0 %F
     ```
  3. **彻底退出所有 IDE 窗口与后台进程**后，从应用菜单重新启动。
- **命令行启动（VS Code / Cursor / VSCodium 等）**：
  ```bash
  code --remote-debugging-port=0
  ```
- **手动指定固定端口（可选）**：也可使用 `--remote-debugging-port=9222`，并通过环境变量 `AGY_CDP_PORT=9222` 或 `ANTIGRAVITY_CDP_PORT_FILE=/path/to/DevToolsActivePort` 显式指定。
- **宿主模式开关（可选）**：默认 `AGY_HOST_MODE=auto`，可手动设为 `AGY_HOST_MODE=vscode` 或 `AGY_HOST_MODE=desktop`。

### 3. 卸载

- **Linux / macOS**：`./install.sh --uninstall`
- **Windows (PowerShell)**：`.\install.ps1 -Mode Uninstall`

---

## 常见问题排查

1. **安装后界面没有变化**
   - 确认宿主 IDE 是以 `--remote-debugging-port=0`（或指定端口）**完全退出后重新启动**的（仅重载窗口无法为已运行的 Electron 主进程补加启动参数）。
   - 确认系统托盘/后台没有残留旧的 IDE 主进程（Electron 单实例机制会导致新开窗口被旧进程接管）。
2. **修改插件设置或重启后未自动启动**
   - 检查 `~/.gemini/config/plugins/agy-powertools/mcp_config.json` 是否包含 `powertools-host`；本适配版已在保存设置时自动保护该配置，如被旧版本误删，重新执行 `./install.sh` 即可恢复。
3. **升级官方 `agy` 后出现 `compatibilityError` 提示**
   - 说明新版 Antigravity 前端打包改名了内部符号，插件为保护界面已主动暂停注入；请执行 `git pull && ./install.sh` 同步最新适配版本。

---

## 跟进上游更新

本仓库保留指向原版仓库的 `upstream` 同步方式：

```bash
git remote add upstream https://github.com/WhiteBr1ck/agy-powertools.git 2>/dev/null || true
git fetch upstream --tags
git merge upstream/main
node --experimental-websocket --test tests/vscode-host.test.mjs tests/native-scope-bridge.test.mjs tests/native-host.test.mjs
./install.sh
```

更多技术实现细节可参考 [README_VSCODE.md](README_VSCODE.md)。

## 致谢与协议

- 核心功能与原生 UI 增强全部源自 **[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)**，感谢原作者的出色工作。
- 本仓库延续原项目采用 **[MIT License](LICENSE)** 开源。

<p>上游原版多语言说明：<strong>简体中文</strong> | <a href="docs/README_ZH_TW.md">繁體中文</a> | <a href="README_EN.md">English</a> | <a href="docs/README_FR.md">Français</a> | <a href="docs/README_JA.md">日本語</a> | <a href="docs/README_KO.md">한국어</a> | <a href="docs/README_DE.md">Deutsch</a> | <a href="docs/README_ES.md">Español</a> | <a href="docs/README_RU.md">Русский</a> | <a href="docs/README_VI.md">Tiếng Việt</a> | <a href="docs/README_PT_BR.md">Português (BR)</a> | <a href="docs/README_TR.md">Türkçe</a> | <a href="docs/README_TH.md">ไทย</a></p>
