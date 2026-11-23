'use strict';

const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');

const HOST=process.env.FRONTEND_HOST||'127.0.0.1';const PORT=Number(process.env.FRONTEND_PORT||4173);const BACKEND_PORT=Number(process.env.BACKEND_PORT||4174);
const ROOT=__dirname;const files={'/':'index.html','/index.html':'index.html','/styles.css':'styles.css','/app.js':'app.js'};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
function proxy(req,res){const upstream=http.request({hostname:'127.0.0.1',port:BACKEND_PORT,path:req.url,method:req.method,headers:{'content-type':req.headers['content-type']||'',accept:req.headers.accept||'application/json'}},remote=>{res.writeHead(remote.statusCode||502,{'Content-Type':remote.headers['content-type']||'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});remote.pipe(res);});upstream.on('error',()=>{if(!res.headersSent){res.writeHead(502,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({error:'ClearDay backend is not available. Start the project from its root folder.'}));}});req.pipe(upstream);}
function route(req,res){const url=new URL(req.url,'http://localhost');if(url.pathname==='/api'||url.pathname.startsWith('/api/')){proxy(req,res);return;}if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end('Method not allowed');return;}const file=files[url.pathname];if(!file){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Not found');return;}fs.readFile(path.join(ROOT,file),(error,contents)=>{if(error){res.writeHead(500);res.end('Unable to load the frontend.');return;}res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"});res.end(req.method==='HEAD'?undefined:contents);});}
const server=http.createServer((req,res)=>{try{route(req,res);}catch{res.writeHead(500);res.end('Something went wrong.');}});
server.listen(PORT,HOST,()=>console.log(`ClearDay frontend listening on http://${HOST}:${PORT}`));
process.on('SIGINT',()=>server.close(()=>process.exit(0)));process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
