'use strict';

const http = require('node:http');
const { URL } = require('node:url');
const database = require('../database');

const HOST=process.env.BACKEND_HOST||'127.0.0.1';
const PORT=Number(process.env.BACKEND_PORT||4174);
const MODEL=process.env.OPENAI_MODEL||'gpt-5-mini';
const rateLimits=new Map();

function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
function numberParam(url,key,min,max){const value=Number(url.searchParams.get(key));return Number.isFinite(value)&&value>=min&&value<=max?value:null;}
async function getJSON(url){const response=await fetch(url,{signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});if(!response.ok)throw new Error(`Upstream returned ${response.status}`);return response.json();}
async function readBody(req,maxBytes=16000){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>maxBytes)throw new Error('Request is too large.');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
function checkRateLimit(req){const now=Date.now();const key=req.socket.remoteAddress||'local';const prior=rateLimits.get(key)||{count:0,start:now};if(now-prior.start>600000){prior.count=0;prior.start=now;}prior.count++;rateLimits.set(key,prior);if(rateLimits.size>500)for(const[address,entry]of rateLimits)if(now-entry.start>600000)rateLimits.delete(address);return prior.count<=10;}
function cleanPlan(body){
  if(!body||typeof body!=='object'||typeof body.advice!=='string'||!body.advice.trim()||body.advice.length>5000)return null;
  const city=typeof body.city==='string'?body.city.trim().slice(0,100):'';if(!city)return null;
  const aqi=body.aqi===null||body.aqi===undefined?null:Number(body.aqi);const pm25=body.pm25===null||body.pm25===undefined?null:Number(body.pm25);
  return{city,aqi:Number.isFinite(aqi)&&aqi>=0&&aqi<=1000?aqi:null,pm25:Number.isFinite(pm25)&&pm25>=0&&pm25<=10000?Math.round(pm25*10)/10:null,forecastAt:typeof body.forecastAt==='string'?body.forecastAt.slice(0,40):null,advice:body.advice.trim()};
}
function safeContext(body){
  if(!body||typeof body!=='object'||!body.context||typeof body.context!=='object')return null;
  const allowedHousehold=['children','older adult','asthma or heart/lung condition','outdoor worker'];
  const allowedRoutines=['school or childcare commute','commute by road or transit','outdoor exercise','cooking on a gas or solid-fuel stove','limited budget or no air purifier'];
  const cleanList=(value,allowed)=>Array.isArray(value)?value.filter(item=>typeof item==='string'&&allowed.includes(item)).slice(0,8):[];
  const homes=['no air cleaner; use low-cost steps','a portable HEPA air cleaner','a recirculating air conditioner or HVAC filter','windows that must stay open for ventilation'];
  const placeName=typeof body.place?.name==='string'?body.place.name.slice(0,80):'Unknown city';const country=typeof body.place?.country==='string'?body.place.country.slice(0,80):'';
  const current=body.air?.current||{};const aqiRaw=current.us_aqi;const pmRaw=current.pm2_5;const aqi=aqiRaw==null?NaN:Number(aqiRaw);const pm=pmRaw==null?NaN:Number(pmRaw);
  const times=Array.isArray(body.air?.hourly?.time)?body.air.hourly.time:[];const values=Array.isArray(body.air?.hourly?.us_aqi)?body.air.hourly.us_aqi:[];const particles=Array.isArray(body.air?.hourly?.pm2_5)?body.air.hourly.pm2_5:[];
  const hours=times.slice(0,24).map((time,index)=>({time:typeof time==='string'?time.slice(0,32):null,usAqi:values[index]==null?null:(Number.isFinite(Number(values[index]))?Math.round(Number(values[index])):null),pm25:particles[index]==null?null:(Number.isFinite(Number(particles[index]))?Math.round(Number(particles[index])*10)/10:null)}));
  return{place:country?`${placeName}, ${country}`:placeName,household:cleanList(body.context.household,allowedHousehold),routines:cleanList(body.context.routines,allowedRoutines),home:homes.includes(body.context.home)?body.context.home:homes[0],air:{usAqi:Number.isFinite(aqi)&&aqi>=0&&aqi<=1000?Math.round(aqi):null,pm25:Number.isFinite(pm)&&pm>=0&&pm<=10000?Math.round(pm*10)/10:null,time:typeof current.time==='string'?current.time.slice(0,40):null,hours}};
}
function instructions(){return`You are ClearDay, a careful public-information assistant helping families and communities make practical choices on winter smog and urban air pollution. Use the supplied location, current forecast snapshot, next 24 hourly forecast values, household needs and routines to tailor a short plan for today. If the hourly values show a clearly lower-pollution window, name its local time and say it is a forecast; if not, do not invent a cleaner hour. The US AQI is a model estimate, not a measured street-level sensor, and other countries use different AQI scales. Explain uncertainty and tell the reader to follow local official alerts. Do not invent pollutant values, local laws, school closure information, exact exposure reductions, AQI-point changes, or health outcomes. Clearly distinguish (1) the household's personal exposure, which a protective step may reduce, from (2) emissions avoided by a travel or energy choice, whose community-wide effect depends on scale. Do not imply one household action changes city AQI. On US AQI above 150, advise avoiding outdoor exertion and moving activity indoors where safe; above 300, advise remaining in filtered indoor air and keeping activity low, with a heat/ventilation safety caveat. For sensitive groups, be more cautious at elevated levels. Respect selected budget and home ventilation limits; never advise blocking combustion or required ventilation, or closing windows when doing so creates dangerous heat or indoor fumes. Suggest safer alternatives to outdoor exercise on severe days; do not recommend walking or cycling into polluted air as automatically safer. HEPA filtration is optional, not a requirement. Give 3 to 5 actionable items. For each item, include a clear action, why it fits this family today, and the direct impact, labelled either personal exposure or emissions. Be empathetic, concise, non-alarmist, and never diagnose or replace a clinician's care plan. Do not request names or other sensitive information. Output plain text only using this format: one-sentence summary, then numbered actions; for each action use the labels “Do”, “Why it fits”, and “Direct impact”. Finish with a short “Keep in mind” caveat.`;}
async function assistant(req,res){
  if(!process.env.OPENAI_API_KEY){send(res,503,{error:'GenAI is not configured on this server.'});return;}
  if(!checkRateLimit(req)){send(res,429,{error:'Please wait a few minutes before creating another plan.'});return;}
  try{const body=await readBody(req);const context=safeContext(body);if(!context){send(res,400,{error:'Please choose your household and routine details again.'});return;}
    const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',signal:AbortSignal.timeout(45000),headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:MODEL,instructions:instructions(),input:JSON.stringify(context),max_output_tokens:850,store:false})});
    const result=await response.json().catch(()=>({}));if(!response.ok){console.error(`OpenAI request failed with HTTP ${response.status}`);send(res,502,{error:'The AI service could not create a plan right now.'});return;}
    const advice=(result.output||[]).flatMap(item=>item.content||[]).filter(item=>item.type==='output_text').map(item=>item.text).join('\n').trim();if(!advice){send(res,502,{error:'The AI service returned an empty plan.'});return;}send(res,200,{advice,model:result.model||MODEL,summary:''});
  }catch(error){console.error(`Assistant request failed: ${error.name||'Error'}`);send(res,502,{error:'The AI service is temporarily unavailable.'});}
}
async function route(req,res){
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&url.pathname==='/api/health'){send(res,200,{database:database.isConnected(),aiConfigured:Boolean(process.env.OPENAI_API_KEY)});return;}
  if(req.method==='GET'&&url.pathname==='/api/geocode'){
    const q=(url.searchParams.get('q')||'').trim();if(q.length<2||q.length>80){send(res,400,{error:'Enter a place name between 2 and 80 characters.'});return;}
    try{const data=await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json`);send(res,200,{results:(data.results||[]).map(({name,country,admin1,latitude,longitude})=>({name,country,admin1,latitude,longitude}))});}catch{send(res,502,{error:'Location search is temporarily unavailable.'});}return;
  }
  if(req.method==='GET'&&url.pathname==='/api/air'){
    const latitude=numberParam(url,'latitude',-90,90);const longitude=numberParam(url,'longitude',-180,180);if(latitude===null||longitude===null){send(res,400,{error:'Valid coordinates are required.'});return;}
    const endpoint=new URL('https://air-quality-api.open-meteo.com/v1/air-quality');endpoint.searchParams.set('latitude',latitude);endpoint.searchParams.set('longitude',longitude);endpoint.searchParams.set('current','us_aqi,pm2_5,pm10');endpoint.searchParams.set('hourly','us_aqi,pm2_5');endpoint.searchParams.set('forecast_hours','24');endpoint.searchParams.set('timezone','auto');
    try{const data=await getJSON(endpoint);send(res,200,{current:data.current||{},hourly:data.hourly||{},timezone:data.timezone||'auto',source:'Open-Meteo / CAMS regional model forecast'});}catch{send(res,502,{error:'The regional air-quality forecast is temporarily unavailable.'});}return;
  }
  if(req.method==='POST'&&url.pathname==='/api/assistant'){await assistant(req,res);return;}
  if(req.method==='GET'&&url.pathname==='/api/plans'){
    if(!database.isConnected()){send(res,503,{error:'MongoDB is not connected. Start MongoDB to view saved plans.'});return;}
    try{send(res,200,{plans:await database.listPlans()});}catch{send(res,500,{error:'Saved plans could not be loaded.'});}return;
  }
  if(req.method==='POST'&&url.pathname==='/api/plans'){
    if(!database.isConnected()){send(res,503,{error:'MongoDB is not connected. Start MongoDB to save this plan.'});return;}
    try{const plan=cleanPlan(await readBody(req));if(!plan){send(res,400,{error:'This plan is invalid or too long to save.'});return;}send(res,201,{plan:await database.savePlan(plan)});}catch(error){send(res,error.message==='Request is too large.'?413:400,{error:error.message==='Request is too large.'?error.message:'This plan could not be saved.'});}return;
  }
  const deleteMatch=url.pathname.match(/^\/api\/plans\/([a-f\d]{24})$/i);
  if(req.method==='DELETE'&&deleteMatch){if(!database.isConnected()){send(res,503,{error:'MongoDB is not connected.'});return;}try{const deleted=await database.deletePlan(deleteMatch[1]);send(res,deleted?200:404,{deleted});}catch{send(res,500,{error:'This plan could not be deleted.'});}return;}
  if(req.method!=='GET'&&req.method!=='HEAD'){send(res,405,{error:'Method not allowed.'});return;}
  send(res,404,{error:'API route not found.'});
}
const server=http.createServer((req,res)=>{route(req,res).catch(()=>send(res,500,{error:'Something went wrong. Please try again.'}));});
server.listen(PORT,HOST,()=>console.log(`ClearDay backend listening on http://${HOST}:${PORT}`));
database.connect().catch(()=>{});
server.on('close',()=>database.close());
process.on('SIGINT',()=>server.close(()=>process.exit(0)));process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
