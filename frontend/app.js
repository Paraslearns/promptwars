(() => {
  'use strict';

  const state = { place: {name:'Delhi', country:'India', latitude:28.6139, longitude:77.209}, air:null, lastAdvice:'', dbAvailable:false };
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  let toastTimer;

  async function requestJSON(url, options) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }
  function toast(message) { const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),3000); }
  function classifyAQI(value) {
    if (value===null||!Number.isFinite(value)) return {label:'No reading',level:'unknown',action:'Check local alerts'};
    if(value<=50)return{label:'Good',level:'good',action:'Usual outdoor plans'};
    if(value<=100)return{label:'Moderate',level:'moderate',action:'Sensitive people take care'};
    if(value<=150)return{label:'Sensitive groups: higher risk',level:'sensitive',action:'Reduce prolonged exertion'};
    if(value<=200)return{label:'Unhealthy',level:'unhealthy',action:'Move exercise indoors'};
    if(value<=300)return{label:'Very unhealthy',level:'very-unhealthy',action:'Avoid outdoor exertion'};
    return{label:'Hazardous',level:'hazardous',action:'Stay in filtered indoor air'};
  }
  function setReading(message, busy=false, level='unknown') {
    const box=$('#air-reading'); box.setAttribute('aria-busy',String(busy)); box.dataset.level=level;
    box.innerHTML=`<span class="reading-dot"></span><span>${escapeHTML(message)}</span>`;
  }
  function escapeHTML(value) { return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function numericOrNull(value) { return value===null||value===undefined||value===''?null:(Number.isFinite(Number(value))?Number(value):null); }
  function formatTime(iso, timezone) {
    if(!iso) return 'Time unavailable';
    try { return new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit',timeZone:timezone||undefined}).format(new Date(iso)); } catch { return new Date(iso).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}); }
  }
  function updateReading(data) {
    state.air=data; const aqi=numericOrNull(data.current?.us_aqi); const pm=numericOrNull(data.current?.pm2_5); const band=classifyAQI(aqi);
    const parts=[]; if(Number.isFinite(aqi))parts.push(`US AQI ${Math.round(aqi)} · ${band.label}`); if(Number.isFinite(pm))parts.push(`PM2.5 ${pm.toFixed(1)} µg/m³`);
    setReading(parts.join('  /  ')||'Regional reading unavailable',false,band.level);
    $('#data-disclaimer').textContent=`Regional model estimate at ${formatTime(data.current?.time,data.timezone)} local time · Source: Open-Meteo / CAMS. Not a roadside sensor; follow local official alerts. Readings vary by street.`;
  }
  async function fetchAirForPlace(place) {
    state.place=place; $('#location-name').textContent=`${place.name}${place.admin1?`, ${place.admin1}`:''}, ${place.country||''}`;
    $('#city-input').value=place.name; setReading('Checking regional forecast…',true);
    try { updateReading(await requestJSON(`/api/air?latitude=${encodeURIComponent(place.latitude)}&longitude=${encodeURIComponent(place.longitude)}`)); }
    catch(error) { state.air=null; setReading('Forecast unavailable · use local alerts',false); $('#data-disclaimer').textContent='Could not load a regional forecast. ClearDay can still make a general plan; check your local official air-quality service.'; toast(error.message); }
  }
  async function findPlace(name) {
    const data=await requestJSON(`/api/geocode?q=${encodeURIComponent(name)}`);
    if(!Array.isArray(data.results)||!data.results.length) throw new Error('No matching place found. Try a nearby city or spell the name differently.');
    const exact=data.results.find(item=>item.name.toLowerCase()===name.trim().toLowerCase());
    return exact||data.results[0];
  }
  function getContext() {
    return {
      household:$$('input[name="household"]:checked').map(item=>item.value),
      routines:$$('input[name="routine"]:checked').map(item=>item.value),
      home:$('#home-setup').value
    };
  }
  function localPlan(context) {
    const aqi=numericOrNull(state.air?.current?.us_aqi); const band=classifyAQI(aqi); const high=aqi!==null&&aqi>100; const severe=aqi!==null&&aqi>150;
    const sensitive=context.household.length>0;
    const actions=[];
    if(high) actions.push({title:severe?'Bring outdoor activity indoors':'Choose a gentler outdoor window',body:severe?'Skip outdoor exercise today. Move play, sports, and exercise inside; shorten essential trips, and check the forecast again later.':'For children and people with heart or lung conditions, keep outdoor activity shorter and easier. Check the hourly outlook before a longer trip.',impact:'Less time breathing polluted outdoor air can reduce personal exposure. This does not change the citywide reading.'});
    else actions.push({title:'Plan outdoor time around the outlook',body:'Use the hourly forecast before school, exercise, or a longer commute. Keep a flexible indoor option if the air worsens.',impact:'Choosing a cleaner time can reduce exposure during that activity; forecasts can shift, so recheck before you leave.'});
    actions.push({title:'Protect one room at home',body:context.home.includes('HEPA')?'Run the correctly sized HEPA cleaner in the room where your family spends the most time; close outside-facing windows while particle pollution is high.':'If practical, close outside-facing windows while particle pollution is high. A correctly sized HEPA cleaner can help, but low-cost steps like avoiding indoor smoke still matter.',impact:'Reducing particles that enter and are produced indoors can improve the air your household breathes in that space.'});
    if(context.routines.includes('school or childcare commute')) actions.push({title:'Make the school run lower-exposure',body:high?'Ask whether outdoor pickup or play can move indoors. If walking is necessary, choose quieter side streets where practical, keep the trip brief, and follow school air-quality notices.':'Choose a route away from busy traffic when practical, avoid idling at pickup, and check school air-quality notices.',impact:'A route away from tailpipes may reduce near-road exposure. Turning off an idling vehicle avoids unnecessary exhaust, though one car will not change neighborhood AQI.'});
    else if(context.routines.includes('commute by road or transit')) actions.push({title:'Make the commute a little cleaner',body:high?'Keep the trip efficient, avoid standing beside idling traffic, and consider a lower-traffic route or transit if practical. Avoid adding an outdoor walk solely to replace a ride on a high-pollution day.':'Consider transit, a shared ride, or a lower-traffic walking route when it fits your trip.',impact:'Replacing solo car distance can lower your trip’s tailpipe emissions; choosing a quieter route can reduce exposure near traffic. Neither is a measured AQI reduction.'});
    else actions.push({title:'Skip the idling, if a car trip is part of today',body:'Combine errands or switch off the engine during a wait when it is safe to do so.',impact:'Less idling means less avoidable exhaust around homes and pavements. The neighborhood-wide effect depends on many sources and people.'});
    if(context.routines.includes('cooking on a gas or solid-fuel stove')) actions.push({title:'Clear cooking smoke at the source',body:'Use an exhaust hood vented outdoors if you have one. Otherwise open a window briefly when outdoor air is better, and avoid candles or incense near cooking.',impact:'Source control can reduce smoke and cooking pollutants indoors, lowering what the household breathes.'});
    if(context.routines.includes('limited budget or no air purifier')) actions.push({title:'A no-purchase step for today',body:'Keep windows closed during a high-particle period if your home stays safely ventilated and comfortable. Avoid smoking, incense, and candles indoors. Do not block required ventilation or combustion vents.',impact:'These steps reduce some particles made indoors without buying equipment. They cannot filter pollution that has already entered.'});
    if(sensitive) actions.unshift({title:'Give sensitive family members first choice',body:'Children and people with heart or lung conditions may need more caution on polluted days. Let them choose a lower-exertion indoor activity and follow their clinician’s existing action plan.',impact:'Reducing strenuous time in polluted air can lower exposure. This is general guidance, not a substitute for individual medical advice.'});
    const opening=aqi===null?'No current regional reading is available, so this is a general practical plan.':high?`The regional model is ${band.label.toLowerCase()} right now. Here are practical steps for your household.`:'The regional reading is lower right now, but air quality varies by street and can change. Here are practical steps for your household.';
    return {band,actions:actions.slice(0,5),opening};
  }
  function renderLocalPlan(plan, label='Practical plan') {
    $('#plan-title').textContent='Your thoughtful next steps';
    const cards=plan.actions.map((action,index)=>`<article class="action-card"><div class="action-index">${String(index+1).padStart(2,'0')}</div><div><h3>${escapeHTML(action.title)}</h3><p>${escapeHTML(action.body)}</p><div class="why-row"><span class="impact-chip">WHY IT HELPS</span><p>${escapeHTML(action.impact)}</p></div></div></article>`).join('');
    state.lastAdvice=`${plan.opening}\n\n${plan.actions.map((action,index)=>`${index+1}. ${action.title}\nDo: ${action.body}\nDirect impact: ${action.impact}`).join('\n\n')}`;
    $('#plan-content').innerHTML=`<p class="plan-intro">${escapeHTML(plan.opening)}</p><div class="action-list">${cards}</div><div class="plan-caveat">These are general exposure-reduction ideas, not medical advice. Follow local emergency alerts and any care plan from your clinician.</div>`;
    addSaveButton();
    setAIStatus(label);
  }
  function setAIStatus(message) { $('#ai-status').innerHTML=`<span class="status-dot"></span><span>${escapeHTML(message)}</span>`; }
  async function generatePlan(event) {
    if(event)event.preventDefault();
    const context=getContext(); const planFallback=localPlan(context); const button=$('#make-plan'); const card=$('.plan-card');
    button.disabled=true;button.classList.add('loading');card.setAttribute('aria-busy','true');setAIStatus('Putting your local outlook and routine together…');
    try {
      const reply=await requestJSON('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({place:state.place,air:state.air,context})});
      if(typeof reply.advice!=='string'||!reply.advice.trim())throw new Error('The assistant returned an empty plan.');
      $('#plan-title').textContent='Your thoughtful next steps';
      $('#plan-content').innerHTML=`<div class="ai-badge"><span>✳</span> PERSONALIZED WITH GENAI</div><p class="plan-intro">${escapeHTML(reply.summary||planFallback.opening)}</p><div class="assistant-answer">${escapeHTML(reply.advice)}</div><div class="plan-caveat">General information, not medical advice. The reading is a regional forecast estimate. Follow local official alerts and any care plan from your clinician.</div>`;
      state.lastAdvice=`${reply.summary||planFallback.opening}\n\n${reply.advice}`;addSaveButton();
      setAIStatus(`Generated with ${reply.model||'AI'} · your selected context was sent to OpenAI for this plan`);
    } catch(error) {
      renderLocalPlan(planFallback,'Local safety plan · GenAI is not configured or unavailable');
      toast(error.message.includes('not configured')?'Local plan ready. Add an OpenAI API key to enable GenAI.':'Local plan ready. GenAI could not connect, so no step is lost.');
    } finally {button.disabled=false;button.classList.remove('loading');card.setAttribute('aria-busy','false');}
  }
  function addSaveButton(){const button=document.createElement('button');button.type='button';button.id='save-plan';button.className='save-plan-button';button.textContent='Save this plan in MongoDB for 30 days';$('#plan-content').append(button);}
  async function saveCurrentPlan(){if(!state.lastAdvice){toast('Create a plan first.');return;}const button=$('#save-plan');if(button)button.disabled=true;const current=state.air?.current||{};try{await requestJSON('/api/plans',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:`${state.place.name}${state.place.country?`, ${state.place.country}`:''}`,aqi:numericOrNull(current.us_aqi),pm25:numericOrNull(current.pm2_5),forecastAt:current.time||null,advice:state.lastAdvice})});toast('Plan saved in MongoDB for 30 days.');}catch(error){toast(error.message);}finally{if(button)button.disabled=false;}}
  function showDialog(title,content) { $('#dialog-title').textContent=title;$('#dialog-copy').innerHTML=content;if(!$('#info-dialog').open)$('#info-dialog').showModal(); }
  async function openSavedPlans(){try{const data=await requestJSON('/api/plans');const rows=(data.plans||[]).map(plan=>`<article class="saved-plan-row"><div><b>${escapeHTML(plan.city)} · AQI ${plan.aqi===null?'—':escapeHTML(plan.aqi)}</b><small>Saved ${escapeHTML(new Date(plan.savedAt).toLocaleString())} · expires ${escapeHTML(new Date(plan.expiresAt).toLocaleDateString())}</small></div><div class="saved-plan-actions"><button type="button" data-view="${escapeHTML(plan.id)}">View</button><button type="button" data-delete="${escapeHTML(plan.id)}">Delete</button></div></article>`).join('');showDialog('Saved plans',rows?`<p>Plans are stored in MongoDB for 30 days. Only plans you explicitly save appear here.</p><div class="saved-plans">${rows}</div>`:'<p>No saved plans yet. Create a plan and save it when you are ready.</p>');$('#dialog-copy').querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{const plan=(data.plans||[]).find(item=>item.id===button.dataset.view);if(plan){$('#dialog-title').textContent=plan.city+' · saved plan';$('#dialog-copy').innerHTML=`<p>Saved ${escapeHTML(new Date(plan.savedAt).toLocaleString())} · expires ${escapeHTML(new Date(plan.expiresAt).toLocaleDateString())}</p><pre class="saved-advice">${escapeHTML(plan.advice)}</pre><button type="button" class="save-plan-button" id="delete-open-plan">Delete this saved plan</button>`;$('#delete-open-plan').addEventListener('click',()=>deleteSavedPlan(plan.id));}}));$('#dialog-copy').querySelectorAll('[data-delete]').forEach(button=>button.addEventListener('click',()=>deleteSavedPlan(button.dataset.delete)));}catch(error){toast(error.message);}}
  async function deleteSavedPlan(id){try{await requestJSON(`/api/plans/${encodeURIComponent(id)}`,{method:'DELETE'});toast('Saved plan deleted.');await openSavedPlans();}catch(error){toast(error.message);}}
  async function checkDatabase(){try{const health=await requestJSON('/api/health');state.dbAvailable=Boolean(health.database);$('#db-status').textContent=state.dbAvailable?'MongoDB ready · saved plans enabled':'MongoDB offline · saved plans unavailable';$('#db-dot').classList.toggle('db-offline',!state.dbAvailable);}catch{$('#db-status').textContent='MongoDB status unavailable';$('#db-dot').classList.add('db-offline');}}
  function openAbout() {
    showDialog('A practical guide for hazy days','<h3>What ClearDay does</h3><p>It combines a regional Open-Meteo/CAMS air-quality model estimate with your selected household and routine to suggest practical exposure-reduction steps. The model is not a roadside sensor; local conditions vary.</p><h3>GenAI and your information</h3><p>When configured, the server sends your selected city, modelled air-quality snapshot, and chosen household and routine context to the OpenAI Responses API to create your plan. This app does not save that profile. If GenAI is unavailable, a rules-based local plan is shown instead. Never include names, medical records, or other sensitive personal details.</p><h3>Saved plans</h3><p>Only plans you explicitly save are stored in MongoDB. They automatically expire after 30 days and can be deleted sooner. A saved answer may mention a health-related selection, so save only if you are comfortable retaining it.</p><h3>Use with care</h3><p>Advice is general and cannot diagnose or replace medical guidance. Follow official local alerts, clinician instructions, and building ventilation safety requirements.</p>');
  }
  function openSources() {
    showDialog('Sources & how this works','<h3>Air-quality outlook</h3><p>Regional model forecast from <a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">Open-Meteo Air Quality API</a>, based on <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">Copernicus Atmosphere Monitoring Service (CAMS)</a>. It is a forecast, not a sensor observation. ClearDay labels the US AQI scale to avoid confusing it with another country’s national index.</p><h3>Exposure guidance</h3><p>Read <a href="https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf" target="_blank" rel="noreferrer">AirNow’s particle-pollution guide</a> and the <a href="https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication" target="_blank" rel="noreferrer">WHO guidance on personal interventions and risk communication</a>.</p><h3>Impact, plainly stated</h3><p>Actions can reduce a person’s exposure or avoid some household/vehicle emissions. ClearDay does not estimate how many micrograms or AQI points an individual choice saves. Neighborhood air changes through cumulative action and larger sources.</p><p>See the project README for attribution and limitations.</p>');
  }
  $('#location-form').addEventListener('submit',async event=>{event.preventDefault();const value=$('#city-input').value.trim();if(!value){toast('Enter a city or place name.');return;}const button=$('.location-button');button.disabled=true;try{await fetchAirForPlace(await findPlace(value));}catch(error){toast(error.message);}finally{button.disabled=false;}});
  $('#use-location').addEventListener('click',()=>{
    if(!navigator.geolocation){toast('Your browser does not offer location access. Search by city instead.');return;}
    const button=$('#use-location');button.disabled=true;button.textContent='Finding your area…';
    navigator.geolocation.getCurrentPosition(async position=>{try{const point={name:'Your area',country:'',latitude:position.coords.latitude,longitude:position.coords.longitude};await fetchAirForPlace(point);}catch(error){toast(error.message);}finally{button.disabled=false;button.innerHTML='<span aria-hidden="true">◎</span> Use my location';}},error=>{const message=error.code===1?'Location permission was not granted. Search by city instead.':'Could not read your location. Search by city instead.';toast(message);button.disabled=false;button.innerHTML='<span aria-hidden="true">◎</span> Use my location';},{timeout:10000,maximumAge:600000});
  });
  $('#plan-form').addEventListener('submit',generatePlan);$('#starter-plan').addEventListener('click',generatePlan);$('#plan-content').addEventListener('click',event=>{if(event.target.closest('#save-plan'))saveCurrentPlan();});$('#open-saved').addEventListener('click',openSavedPlans);$('#about-button').addEventListener('click',openAbout);$('#sources-button').addEventListener('click',openSources);$('#dialog-close').addEventListener('click',()=>$('#info-dialog').close());$('#dialog-ok').addEventListener('click',()=>$('#info-dialog').close());$('#info-dialog').addEventListener('click',event=>{if(event.target===$('#info-dialog'))$('#info-dialog').close();});
  $('#today-date').textContent=new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric'}).format(new Date());
  checkDatabase();setInterval(()=>{if(!state.dbAvailable)checkDatabase();},12000);
  fetchAirForPlace(state.place);
})();
