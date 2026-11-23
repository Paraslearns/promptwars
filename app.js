(() => {
  'use strict';

  const recipes = [
    { id:'lemon-chickpeas', title:'Lemony chickpea & spinach bowls', time:15, cost:2.2, diets:['vegetarian','vegan','gluten-free','dairy-free'], tags:['hearty','bright','easy'], ingredients:['chickpeas','spinach','lemon','olive oil','garlic','rice'], amounts:['1 can chickpeas','2 handfuls spinach','½ lemon','1 tbsp olive oil','1 garlic clove','1 cup cooked rice'], steps:['Warm olive oil in a pan and soften the chopped garlic for a minute.','Add chickpeas, a pinch of salt, and a splash of water. Warm through for 5 minutes.','Fold in spinach until just wilted. Finish with lemon juice and zest.','Serve over warm rice. Add pepper and any herbs you have.'], description:'Golden chickpeas, soft greens, and a bright squeeze of lemon. Cozy without feeling heavy.' },
    { id:'tomato-beans', title:'One-pan tomato & white beans', time:15, cost:1.8, diets:['vegetarian','vegan','gluten-free','dairy-free'], tags:['hearty','easy','budget'], ingredients:['white beans','tomatoes','garlic','onion','olive oil','spinach'], amounts:['1 can white beans','1 cup chopped tomatoes','1 garlic clove','½ onion','1 tbsp olive oil','1 handful spinach'], steps:['Soften chopped onion and garlic in olive oil over medium heat.','Add tomatoes and drained beans. Season and simmer for 8 minutes.','Stir through spinach until wilted. Taste and add a little vinegar or lemon if you have it.','Enjoy as is, or serve with bread or rice.'], description:'A savory, pantry-friendly skillet that makes a satisfying dinner with very little fuss.' },
    { id:'sesame-rice', title:'Crispy sesame veggie rice', time:15, cost:2.4, diets:['vegetarian','vegan','dairy-free'], tags:['hearty','easy','use-it-up'], ingredients:['rice','eggs','frozen vegetables','soy sauce','sesame oil','garlic'], amounts:['2 cups cooked rice','2 eggs (optional)','1 cup mixed vegetables','1 tbsp soy sauce','1 tsp sesame oil','1 garlic clove'], steps:['Break up cold cooked rice with a fork. Chop garlic and set out any leftover vegetables.','Heat a little neutral oil in a pan. Scramble eggs if using, then set aside.','Stir-fry vegetables and garlic for 3–4 minutes. Add rice and let it crisp, stirring occasionally.','Season with soy sauce and sesame oil. Fold in the egg and finish with seeds or scallions.'], description:'A forgiving, quick-fry recipe made to welcome leftover rice and the last few vegetables.' },
    { id:'peanut-noodles', title:'Quick peanut & lime noodles', time:20, cost:2.7, diets:['vegetarian','vegan','dairy-free'], tags:['bright','easy'], ingredients:['noodles','peanut butter','lime','soy sauce','carrot','cucumber'], amounts:['180 g noodles','2 tbsp peanut butter','1 lime','1 tbsp soy sauce','1 carrot','½ cucumber'], steps:['Cook noodles according to their packet. Save a mug of the cooking water.','Whisk peanut butter, lime juice, soy sauce, and a few spoonfuls of noodle water until silky.','Ribbon or grate the carrot and thinly slice the cucumber.','Drain the noodles, toss with sauce, and pile on the vegetables.'], description:'Tangy, creamy noodles with crunchy vegetables and a sauce that comes together in a minute.' },
    { id:'lentil-soup', title:'Comforting tomato lentil soup', time:30, cost:1.6, diets:['vegetarian','vegan','gluten-free','dairy-free'], tags:['hearty','comfort','budget'], ingredients:['red lentils','tomatoes','onion','carrot','stock','cumin'], amounts:['¾ cup red lentils','1 cup chopped tomatoes','½ onion','1 carrot','3 cups vegetable stock','½ tsp cumin'], steps:['Dice the onion and carrot. Rinse the lentils under cool water.','Cook onion and carrot in a pot with a little oil for 5 minutes. Add cumin.','Stir in lentils, tomatoes, and stock. Simmer for 18–20 minutes until soft.','Season to taste. Blend a little for a thicker soup, if you like.'], description:'A warm, gently spiced bowl from affordable cupboard ingredients.' },
    { id:'tray-bake', title:'Golden sweet potato tray bake', time:40, cost:2.9, diets:['vegetarian','vegan','gluten-free','dairy-free'], tags:['hearty','comfort'], ingredients:['sweet potato','chickpeas','red onion','paprika','olive oil','yogurt'], amounts:['1 medium sweet potato','½ can chickpeas','½ red onion','½ tsp paprika','1 tbsp olive oil','2 tbsp yogurt (optional)'], steps:['Heat the oven to 220°C / 425°F. Dice sweet potato and red onion.','Toss with drained chickpeas, olive oil, paprika, salt, and pepper on a tray.','Roast for 28–32 minutes, turning once, until the potato is tender.','Serve with yogurt or a squeeze of lemon, if you have either.'], description:'Sweet, savory, and mostly hands-off: just the thing for a slower evening.' },
    { id:'crispy-potatoes', title:'Crispy potato & herby egg bowl', time:30, cost:2.1, diets:['vegetarian','gluten-free'], tags:['hearty','comfort'], ingredients:['potatoes','eggs','spinach','yogurt','mustard','dill'], amounts:['2 small potatoes','2 eggs','1 handful spinach','2 tbsp yogurt','½ tsp mustard','a little dill'], steps:['Cut potatoes into small cubes. Pan-fry in oil with the lid on for 12 minutes, turning now and then.','Remove the lid and cook until golden and crisp, 4–5 minutes more.','Boil or fry the eggs as you prefer. Wilt spinach in the warm pan.','Stir mustard into yogurt, spoon over the bowl, and add dill or any herbs.'], description:'A relaxed, filling plate with crunchy potatoes, greens, and a quick tangy dressing.' },
    { id:'custom-pantry', title:'Your pantry, your way', time:15, cost:2, diets:['vegetarian','vegan','gluten-free','dairy-free'], tags:['easy','use-it-up'], ingredients:[], amounts:[], steps:[], description:'A simple template to turn your ingredients into a satisfying meal.', custom:true }
  ];

  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const normalize = value => value.toLowerCase().replace(/[^a-z0-9\s-]/g,' ').replace(/\s+/g,' ').trim();
  const state = { time:15, diets:new Set(), ingredients:[], budget:'any', servings:2, current:null, storageOK:true };
  const storage = {
    read(key, fallback) { try { const value=localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { state.storageOK=false; return fallback; } },
    write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { state.storageOK=false; toast('Your browser could not save this change.'); } }
  };
  let savedMeals = storage.read('goodplate:saved', []);
  let shoppingList = storage.read('goodplate:shopping', []);
  let toastTimer;

  function toast(message) { const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2600); }
  function showDialog(title, html) { $('#dialog-title').textContent=title; $('#dialog-content').innerHTML=html; const d=$('#info-dialog'); if(!d.open) d.showModal(); }
  function updateCount() { const raw=$('#ingredients').value.split(/[\n,;]/).map(normalize).filter(Boolean); $('#ingredient-count').textContent=`${raw.length} ${raw.length===1?'ingredient':'ingredients'}`; }
  function getIngredients() { return [...new Set($('#ingredients').value.split(/[\n,;]/).map(normalize).filter(Boolean))]; }
  function getMatchScore(recipe) {
    const have=state.ingredients;
    const covered=recipe.ingredients.filter(item=>have.some(input=>input.includes(item)||item.includes(input))).length;
    const base=covered*5 + 4;
    const budgetLimit=state.budget==='low'?3:state.budget==='medium'?6:Infinity;
    return base + (recipe.cost<=budgetLimit?2:-2) + (recipe.custom?-3:0);
  }
  function matches(recipe) {
    if(state.diets.has('vegan')&&!recipe.diets.includes('vegan')) return false;
    if(state.diets.has('vegetarian')&&!recipe.diets.some(d=>d==='vegetarian'||d==='vegan')) return false;
    for(const diet of ['gluten-free','dairy-free']) if(state.diets.has(diet)&&!recipe.diets.includes(diet)) return false;
    if(recipe.custom) return true;
    if(recipe.time>state.time) return false;
    if(state.budget==='low'&&recipe.cost>3) return false;
    return true;
  }
  function findRecipe() {
    state.ingredients=getIngredients(); state.servings=Number($('#servings').value); state.budget=$('#budget').value;
    const candidates=recipes.filter(matches).map(recipe=>({recipe,score:getMatchScore(recipe)})).sort((a,b)=>b.score-a.score);
    if(!candidates.length) return recipes.at(-1);
    const bestScore=candidates[0].score; const pool=candidates.filter(item=>item.score===bestScore);
    return pool[Math.floor(Math.random()*pool.length)].recipe;
  }
  function customRecipe() {
    const incompatible = state.diets.has('vegan')
      ? /\b(chicken|beef|pork|turkey|meat|fish|seafood|shrimp|egg|eggs|milk|cheese|yogurt|butter|cream|honey)\b/i
      : state.diets.has('vegetarian')
        ? /\b(chicken|beef|pork|turkey|meat|fish|seafood|shrimp|anchov|gelatin)\b/i
        : /$a/;
    const picked=state.ingredients.filter(item=>!incompatible.test(item)).slice(0,5);
    return {...recipes.at(-1),ingredients:picked,amounts:picked.map(item=>`As much as you have: ${item}`),steps:[`Gather ${picked.join(', ')||'ingredients that fit your preferences'}. If you have a grain, bean, or leafy green that fits your preferences, add it as a base or side.`,`Warm a pan with a little oil or water. Cook anything firm first, then add softer ingredients.`,`Season with salt and pepper, plus any herbs, spices, citrus, or sauce you enjoy.`,`Taste as you go. Keep raw ingredients and prepared food separate, and cook anything that needs cooking through.`],description:`A flexible ${state.time}-minute starting point${picked.length?` using ${picked.join(', ')}`:' with ingredients compatible with your selected preferences'}. Add a grain or protein if you have one.`};
  }
  function renderRecipe(recipe) {
    state.current=recipe; const body=$('#results-body'); const title=$('#results-title');
    if(recipe.custom) recipe=customRecipe();
    title.textContent='Dinner, figured out';
    const missing=recipe.ingredients.filter(item=>!state.ingredients.some(input=>input.includes(item)||item.includes(input)));
    const isSaved=savedMeals.some(item=>item.id===recipe.id);
    const ingredientHTML=recipe.amounts.map(line=>`<li>${escapeHTML(scaleAmount(line,state.servings))}</li>`).join('');
    const stepsHTML=recipe.steps.map(step=>`<li>${escapeHTML(step)}</li>`).join('');
    body.innerHTML=`<div class="meal-summary"><div class="meal-meta"><span>◷ &nbsp;${recipe.time} min</span><span>≈ $${(recipe.cost*state.servings).toFixed(2)} total</span><span>${state.servings} ${state.servings===1?'serving':'servings'}</span></div><h3>${escapeHTML(recipe.title)}</h3><p>${escapeHTML(recipe.description)}</p><div class="meal-actions"><button class="mini-button save-meal" type="button" aria-pressed="${isSaved}">${isSaved?'♥ Saved':'♡ Save meal'}</button><button class="mini-button add-missing" type="button">＋ Add ${missing.length?'missing items':'ingredients'} to list</button></div><details class="recipe-details" open><summary>What you'll need <span>${recipe.amounts.length} items</span></summary><ul>${ingredientHTML||'<li>Use what you have and season to taste.</li>'}</ul></details><details class="recipe-details"><summary>Let's make it <span>${recipe.steps.length} steps</span></summary><ol>${stepsHTML}</ol></details><p class="recipe-note">Cost and cook time are rough estimates. Check labels for allergens and cook food thoroughly.</p></div>`;
    $('.save-meal',body).addEventListener('click',toggleSaved);
    $('.add-missing',body).addEventListener('click',()=>addToList(missing.length?missing:recipe.ingredients));
  }
  function scaleAmount(text, servings) {
    const factor=servings/2;
    return text.replace(/^(\d+(?:\.\d+)?)(?=\s|\b)/,(_,n)=>{const value=Number(n)*factor; return Number.isInteger(value)?String(value):String(Math.round(value*10)/10);});
  }
  function escapeHTML(text) { return String(text).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])); }
  function toggleSaved() {
    if(!state.current) return; const recipe=state.current; const existing=savedMeals.findIndex(item=>item.id===recipe.id);
    if(existing>=0) { savedMeals.splice(existing,1); toast('Removed from saved meals.'); }
    else { savedMeals.push({id:recipe.id,title:recipe.title,description:recipe.description}); toast('Saved for next time.'); }
    storage.write('goodplate:saved',savedMeals); if(state.current) renderRecipe(state.current);
  }
  function addToList(items) {
    const normalized=items.map(normalize).filter(Boolean); let added=0;
    normalized.forEach(item=>{if(!shoppingList.some(existing=>existing.text===item)){shoppingList.push({text:item,checked:false});added++;}});
    storage.write('goodplate:shopping',shoppingList); updateListCount(); toast(added?`Added ${added} ${added===1?'item':'items'} to your shopping list.`:'Those ingredients are already on your list.');
  }
  function updateListCount() { $('#list-count').textContent=String(shoppingList.filter(item=>!item.checked).length); }
  function openShoppingList() {
    const rows=shoppingList.map((item,index)=>`<label class="list-row"><input type="checkbox" data-index="${index}" ${item.checked?'checked':''}><span class="${item.checked?'is-checked':''}">${escapeHTML(item.text)}</span><button type="button" data-remove="${index}" class="remove-item" aria-label="Remove ${escapeHTML(item.text)}">×</button></label>`).join('');
    showDialog('Your shopping list',`<p>Things to pick up for meals you have in mind.</p>${rows?`<div class="shopping-rows">${rows}</div><button type="button" class="clear-list text-button">Clear checked items</button>`:'<p class="dialog-empty">Your list is clear. Find a meal and add its ingredients when you are ready.</p>'}`);
    $$('#dialog-content input[type=checkbox]').forEach(input=>input.addEventListener('change',()=>{shoppingList[Number(input.dataset.index)].checked=input.checked;storage.write('goodplate:shopping',shoppingList);updateListCount();input.nextElementSibling.classList.toggle('is-checked',input.checked);}));
    $$('#dialog-content [data-remove]').forEach(button=>button.addEventListener('click',()=>{shoppingList.splice(Number(button.dataset.remove),1);storage.write('goodplate:shopping',shoppingList);updateListCount();openShoppingList();}));
    const clear=$('.clear-list'); if(clear)clear.addEventListener('click',()=>{shoppingList=shoppingList.filter(item=>!item.checked);storage.write('goodplate:shopping',shoppingList);updateListCount();openShoppingList();});
  }
  function openSavedMeals() {
    const rows=savedMeals.map(item=>`<button type="button" class="saved-row" data-recipe="${escapeHTML(item.id)}"><span><b>${escapeHTML(item.title)}</b><small>${escapeHTML(item.description)}</small></span><span aria-hidden="true">↗</span></button>`).join('');
    showDialog('Meals you saved',`<p>Your saved ideas stay in this browser.</p>${rows?`<div class="saved-rows">${rows}</div>`:'<p class="dialog-empty">Nothing saved yet. Find a meal you like and tap “Save meal”.</p>'}`);
    $$('#dialog-content [data-recipe]').forEach(button=>button.addEventListener('click',()=>{const recipe=recipes.find(item=>item.id===button.dataset.recipe);if(recipe){state.ingredients=getIngredients();renderRecipe(recipe);}$('#info-dialog').close();}));
  }
  function openAbout() { showDialog('A little more about Goodplate','<h3>Built around your day</h3><p>Share ingredients, a time limit, a rough budget, and optional dietary preferences. Goodplate ranks a small library of practical recipes against those choices and highlights a good fit.</p><h3>Thoughtful by default</h3><p>It works offline after the page loads, needs no account or AI key, and keeps saved meals and list items in this browser only. Estimates are approximate and ingredients are never verified for allergens.</p><h3>For everyone at the table</h3><p>Keyboard-friendly controls, readable contrast, small-screen layouts, and a reduced-motion-aware interface help make everyday planning more comfortable.</p>'); }
  function openProfile() { showDialog('Your kitchen settings','<p>Goodplate works without an account. Your saved meals and shopping list stay in this browser and can be cleared whenever you like.</p><button class="clear-data mini-button" type="button">Clear saved meals and shopping list</button><p class="dialog-empty">This demo does not send or store your food preferences on a server.</p>'); $('.clear-data').addEventListener('click',()=>{savedMeals=[];shoppingList=[];storage.write('goodplate:saved',savedMeals);storage.write('goodplate:shopping',shoppingList);updateListCount();toast('Your saved data has been cleared.');$('#info-dialog').close();}); }

  $('#planner-form').addEventListener('submit',event=>{event.preventDefault();state.ingredients=getIngredients();const recipe=findRecipe();$('#results-card').setAttribute('aria-busy','true');renderRecipe(recipe);$('#results-card').setAttribute('aria-busy','false');});
  $('#ingredients').addEventListener('input',updateCount);
  $$('.segment').forEach(button=>button.addEventListener('click',()=>{$$('.segment').forEach(item=>{item.classList.remove('active');item.setAttribute('aria-pressed','false');});button.classList.add('active');button.setAttribute('aria-pressed','true');state.time=Number(button.dataset.time);}));
  $$('.chip').forEach(button=>button.addEventListener('click',()=>{const diet=button.dataset.diet;button.setAttribute('aria-pressed',String(!state.diets.has(diet)));if(state.diets.has(diet))state.diets.delete(diet);else state.diets.add(diet);}));
  $('#servings').addEventListener('change',()=>{if(state.current)renderRecipe(state.current);});
  $('#budget').addEventListener('change',()=>{state.budget=$('#budget').value;});
  $('#clear-form').addEventListener('click',()=>{$('#ingredients').value='';$('#budget').value='any';$('#servings').value='2';state.time=15;state.diets.clear();state.current=null;$$('.chip').forEach(button=>button.setAttribute('aria-pressed','false'));$$('.segment').forEach(button=>{const active=button.dataset.time==='15';button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});updateCount();$('#results-title').textContent='A place to start';$('#results-body').innerHTML='<div class="empty-plate" aria-hidden="true"><span class="empty-plate-center">✿</span></div><p class="empty-title">The next good meal starts here.</p><p class="empty-copy">Share a few ingredients above and I’ll find something that fits your time and budget.</p><div class="starter-hint"><span aria-hidden="true">✦</span> <span>Try <b>rice, beans, tomatoes</b> for an easy start</span></div>';});
  $('#open-list').addEventListener('click',openShoppingList);$('#open-saved').addEventListener('click',openSavedMeals);$('#profile-button').addEventListener('click',openProfile);$('#help-button').addEventListener('click',openAbout);$('#footer-about').addEventListener('click',openAbout);$('.dialog-close').addEventListener('click',()=>$('#info-dialog').close());$('.dialog-done').addEventListener('click',()=>$('#info-dialog').close());$('#info-dialog').addEventListener('click',event=>{if(event.target===$('#info-dialog'))$('#info-dialog').close();});
  const date=new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric'}).format(new Date());$('#today-label').textContent=date;updateListCount();updateCount();
})();
