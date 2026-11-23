'use strict';

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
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
const mongoPort = 27018;
const mongoUri = process.env.MONGODB_URI || `mongodb://127.0.0.1:${mongoPort}`;
process.env.MONGODB_URI = mongoUri;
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

function localMongoTarget(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('MONGODB_URI is not a valid MongoDB connection URI.');
  }
  const local = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  const port = Number(parsed.port || 27017);
  if (local && port !== mongoPort) {
    throw new Error(`Refusing to connect to local MongoDB on port ${port}. ClearDay is isolated on port ${mongoPort}; update MONGODB_URI in .env.`);
  }
  return local;
}

function portAvailable(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', (error) => error.code === 'EADDRINUSE' ? resolve(false) : reject(error));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}

function findMongod() {
  const configured = process.env.MONGOD_PATH;
  if (configured && fs.existsSync(configured)) return configured;
  if (process.platform === 'win32') {
    const installRoot = 'C:\\Program Files\\MongoDB\\Server';
    if (fs.existsSync(installRoot)) {
      const versions = fs.readdirSync(installRoot).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const version of versions) {
        const binary = path.join(installRoot, version, 'bin', 'mongod.exe');
        if (fs.existsSync(binary)) return binary;
      }
    }
  }
  return process.platform === 'win32' ? 'mongod.exe' : 'mongod';
}

function waitForMongo(child, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const check = () => {
      if (child.exitCode !== null) return resolve(false);
      const socket = net.connect(mongoPort, '127.0.0.1');
      socket.setTimeout(400);
      socket.once('connect', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() >= deadline) resolve(false);
        else setTimeout(check, 250);
      });
      socket.once('timeout', () => {
        socket.destroy();
        if (Date.now() >= deadline) resolve(false);
        else setTimeout(check, 250);
      });
    };
    check();
  });
}

async function startIsolatedMongo() {
  if (!localMongoTarget(mongoUri)) return;
  if (!await portAvailable(mongoPort)) {
    throw new Error(`Port ${mongoPort} is already in use. ClearDay will not connect to an unknown MongoDB server; stop the process using this port, then restart.`);
  }
  const dataPath = path.join(root, 'database', 'clearday-data');
  fs.mkdirSync(dataPath, { recursive: true });
  const logPath = path.join(root, 'database', 'clearday-mongod.log');
  const mongo = start('ClearDay isolated MongoDB', findMongod(), [
    '--dbpath', dataPath,
    '--port', String(mongoPort),
    '--bind_ip', '127.0.0.1',
    '--logpath', logPath,
    '--logappend',
    '--quiet',
  ]);
  if (!await waitForMongo(mongo)) {
    throw new Error(`ClearDay's private MongoDB server did not start. Check ${logPath} and confirm MongoDB Server is installed.`);
  }
}

if (!fs.existsSync(viteEntry)) {
  console.error('Frontend dependencies are missing. Run npm install from the project root.');
  process.exit(1);
}

async function main() {
  await startIsolatedMongo();
  start('FastAPI backend', python, ['-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', fastApiPort]);
  start('Node.js backend gateway', process.execPath, [path.join(root, 'backend', 'gateway.js')]);
  start('Vite frontend', process.execPath, [viteEntry, '--host', '127.0.0.1', '--port', frontendPort, '--strictPort'], path.join(root, 'frontend'));
  console.log(`ClearDay frontend: http://127.0.0.1:${frontendPort}`);
  console.log(`ClearDay Node.js gateway: http://127.0.0.1:${gatewayPort}`);
  console.log(`ClearDay FastAPI: http://127.0.0.1:${fastApiPort}/docs`);
  console.log(`ClearDay private MongoDB: mongodb://127.0.0.1:${mongoPort}`);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
main().catch((error) => {
  console.error(error.message);
  stop(1);
});
