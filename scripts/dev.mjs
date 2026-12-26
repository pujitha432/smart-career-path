import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const node = process.execPath;
const serverEntry = path.join(root, 'server', 'server.js');
const viteEntry = path.join(root, 'client', 'node_modules', 'vite', 'bin', 'vite.js');

for (const entry of [serverEntry, viteEntry]) {
  if (!existsSync(entry)) {
    console.error(`Development server entry not found: ${path.relative(root, entry)}. Run npm install in the project first.`);
    process.exit(1);
  }
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(700);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}
const [apiOccupied, frontendOccupied] = await Promise.all([portOpen(5000), portOpen(5173)]);
if (apiOccupied && frontendOccupied) {
  let apiIsProject = false, frontendIsProject = false;
  try { apiIsProject = (await fetch('http://localhost:5000/api/health', { signal: AbortSignal.timeout(1200) })).ok; } catch {}
  try { frontendIsProject = (await fetch('http://localhost:5173/', { signal: AbortSignal.timeout(1200) })).ok; } catch {}
  if (apiIsProject && frontendIsProject) {
    console.log('Smart Career Path is already running: http://localhost:5173 (API: http://localhost:5000).');
    process.exit(0);
  }
  console.error(`Cannot start duplicate servers. Occupied ports: ${[apiOccupied && 5000, frontendOccupied && 5173].filter(Boolean).join(', ')}. Existing listeners were left untouched.`);
  process.exit(1);
}
if (apiOccupied || frontendOccupied) {
  console.error(`Cannot start all project services. Port ${apiOccupied ? 5000 : 5173} is already in use; existing listener was left untouched.`);
  process.exit(1);
}

let stopping = false;
let exitCode = 0;
const children = new Map();

function stopChildren(signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;

  for (const [name, child] of children) {
    if (child.exitCode === null && !child.killed) {
      console.log(`Stopping ${name}...`);
      try {
        child.kill(signal);
      } catch (error) {
        console.error(`Could not stop ${name}: ${error.message}`);
        exitCode = 1;
      }
    }
  }

  // Both children are direct Node processes. This fallback only terminates
  // those children if graceful signal handling does not finish promptly.
  const forceStop = setTimeout(() => {
    for (const child of children.values()) {
      if (child.exitCode === null) child.kill('SIGKILL');
    }
  }, 5000);
  forceStop.unref();
}

function launch(name, entry, cwd) {
  const child = spawn(node, [entry], {
    cwd,
    stdio: 'inherit',
    windowsHide: true,
    shell: false,
  });
  children.set(name, child);

  child.once('error', (error) => {
    console.error(`${name} failed to start: ${error.message}`);
    exitCode = 1;
    stopChildren();
  });

  child.once('exit', (code, signal) => {
    children.delete(name);
    if (!stopping) {
      if (code !== 0) {
        console.error(`${name} exited unexpectedly${signal ? ` after ${signal}` : ` with code ${code}`}. Stopping the other development server.`);
        exitCode = code || 1;
      }
      stopChildren();
    }
    if (stopping && children.size === 0) process.exitCode = exitCode;
  });
  return child;
}

process.once('SIGINT', () => {
  console.log('\nStopping Smart Career Path development servers...');
  stopChildren('SIGINT');
});
process.once('SIGTERM', () => stopChildren('SIGTERM'));

console.log('Starting Smart Career Path API and frontend with fixed project ports.');
console.log('If a port is occupied, startup will fail and the process using it will be left untouched.');
launch('API', serverEntry, path.join(root, 'server'));
launch('Frontend', viteEntry, path.join(root, 'client'));
