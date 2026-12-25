# Agy Powertools — VS Code 扩展适配版使用说明

本仓库基于 [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)（当前已同步至 **`v2.20.22`**）维护，专门适配运行在 VS Code 系 IDE（QoderCN / Qoder / VS Code / Cursor / Windsurf / VSCodium）中的官方 `google.google-antigravity` 扩展。

## 核心特性

- **零侵入官方扩展**：不修改 `google.google-antigravity` 扩展目录内的任何文件，官方扩展自动更新后不受影响。
- **标准 `agy` 插件 + 零开销自动拉起**：安装在 `~/.gemini/config/plugins/agy-powertools`，通过零工具开销的 MCP Stdio 保活入口（`scripts/vscode-mcp-host.mjs`，`tools/list` 返回 `[]`，消耗 0 上下文 Token）随 `agy --hub` 自动启动和退出，并在修改插件设置后自动保留保活配置。
- **多 IDE CDP 自动发现与存活回退**：
  - 自动扫描 `QoderCN`、`Qoder`、`Code`、`Code - Insiders`、`Cursor`、`Windsurf`、`VSCodium` 以及原生 `Antigravity` 独立桌面端的 `DevToolsActivePort`。
  - 在 Linux 下，当重复打开 IDE 图标导致短命单实例覆写 `DevToolsActivePort` 时，自动回退探测正在运行的带 `--remote-debugging-port` 的 IDE 主进程真实监听端口。
  - 支持通过环境变量 `AGY_CDP_PORT` 或 `ANTIGRAVITY_CDP_PORT_FILE` 显式指定端口源。
- **兼容 Node.js 20.18+**：在系统默认 `node` 较旧时自动锁定高版本 Node 可执行路径，并在 Node 20.x 下自动为 sidecar 追加 `--experimental-websocket`。
- **VS Code 宿主安全保护**：默认禁用针对独立桌面版的快捷方式改写与冷启动重启循环，不干扰宿主 IDE。

## 快速安装

### 前置要求

- Node.js `>= 20.18`（推荐 `>= 22.13`）
- 宿主 IDE 已安装官方 `google.google-antigravity` 扩展并开启远程调试端口（见下文）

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
- **或者直接用 Node 运行**：
  ```bash
  node scripts/install.mjs
  ```

安装完成后，在 IDE 中执行 **`Developer: Reload Window`（重载窗口）** 或重启 IDE 即可生效。

### 2. 配置宿主 IDE 调试端口（重要）

插件需要通过 Chrome DevTools Protocol (CDP) 连接到宿主 IDE，以向 Antigravity Webview iframe 注入增强界面：

- **推荐方式（动态端口，避免端口占用冲突）**：在启动 IDE 时附加 `--remote-debugging-port=0`：
  - **Linux 桌面启动器**：复制系统 `.desktop` 文件到 `~/.local/share/applications/`，在 `Exec=` 行中加入 `--remote-debugging-port=0`（例如 `Exec=/usr/share/qoder-cn-ide/qoder-cn-ide --remote-debugging-port=0 %F`），然后彻底退出所有 IDE 窗口并重新启动。
  - **命令行启动（VS Code / Cursor / VSCodium 等）**：
    ```bash
    code --remote-debugging-port=0
    ```
  - **固定端口方式**：也可以使用 `--remote-debugging-port=9222`（或通过环境变量 `AGY_CDP_PORT=9222` 显式指定）。
- 若需强制指定宿主模式，可设置环境变量 `AGY_HOST_MODE=vscode` 或 `AGY_HOST_MODE=desktop`（默认 `auto`）。

### 3. 卸载

- **Linux / macOS**：
  ```bash
  ./install.sh --uninstall
  ```
- **Windows (PowerShell)**：
  ```powershell
  .\install.ps1 -Mode Uninstall
  ```

## 功能支持与差异说明

- **完整支持**：13 种界面语言切换与 `custom-i18n.json`、输入框上下文/速度/额度指示与光环/光束、Powertools 用量仪表盘与多设备同步、紧凑排版与自定义字体/CSS、全文检索、右侧概览、会话分支（Fork）、原位编辑重发、Markdown 导出、AI 辅助（思维链翻译、意图预测、提示词增强）与外部子智能体等。
- **重载窗口生效**：多账号切换更新凭据后，按提示执行 `Developer: Reload Window` 让 `agy --hub` 重新加载即可。
- **需在宿主 IDE 侧配置**：独立桌面版的「免 TUN 代理冷启动重启」与「带调试端口重启桌面客户端」在 VS Code 扩展模式下不适用，请直接通过 IDE 设置（`http.proxy`）或启动参数配置。

## 跟进上游版本更新

如需同步上游 [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) 的新版本：

```bash
git remote add upstream https://github.com/WhiteBr1ck/agy-powertools.git 2>/dev/null || true
git fetch upstream --tags
git merge upstream/main
node --experimental-websocket --test tests/vscode-host.test.mjs tests/native-scope-bridge.test.mjs tests/native-host.test.mjs
./install.sh
```
