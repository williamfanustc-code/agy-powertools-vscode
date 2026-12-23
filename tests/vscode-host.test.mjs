import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import {
  VSCODE_IDE_DIRS,
  discoverCdpSources,
  isLoopbackOriginUrl,
  isExtensionHubTarget,
  extractExtensionHostVersion,
  shouldEnableDesktopLifecycle,
  vscodeUnsupportedActionResponse
} from '../lib/vscode-host.mjs';

test('VSCODE_IDE_DIRS includes QoderCN, Qoder, Code, Cursor, Windsurf, VSCodium', () => {
  for (const name of ['QoderCN', 'Qoder', 'Code', 'Code - Insiders', 'Cursor', 'Windsurf', 'VSCodium']) {
    assert.ok(VSCODE_IDE_DIRS.includes(name), `missing ${name}`);
  }
});

test('discoverCdpSources orders explicit overrides > desktop > existing VS Code IDE port files and deduplicates', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-vscode-cdp-'));
  try {
    const configRoot = join(root, '.config');
    const desktopFile = join(configRoot, 'Antigravity', 'DevToolsActivePort');
    const qoderFile = join(configRoot, 'QoderCN', 'DevToolsActivePort');
    const codeFile = join(configRoot, 'Code', 'DevToolsActivePort');
    mkdirSync(join(configRoot, 'Antigravity'), { recursive: true });
    mkdirSync(join(configRoot, 'QoderCN'), { recursive: true });
    mkdirSync(join(configRoot, 'Code'), { recursive: true });
    writeFileSync(desktopFile, '9222\n/devtools/browser/a\n');
    writeFileSync(qoderFile, '19222\n/devtools/browser/b\n');
    writeFileSync(codeFile, '19333\n/devtools/browser/c\n');

    const sources = discoverCdpSources({
      platform: 'linux',
      home: root,
      env: { XDG_CONFIG_HOME: configRoot },
      desktopPortFile: desktopFile
    });

    assert.equal(sources[0].kind, 'port-file');
    assert.equal(normalize(sources[0].path), normalize(desktopFile));
    assert.equal(sources[0].hostKind, 'desktop');

    assert.equal(sources[1].kind, 'port-file');
    assert.equal(normalize(sources[1].path), normalize(qoderFile));
    assert.equal(sources[1].hostKind, 'vscode');

    assert.equal(sources[2].kind, 'port-file');
    assert.equal(normalize(sources[2].path), normalize(codeFile));
    assert.equal(sources[2].hostKind, 'vscode');

    // Non-existent IDEs (Cursor, Windsurf, etc.) are omitted
    assert.equal(sources.length, 3);

    // Explicit AGY_CDP_PORT isolates to explicit override
    const explicitPort = discoverCdpSources({
      platform: 'linux',
      home: root,
      env: { XDG_CONFIG_HOME: configRoot, AGY_CDP_PORT: '29222' },
      desktopPortFile: desktopFile
    });
    assert.equal(explicitPort.length, 1);
    assert.equal(explicitPort[0].kind, 'direct-port');
    assert.equal(explicitPort[0].port, 29222);
    assert.equal(explicitPort[0].hostKind, 'explicit');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('isLoopbackOriginUrl validates loopback hosts and http/https protocols', () => {
  assert.ok(isLoopbackOriginUrl('https://127.0.0.1:43561/c/abc'));
  assert.equal(isLoopbackOriginUrl('http://127.0.0.1:43561/c/abc', { allowHttp: false }), null);
  assert.ok(isLoopbackOriginUrl('http://127.0.0.1:43561/c/abc', { allowHttp: true }));
  assert.ok(isLoopbackOriginUrl('http://localhost:43561/', { allowHttp: true }));
  assert.equal(isLoopbackOriginUrl('https://example.com/c/abc', { allowHttp: true }), null);
  assert.equal(isLoopbackOriginUrl('vscode-webview://abc/index.html', { allowHttp: true }), null);
});

test('isExtensionHubTarget matches VS Code extension Hub iframes and excludes artifact viewer', () => {
  assert.equal(isExtensionHubTarget({
    type: 'iframe',
    url: 'http://127.0.0.1:43561/c/3ec9f02d-f724-4530-a72f-34aff2892200?extensionView=true&extensionVariant=vs-code&hostVersion=1.14.0'
  }), true);

  assert.equal(isExtensionHubTarget({
    type: 'iframe',
    url: 'http://127.0.0.1:43561/?extensionView=true&extensionVariant=vs-code'
  }), true);

  assert.equal(isExtensionHubTarget({
    type: 'iframe',
    url: 'http://127.0.0.1:43561/powertools?extensionView=true&extensionVariant=vs-code'
  }), true);

  // Exclude artifact viewer
  assert.equal(isExtensionHubTarget({
    type: 'iframe',
    url: 'http://127.0.0.1:43561/artifact?extensionView=true&extensionVariant=vs-code&hostVersion=1.14.0'
  }), false);

  // Exclude VS Code webview wrapper iframe
  assert.equal(isExtensionHubTarget({
    type: 'iframe',
    url: 'vscode-webview://1t4rn4cba3uettnsvkhhloi731u5qbcjvhhao879dvphjslu2gee/index.html?id=7d39c8fb'
  }), false);

  // Exclude remote non-loopback origin
  assert.equal(isExtensionHubTarget({
    type: 'iframe',
    url: 'https://example.com/c/abc?extensionView=true'
  }), false);
});

test('extractExtensionHostVersion reads hostVersion query parameter', () => {
  assert.equal(
    extractExtensionHostVersion('http://127.0.0.1:43561/c/abc?extensionView=true&hostVersion=1.14.0&ideVersion=1.106.3'),
    '1.14.0'
  );
  assert.equal(extractExtensionHostVersion('http://127.0.0.1:43561/c/abc'), null);
});

test('shouldEnableDesktopLifecycle gates desktop side effects safely', () => {
  assert.equal(shouldEnableDesktopLifecycle({ env: { AGY_HOST_MODE: 'vscode' }, isDesktopProcessRunning: () => true }), false);
  assert.equal(shouldEnableDesktopLifecycle({ env: { AGY_HOST_MODE: 'desktop' }, isDesktopProcessRunning: () => false }), true);
  assert.equal(shouldEnableDesktopLifecycle({ env: {}, isDesktopProcessRunning: () => false }), false);
  assert.equal(shouldEnableDesktopLifecycle({ env: {}, isDesktopProcessRunning: () => true }), true);
});

test('vscodeUnsupportedActionResponse distinguishes reload-applicable vs host-configured actions', () => {
  const accountResp = vscodeUnsupportedActionResponse('account.switch');
  assert.equal(accountResp.ok, false);
  assert.equal(accountResp.hostMode, 'vscode-extension');
  assert.equal(accountResp.reloadRequired, true);
  assert.match(accountResp.message, /Developer: Reload Window/);

  const proxyResp = vscodeUnsupportedActionResponse('proxy.relaunch');
  assert.equal(proxyResp.ok, false);
  assert.equal(proxyResp.hostMode, 'vscode-extension');
  assert.equal(proxyResp.reloadRequired, false);
  assert.match(proxyResp.message, /VS Code/);

  const debugResp = vscodeUnsupportedActionResponse('debugPort.relaunch');
  assert.equal(debugResp.ok, false);
  assert.equal(debugResp.reloadRequired, false);
  assert.match(debugResp.message, /--remote-debugging-port/);
});

test('native-host skips dead desktop port file and attaches to live VS Code extension iframe while excluding artifact', async () => {
  const { startNativeIntegration, isHubTarget } = await import('../lib/native-host.mjs');
  const root = mkdtempSync(join(tmpdir(), 'agy-nh-multi-'));
  try {
    assert.equal(isHubTarget({
      type: 'iframe',
      url: 'http://127.0.0.1:43561/c/conv-1?extensionView=true&extensionVariant=vs-code&hostVersion=1.14.0'
    }), true);
    assert.equal(isHubTarget({
      type: 'iframe',
      url: 'http://127.0.0.1:43561/artifact?extensionView=true&extensionVariant=vs-code&hostVersion=1.14.0'
    }), false);

    const configRoot = join(root, '.config');
    const desktopPortFile = join(configRoot, 'Antigravity', 'DevToolsActivePort');
    const qoderPortFile = join(configRoot, 'QoderCN', 'DevToolsActivePort');
    mkdirSync(join(configRoot, 'Antigravity'), { recursive: true });
    mkdirSync(join(configRoot, 'QoderCN'), { recursive: true });
    writeFileSync(desktopPortFile, '19999\n/devtools/browser/dead\n');
    writeFileSync(qoderPortFile, '19222\n/devtools/browser/live\n');

    const attachedEndpoints = [];
    const evalExpressions = [];
    let addScriptFailed = false;
    let bindingHandler = null;
    let relaunchCalls = 0;

    const fakeFetchTargets = async (port) => {
      if (port === 19999) throw new Error('ECONNREFUSED');
      if (port === 19222) {
        return [
          {
            id: 'artifact-1',
            type: 'iframe',
            title: 'http://127.0.0.1:43561/artifact',
            url: 'http://127.0.0.1:43561/artifact?extensionView=true&extensionVariant=vs-code&hostVersion=1.14.0',
            webSocketDebuggerUrl: 'ws://127.0.0.1:19222/devtools/page/artifact-1'
          },
          {
            id: 'hub-1',
            type: 'iframe',
            title: 'http://127.0.0.1:43561/c/conv-1',
            url: 'http://127.0.0.1:43561/c/conv-1?extensionView=true&extensionVariant=vs-code&hostVersion=1.14.0',
            webSocketDebuggerUrl: 'ws://127.0.0.1:19222/devtools/page/hub-1'
          }
        ];
      }
      throw new Error(`unexpected port ${port}`);
    };

    const fakeConnect = async (endpoint) => {
      attachedEndpoints.push(endpoint);
      const listeners = new Set();
      return {
        socket: { close() {}, addEventListener() {} },
        onEvent: fn => { listeners.add(fn); bindingHandler = fn; return () => listeners.delete(fn); },
        async send(method, params) {
          if (method === 'Page.getFrameTree') {
            return { frameTree: { frame: { id: 'frame-1' } } };
          }
          if (method === 'Runtime.enable') {
            for (const fn of listeners) {
              fn({
                method: 'Runtime.executionContextCreated',
                params: { context: { id: 1, origin: 'http://127.0.0.1:43561', auxData: { isDefault: true, frameId: 'frame-1' } } }
              });
            }
            return {};
          }
          if (method === 'Page.addScriptToEvaluateOnNewDocument') {
            addScriptFailed = true;
            throw new Error('Not supported on iframe target');
          }
          if (method === 'Runtime.evaluate') {
            evalExpressions.push(params.expression);
            if (params.expression.includes('navigator.userAgent')) {
              return { result: { value: { isHub: true, isExt: true, title: 'Antigravity', ua: 'Mozilla/5.0 QoderCN' } } };
            }
            return { result: { value: null } };
          }
          return {};
        }
      };
    };

    const dataDir = join(root, 'data');
    mkdirSync(dataDir, { recursive: true });
    let lastReply = null;
    const integration = startNativeIntegration({
      dataDir,
      home: root,
      platform: 'linux',
      env: { XDG_CONFIG_HOME: configRoot },
      wsl: false,
      connect: fakeConnect,
      fetchTargets: fakeFetchTargets,
      discover: async (_origin, opts) => {
        assert.equal(opts.preferFallback, true, 'extension iframe should use preferFallback');
        assert.equal(opts.version, '1.14.0', 'should extract hostVersion from URL');
        return {};
      },
      scheduleRelaunch: () => { relaunchCalls++; return { scheduled: true }; },
      verifyRelaunch: async (s) => s,
      onStatus: () => {}
    });

    try {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline && (!bindingHandler || !evalExpressions.some(e => e.includes('__agyPowertools')))) {
        await new Promise(r => setTimeout(r, 50));
      }
      assert.deepEqual(attachedEndpoints, ['ws://127.0.0.1:19222/devtools/page/hub-1']);
      assert.equal(addScriptFailed, true, 'should tolerate Page.addScriptToEvaluateOnNewDocument failure on iframe');
      assert.ok(evalExpressions.some(e => e.includes('__agyPowertools')), 'should still evaluate native source');

      // Trigger proxy.relaunch through __agyPowertoolsHost binding
      assert.ok(typeof bindingHandler === 'function');
      await bindingHandler({
        method: 'Runtime.bindingCalled',
        params: {
          name: '__agyPowertoolsHost',
          executionContextId: 1,
          payload: JSON.stringify({ id: 42, method: 'proxy.relaunch' })
        }
      });
      assert.equal(relaunchCalls, 0, 'must not call scheduleRelaunch in vscode-extension hostMode');
      const replyExpr = evalExpressions.find(e => e.includes('__agyPowertoolsReceive?.(42,'));
      assert.ok(replyExpr, 'should send host reply for proxy.relaunch');
      assert.match(replyExpr, /vscode-extension/);
      assert.match(replyExpr, /"reloadRequired":false/);
    } finally {
      integration();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('installPlugin packages lib/vscode-host.mjs, pins Node 20.18 execPath, adds --experimental-websocket, and updates sha256', async () => {
  const { installPlugin } = await import('../lib/lifecycle.mjs');
  const { sha256 } = await import('../lib/package.mjs');
  const { existsSync, readFileSync } = await import('node:fs');
  const root = mkdtempSync(join(tmpdir(), 'agy-install-node20-'));
  try {
    mkdirSync(join(root, '.gemini', 'config'), { recursive: true });
    const repoRoot = join(import.meta.dirname, '..');
    const result = await installPlugin({
      source: repoRoot,
      home: root,
      platform: 'linux',
      execPath: process.execPath,
      stop: async () => [],
      probeNode: cmd => (
        cmd === process.execPath
          ? { exit: 0, version: process.version }
          : (cmd === '/usr/bin/node' ? { exit: 0, version: 'v18.19.1' } : { exit: 1, version: '' })
      )
    });
    assert.ok(result.version);
    const installedDir = join(root, '.gemini', 'config', 'plugins', 'agy-powertools');
    assert.ok(existsSync(join(installedDir, 'lib', 'vscode-host.mjs')), 'should package lib/vscode-host.mjs');

    const sidecarPath = join(installedDir, 'sidecars', 'inspector', 'sidecar.json');
    const sidecarRaw = readFileSync(sidecarPath);
    const sidecar = JSON.parse(sidecarRaw.toString('utf8'));
    assert.equal(sidecar.command, process.execPath, 'should pin verified Node 20.18+ execPath when /usr/bin/node is older');
    if (Number(process.versions.node.split('.')[0]) === 20) {
      assert.deepEqual(sidecar.args, ['--experimental-websocket', 'main.mjs']);
    }

    const receipt = JSON.parse(readFileSync(join(installedDir, '.agy-install.json'), 'utf8'));
    const sidecarEntry = receipt.files.find(f => f.path === 'sidecars/inspector/sidecar.json');
    assert.ok(sidecarEntry);
    assert.equal(sidecarEntry.sha256, sha256(sidecarRaw), 'receipt sha256 must match patched sidecar.json');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('nativeSource allows execution inside VS Code extensionView iframe where window !== window.top', async () => {
  const { nativeSource } = await import('../lib/native-host.mjs');
  const src = nativeSource('http://127.0.0.1:43561', []);
  assert.doesNotMatch(src, /&& window===window\.top &&/);
  assert.match(src, /extensionView/);
});

test('exportClosedBundleScope falls back to [[Scopes]] when Debugger.setBreakpoint rejects in OOPIF iframe', async () => {
  const { exportClosedBundleScope } = await import('../lib/native-scope-bridge.mjs');
  let calledScopesFallback = false;
  const fakeClient = {
    onEvent: () => () => {},
    async send(method, params) {
      if (method === 'Runtime.evaluate') {
        if (params.expression.includes('globalThis.__agyScopeExports = Object.create(null)')) {
          return { result: { objectId: 'target-1' } };
        }
        return { result: { objectId: 'fn-1' } };
      }
      if (method === 'Runtime.getProperties') {
        if (params.objectId === 'fn-1') {
          return {
            internalProperties: [
              { name: '[[FunctionLocation]]', value: { value: { scriptId: '9', lineNumber: 10, columnNumber: 5 } } },
              { name: '[[Scopes]]', value: { objectId: 'scopes-1' } }
            ]
          };
        }
        if (params.objectId === 'scopes-1') {
          calledScopesFallback = true;
          return {
            result: [{ name: '0', value: { objectId: 'closure-1', subtype: 'internal#scope', type: 'object', description: 'Closure' } }]
          };
        }
        if (params.objectId === 'closure-1') {
          return {
            result: [{ name: 'fooFn', value: { objectId: 'sym-1', type: 'function' } }]
          };
        }
      }
      if (method === 'Runtime.callFunctionOn') {
        return { result: { value: 1 } };
      }
      if (method === 'Debugger.setBreakpoint') {
        throw new Error('Could not resolve breakpoint');
      }
      return {};
    }
  };
  const res = await exportClosedBundleScope(fakeClient, { declaredNames: ['fooFn'] });
  assert.equal(res.ok, true);
  assert.equal(res.mode, 'scopes');
  assert.equal(res.exported, 1);
  assert.equal(calledScopesFallback, true);
});

test('discoverCdpSources isolates explicit portFile/AGY_CDP_PORT and respects AGY_HOST_MODE', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-vscode-isolate-'));
  try {
    const configRoot = join(root, '.config');
    const desktopFile = join(configRoot, 'Antigravity', 'DevToolsActivePort');
    const qoderFile = join(configRoot, 'QoderCN', 'DevToolsActivePort');
    mkdirSync(join(configRoot, 'Antigravity'), { recursive: true });
    mkdirSync(join(configRoot, 'QoderCN'), { recursive: true });
    writeFileSync(desktopFile, '9222\n/devtools/browser/a\n');
    writeFileSync(qoderFile, '19222\n/devtools/browser/b\n');

    // Explicit portFile must NOT append other IDEs
    const explicitOnly = discoverCdpSources({
      portFile: join(root, 'missing-port'),
      platform: 'linux',
      home: root,
      env: { XDG_CONFIG_HOME: configRoot },
      desktopPortFile: desktopFile
    });
    assert.equal(explicitOnly.length, 1);
    assert.equal(normalize(explicitOnly[0].path), normalize(join(root, 'missing-port')));

    // AGY_HOST_MODE=desktop must exclude VS Code IDEs
    const desktopOnly = discoverCdpSources({
      platform: 'linux',
      home: root,
      env: { XDG_CONFIG_HOME: configRoot, AGY_HOST_MODE: 'desktop' },
      desktopPortFile: desktopFile
    });
    assert.deepEqual(desktopOnly.map(s => s.hostKind), ['desktop']);

    // AGY_HOST_MODE=vscode must exclude Antigravity desktop
    const vscodeOnly = discoverCdpSources({
      platform: 'linux',
      home: root,
      env: { XDG_CONFIG_HOME: configRoot, AGY_HOST_MODE: 'vscode' },
      desktopPortFile: desktopFile
    });
    assert.deepEqual(vscodeOnly.map(s => s.hostKind), ['vscode']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolveSidecarNodeConfig derives --experimental-websocket from resolved command version, not installer version', async () => {
  const { resolveSidecarNodeConfig } = await import('../lib/lifecycle.mjs');
  // Installer is Node 22, but /usr/bin/node is Node 20.18 -> must add --experimental-websocket
  const cfg1 = resolveSidecarNodeConfig({
    platform: 'linux',
    execPath: '/opt/node22/bin/node',
    nodeVersion: 'v22.14.0',
    probeNode: cmd => (cmd === '/usr/bin/node' ? { exit: 0, version: 'v20.18.0' } : { exit: 1, version: '' })
  });
  assert.equal(cfg1.command, 'node');
  assert.deepEqual(cfg1.argsPrefix, ['--experimental-websocket']);

  // Installer is Node 20.18, but /usr/bin/node is Node 22.14 -> must NOT add --experimental-websocket
  const cfg2 = resolveSidecarNodeConfig({
    platform: 'linux',
    execPath: '/opt/node20/bin/node',
    nodeVersion: 'v20.18.0',
    probeNode: cmd => (cmd === '/usr/bin/node' ? { exit: 0, version: 'v22.14.0' } : { exit: 1, version: '' })
  });
  assert.equal(cfg2.command, 'node');
  assert.deepEqual(cfg2.argsPrefix, []);
});

test('vscode-mcp-host responds to MCP initialize and returns 0 tools on tools/list', async () => {
  const { spawn } = await import('node:child_process');
  const script = join(import.meta.dirname, '..', 'scripts', 'vscode-mcp-host.mjs');
  const child = spawn(process.execPath, [script], {
    env: { ...process.env, AGY_POWERTOOLS_MCP_DRY_RUN: '1' },
    stdio: ['pipe', 'pipe', 'pipe']
  });
  let stdout = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => { stdout += chunk; });

  const sendMsg = obj => {
    const body = JSON.stringify(obj);
    child.stdin.write(`${body}\n`);
  };
  sendMsg({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } } });
  sendMsg({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });

  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && stdout.trim().split(/\r?\n/).filter(Boolean).length < 2) {
    await new Promise(r => setTimeout(r, 50));
  }
  child.stdin.end();
  await new Promise(r => child.on('exit', r));

  const lines = stdout.trim().split(/\r?\n/).map(l => JSON.parse(l));
  const initResp = lines.find(m => m.id === 1);
  const toolsResp = lines.find(m => m.id === 2);
  assert.ok(initResp?.result?.serverInfo?.name, 'should respond to initialize');
  assert.deepEqual(toolsResp?.result?.tools, [], 'must expose 0 tools to consume 0 context tokens');
});
