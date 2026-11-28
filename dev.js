'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = __dirname;
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || ((match[1] in process.env && process.env[match[1]] !== '') && !['MONGODB_URI', 'DB_NAME'].includes(match[1]))) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
}

const viteEntry = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const apiPort = process.env.NODE_BACKEND_PORT || '4174';
const frontendPort = process.env.FRONTEND_PORT || '5173';
const children = [];
let stopping = false;

function start(label, command, args, cwd = root) {
  const child = spawn(command, args, { cwd, env: process.env, stdio: 'inherit', windowsHide: true });
  children.push(child);
  child.on('error', (error) => {
    console.error(`${label} could not start: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`${label} stopped (${signal || code}); shutting down Prompt Wars.`);
      stop(code || 1);
    }
  });
  return child;
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 500).unref();
}

if (!fs.existsSync(viteEntry)) {
  console.error('Frontend dependencies are missing. Run npm install from the project root.');
  process.exit(1);
}

async function main() {
  start('Express API backend', process.execPath, [path.join(root, 'backend', 'server.js')]);
  start('Vite frontend', process.execPath, [viteEntry, '--host', '127.0.0.1', '--port', frontendPort, '--strictPort'], path.join(root, 'frontend'));
  console.log(`Prompt Wars frontend: http://127.0.0.1:${frontendPort}`);
  console.log(`Prompt Wars Express API: http://127.0.0.1:${apiPort}`);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
main().catch((error) => {
  console.error(error.message);
  stop(1);
});
