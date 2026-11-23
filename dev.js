'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = __dirname;
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1] in process.env) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
}

const virtualEnvPython = process.platform === 'win32'
  ? path.join(root, 'backend', '.venv', 'Scripts', 'python.exe')
  : path.join(root, 'backend', '.venv', 'bin', 'python');
const python = fs.existsSync(virtualEnvPython) ? virtualEnvPython : (process.env.PYTHON || 'python');
const viteEntry = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const fastApiPort = process.env.FASTAPI_PORT || '4175';
const gatewayPort = process.env.NODE_BACKEND_PORT || '4174';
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
      console.error(`${label} stopped (${signal || code}); shutting down ClearDay.`);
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

start('FastAPI backend', python, ['-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', fastApiPort]);
start('Node.js backend gateway', process.execPath, [path.join(root, 'backend', 'gateway.js')]);
start('Vite frontend', process.execPath, [viteEntry, '--host', '127.0.0.1', '--port', frontendPort, '--strictPort'], path.join(root, 'frontend'));
console.log(`ClearDay frontend: http://127.0.0.1:${frontendPort}`);
console.log(`ClearDay Node.js gateway: http://127.0.0.1:${gatewayPort}`);
console.log(`ClearDay FastAPI: http://127.0.0.1:${fastApiPort}/docs`);
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
