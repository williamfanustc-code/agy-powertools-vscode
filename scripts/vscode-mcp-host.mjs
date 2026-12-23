/**
 * 零工具开销的轻量 MCP Stdio 宿主保活入口。
 *
 * 在 VS Code / QoderCN 的 google.google-antigravity 扩展中，agy --hub 默认不启动 sidecars/，
 * 但会自动拉起已启用插件的 mcp_config.json 中的 MCP 服务。
 * 本脚本：
 * 1. 向 agy --hub 提供标准 MCP 握手并在 tools/list 返回空数组 []（消耗 0 上下文 Token）；
 * 2. 若 sidecars/inspector/main.mjs 尚未运行，则按 sidecar.json 的配置自动拉起；
 * 3. 当 stdin 关闭（IDE 退出或插件被禁用）时，优雅停止自身拉起的 sidecar 子进程并退出。
 */

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installationPaths } from '../lib/lifecycle.mjs';
import { pruneStaleRuntimeRecords, runtimeRecords } from '../lib/runtime-control.mjs';

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SIDECAR_DIR = join(PLUGIN_ROOT, 'sidecars', 'inspector');
const SIDECAR_JSON = join(SIDECAR_DIR, 'sidecar.json');
const DRY_RUN = process.env.AGY_POWERTOOLS_MCP_DRY_RUN === '1';

let sidecarChild = null;
let shuttingDown = false;
let useContentLength = false;
let ownedLockPath = null;
let lockReleaseTimer = null;

const SPAWN_LOCK_TTL_MS = 10000;
const SPAWN_LOCK_HOLD_MS = 4000;

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code !== 'ESRCH';
  }
}

function releaseSpawnLock() {
  if (lockReleaseTimer) {
    clearTimeout(lockReleaseTimer);
    lockReleaseTimer = null;
  }
  if (!ownedLockPath) return;
  const target = ownedLockPath;
  ownedLockPath = null;
  try {
    const raw = JSON.parse(readFileSync(target, 'utf8'));
    if (raw?.pid === process.pid) unlinkSync(target);
  } catch {}
}

function tryAcquireSpawnLock(runtimeDir) {
  mkdirSync(runtimeDir, { recursive: true });
  const lockPath = join(runtimeDir, 'vscode-host-spawn.lock');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      try {
        writeSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() }));
      } finally {
        closeSync(fd);
      }
      ownedLockPath = lockPath;
      return true;
    } catch (err) {
      if (err?.code !== 'EEXIST') return false;
      try {
        const info = JSON.parse(readFileSync(lockPath, 'utf8'));
        const age = Date.now() - Number(info?.ts || 0);
        if (age >= 0 && age < SPAWN_LOCK_TTL_MS && isPidAlive(Number(info?.pid))) {
          return false;
        }
      } catch {}
      try { unlinkSync(lockPath); } catch { return false; }
    }
  }
  return false;
}

function writeMessage(msg) {
  const json = JSON.stringify(msg);
  if (useContentLength) {
    const len = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

function handleRequest(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method } = msg;
  if (id === undefined || id === null) return; // Notification
  if (method === 'initialize') {
    writeMessage({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: msg.params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'agy-powertools-host', version: '1.0.0' }
      }
    });
    return;
  }
  if (method === 'tools/list') {
    writeMessage({ jsonrpc: '2.0', id, result: { tools: [] } });
    return;
  }
  if (method === 'ping') {
    writeMessage({ jsonrpc: '2.0', id, result: {} });
    return;
  }
  writeMessage({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` }
  });
}

function ensureSidecarRunning() {
  if (DRY_RUN || shuttingDown || sidecarChild) return;
  let runtimeDir = '';
  try {
    const paths = installationPaths();
    runtimeDir = join(paths.data, 'runtime');
    pruneStaleRuntimeRecords(runtimeDir);
    if (runtimeRecords(runtimeDir).length > 0) return;
  } catch {}
  if (!existsSync(SIDECAR_JSON)) return;
  if (runtimeDir) {
    if (!tryAcquireSpawnLock(runtimeDir)) return;
    try {
      pruneStaleRuntimeRecords(runtimeDir);
      if (runtimeRecords(runtimeDir).length > 0) {
        releaseSpawnLock();
        return;
      }
    } catch {}
  }
  let cfg;
  try {
    cfg = JSON.parse(readFileSync(SIDECAR_JSON, 'utf8'));
  } catch {
    releaseSpawnLock();
    return;
  }
  const cmd = cfg.command && cfg.command !== 'node' ? cfg.command : process.execPath;
  const rawArgs = Array.isArray(cfg.args) ? cfg.args : ['main.mjs'];
  const args = rawArgs.map(a => (a === 'main.mjs' ? join(SIDECAR_DIR, 'main.mjs') : a));
  const env = { ...process.env, ...(cfg.env || {}) };
  let child;
  try {
    child = spawn(cmd, args, {
      cwd: SIDECAR_DIR,
      env,
      stdio: ['ignore', 'ignore', 'ignore']
    });
  } catch {
    releaseSpawnLock();
    return;
  }
  sidecarChild = child;
  if (ownedLockPath) {
    lockReleaseTimer = setTimeout(releaseSpawnLock, SPAWN_LOCK_HOLD_MS);
    lockReleaseTimer.unref?.();
  }
  child.on('exit', () => {
    if (sidecarChild === child) sidecarChild = null;
    releaseSpawnLock();
  });
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  releaseSpawnLock();
  if (sidecarChild && !sidecarChild.killed) {
    try { sidecarChild.kill('SIGTERM'); } catch {}
  }
  process.exit(0);
}

// Parse both newline-delimited JSON-RPC and Content-Length framed JSON-RPC
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buffer += chunk;
  while (buffer.length > 0) {
    const clMatch = buffer.match(/^Content-Length:\s*(\d+)\r?\n\r?\n/i);
    if (clMatch) {
      useContentLength = true;
      const len = Number(clMatch[1]);
      const headerLen = clMatch[0].length;
      if (Buffer.byteLength(buffer.slice(headerLen), 'utf8') < len) break;
      const body = Buffer.from(buffer.slice(headerLen), 'utf8').subarray(0, len).toString('utf8');
      buffer = Buffer.from(buffer.slice(headerLen), 'utf8').subarray(len).toString('utf8');
      try { handleRequest(JSON.parse(body)); } catch {}
      continue;
    }
    const nl = buffer.indexOf('\n');
    if (nl === -1) break;
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line || /^Content-Type:/i.test(line)) continue;
    try { handleRequest(JSON.parse(line)); } catch {}
  }
});

process.stdin.on('end', shutdown);
process.stdin.on('close', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

ensureSidecarRunning();
const watchTimer = setInterval(ensureSidecarRunning, 15000);
watchTimer.unref?.();
