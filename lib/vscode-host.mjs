import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';
import { devToolsPortFile } from './paths.mjs';

export const VSCODE_IDE_DIRS = Object.freeze([
  'QoderCN',
  'Qoder',
  'Code',
  'Code - Insiders',
  'Cursor',
  'Windsurf',
  'VSCodium'
]);

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const EXTENSION_HUB_PATH_RE = /^\/(?:$|c\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}|powertools|customizations|automations|onboarding|login|signin|welcome)(?:\/|$)/;
const EXTENSION_EXCLUDED_PATH_RE = /^\/(?:artifact|terminal|diff|settings)(?:\/|$)/i;

function configRootForPlatform({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  const pathMod = platform === 'win32' ? win32 : posix;
  if (platform === 'win32') return env.APPDATA || pathMod.join(home, 'AppData', 'Roaming');
  if (platform === 'darwin') return pathMod.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME || pathMod.join(home, '.config');
}

function parsePortNumber(raw) {
  const port = Number(String(raw ?? '').trim());
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
}

const VSCODE_PROC_RE = /"(qoder-cn-ide|qoder|code|code-insiders|cursor|windsurf|codium)"/i;

export function discoverLiveLinuxIdeCdpPorts() {
  try {
    const out = execFileSync('ss', ['-tlnp'], { encoding: 'utf8', timeout: 1500 });
    const ports = [];
    const seen = new Set();
    for (const line of out.split(/\r?\n/)) {
      if (!VSCODE_PROC_RE.test(line)) continue;
      const addrMatch = line.match(/\b127\.0\.0\.1:(\d{1,5})\b/);
      if (!addrMatch) continue;
      const port = parsePortNumber(addrMatch[1]);
      if (!port || seen.has(port)) continue;
      const pidMatches = [...line.matchAll(/pid=(\d+)/g)];
      const isDebugMainProc = pidMatches.some(m => {
        try {
          const cmd = readFileSync(`/proc/${m[1]}/cmdline`, 'utf8').replace(/\0/g, ' ');
          return !cmd.includes('--type=') && cmd.includes('--remote-debugging-port');
        } catch {
          return false;
        }
      });
      if (!isDebugMainProc) continue;
      seen.add(port);
      ports.push(port);
    }
    return ports;
  } catch {
    return [];
  }
}

export function discoverCdpSources({
  portFile,
  platform = process.platform,
  env = process.env,
  home = homedir(),
  wsl,
  desktopPortFile
} = {}) {
  const pathMod = platform === 'win32' ? win32 : posix;
  const sources = [];
  const seenPorts = new Set();
  const seenPaths = new Set();

  const addPort = (rawPort, label, hostKind = 'explicit') => {
    const port = parsePortNumber(rawPort);
    if (!port || seenPorts.has(port)) return;
    seenPorts.add(port);
    sources.push({ kind: 'direct-port', hostKind, label, port });
  };

  const addFile = (filePath, label, hostKind, { requireExists = false } = {}) => {
    if (!filePath || typeof filePath !== 'string') return;
    if (seenPaths.has(filePath)) return;
    if (requireExists && !existsSync(filePath)) return;
    seenPaths.add(filePath);
    sources.push({ kind: 'port-file', hostKind, label, path: filePath });
  };

  // 1. Explicit overrides (highest priority — isolate to explicit sources only)
  addPort(env.AGY_CDP_PORT || env.ANTIGRAVITY_CDP_PORT, 'env-port', 'explicit');
  if (portFile) {
    addFile(portFile, 'explicit-port-file', 'explicit', { requireExists: false });
  } else if (env.ANTIGRAVITY_CDP_PORT_FILE || env.AGY_BROWSER_ACTIVE_PORT_FILE) {
    addFile(
      env.ANTIGRAVITY_CDP_PORT_FILE || env.AGY_BROWSER_ACTIVE_PORT_FILE,
      'env-port-file',
      'explicit',
      { requireExists: false }
    );
  }
  if (sources.length > 0) return sources;

  const hostMode = String(env?.AGY_HOST_MODE || 'auto').trim().toLowerCase();
  const allowDesktop = hostMode !== 'vscode' && hostMode !== 'extension';
  const allowVscode = hostMode !== 'desktop';

  // 2. Native Antigravity Desktop DevToolsActivePort
  const nativeFile = desktopPortFile || devToolsPortFile({ platform, env, home, wsl });
  if (allowDesktop) {
    addFile(nativeFile, 'Antigravity', 'desktop', { requireExists: true });
  }

  // 3. VS Code-family IDE DevToolsActivePort files
  if (allowVscode) {
    const configRoot = configRootForPlatform({ platform, env, home });
    for (const ideDir of VSCODE_IDE_DIRS) {
      const candidate = pathMod.join(configRoot, ideDir, 'DevToolsActivePort');
      addFile(candidate, ideDir, 'vscode', { requireExists: true });
    }
    // Fallback: when a short-lived second IDE instance overwrites DevToolsActivePort
    // with a dead port before handing off to the primary single-instance process,
    // probe live main IDE processes launched with --remote-debugging-port on Linux.
    if (platform === 'linux' && home === homedir()) {
      for (const livePort of discoverLiveLinuxIdeCdpPorts()) {
        addPort(livePort, 'live-vscode-cdp', 'vscode');
      }
    }
  }

  // If no files exist yet, keep nativeFile as fallback target for error reporting
  if (!sources.length && nativeFile) {
    addFile(nativeFile, 'Antigravity', 'desktop', { requireExists: false });
  }

  return sources;
}

export function isLoopbackOriginUrl(rawUrl, { allowHttp = false } = {}) {
  try {
    const url = new URL(String(rawUrl || ''));
    const validProtocol = url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
    if (!validProtocol || !LOOPBACK_HOSTS.has(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function isExtensionHubTarget(target) {
  if (!target || (target.type !== 'iframe' && target.type !== 'page')) return false;
  const url = isLoopbackOriginUrl(target.url, { allowHttp: true });
  if (!url) return false;
  const params = url.searchParams;
  const isExtView = params.get('extensionView') === 'true' || params.get('extensionVariant') === 'vs-code';
  if (!isExtView) return false;
  if (EXTENSION_EXCLUDED_PATH_RE.test(url.pathname)) return false;
  return EXTENSION_HUB_PATH_RE.test(url.pathname);
}

export function extractExtensionHostVersion(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ''));
    const ver = url.searchParams.get('hostVersion')?.trim();
    return ver || null;
  } catch {
    return null;
  }
}

export function defaultIsDesktopProcessRunning({ platform = process.platform } = {}) {
  try {
    if (platform === 'linux' || platform === 'darwin') {
      const out = execFileSync('ps', ['-eo', 'comm,args'], { encoding: 'utf8', timeout: 1500 });
      return out.split(/\r?\n/).some(line => {
        if (!line) return false;
        // Match standalone Antigravity Electron desktop app, excluding agy --hub / node sidecars / VS Code extensions
        if (/--hub\b|agy-powertools|google-antigravity|sidecars/i.test(line)) return false;
        return /(?:^|\/)Antigravity(?:\.app\/Contents\/MacOS\/Antigravity)?(?:\s|$)/.test(line)
          || /(?:^|\/)(?:antigravity-x64|usr\/bin|usr\/share\/antigravity)\/antigravity(?:\s|$)/i.test(line);
      });
    }
    if (platform === 'win32') {
      const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH'], { encoding: 'utf8', timeout: 1500, windowsHide: true });
      return /Antigravity\.exe/i.test(out);
    }
    return false;
  } catch {
    return false;
  }
}

export function shouldEnableDesktopLifecycle({
  env = process.env,
  platform = process.platform,
  isDesktopProcessRunning = defaultIsDesktopProcessRunning
} = {}) {
  const mode = String(env?.AGY_HOST_MODE || 'auto').trim().toLowerCase();
  if (mode === 'vscode' || mode === 'extension' || mode === 'off') return false;
  if (mode === 'desktop') return true;
  return Boolean(isDesktopProcessRunning({ platform }));
}

export function vscodeUnsupportedActionResponse(action) {
  if (action === 'account.switch') {
    const message = '当前运行在 VS Code 扩展模式，凭据已更新，请执行命令面板中的「Developer: Reload Window」以重新加载 Antigravity 会话。';
    return { ok: false, hostMode: 'vscode-extension', reloadRequired: true, error: message, message };
  }
  if (action === 'proxy.relaunch') {
    const message = '当前运行在 VS Code 扩展模式，免 TUN 独立代理重启仅适用于独立桌面端；请在 VS Code 设置（http.proxy）或 IDE 启动环境中配置代理。';
    return { ok: false, hostMode: 'vscode-extension', reloadRequired: false, error: message, message };
  }
  const message = '当前运行在 VS Code 扩展模式，不支持通过插件冷启动重启桌面端；如需开启调试端口，请在启动 VS Code / IDE 时传入 --remote-debugging-port 参数。';
  return { ok: false, hostMode: 'vscode-extension', reloadRequired: false, error: message, message };
}
