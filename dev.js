'use strict';

const fs=require('node:fs');const path=require('node:path');const {spawn}=require('node:child_process');
const root=__dirname;const envFile=path.join(root,'.env');
if(fs.existsSync(envFile))for(const line of fs.readFileSync(envFile,'utf8').split(/\r?\n/)){const match=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);if(!match||match[1] in process.env)continue;let value=match[2];if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);process.env[match[1]]=value;}
const tasks=[['backend','backend/server.js'],['frontend','frontend/server.js']];const children=[];let stopping=false;
for(const[name,file]of tasks){const child=spawn(process.execPath,[path.join(root,file)],{cwd:root,env:process.env,stdio:'inherit',windowsHide:true});children.push(child);child.on('error',error=>{console.error(`${name} could not start: ${error.message}`);stop(1);});child.on('exit',(code,signal)=>{if(!stopping){console.error(`${name} stopped (${signal||code}); shutting down ClearDay.`);stop(code||1);}});}
function stop(code=0){if(stopping)return;stopping=true;for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');setTimeout(()=>process.exit(code),400).unref();}
process.on('SIGINT',()=>stop(0));process.on('SIGTERM',()=>stop(0));
