import { fileURLToPath } from 'node:url';

const [major, minor] = String(process.versions.node || '').split('.').map(Number);
if (!(major > 20 || (major === 20 && minor >= 18))) {
  process.exit(72);
}

const { runUpdateWorkerCli } = await import('../lib/update-manager.mjs');
const exitCode = await runUpdateWorkerCli(fileURLToPath(import.meta.url));
if (exitCode !== 0) process.exitCode = exitCode;
