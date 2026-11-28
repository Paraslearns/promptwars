'use strict';

const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const OpenAI = require('openai');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || ((match[1] in process.env && process.env[match[1]] !== '') && !['MONGODB_URI', 'DB_NAME'].includes(match[1]))) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
}

const app = express();
const host = process.env.API_HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT || process.env.NODE_BACKEND_PORT || 4174);
const mongoUri = process.env.MONGODB_URI;
const databaseName = process.env.DB_NAME;
if (databaseName !== 'promptwars') throw new Error(`Refusing to start: DB_NAME must be "promptwars" (received ${databaseName ? JSON.stringify(databaseName) : 'unset'}).`);
if (!mongoUri) throw new Error('Refusing to start: MONGODB_URI is missing from this project configuration.');
const collectionName = process.env.MONGO_COLLECTION || 'saved_plans';
const apiKey = process.env.OPENAI_API_KEY || '';
const openAiModel = process.env.OPENAI_MODEL || 'gpt-5-mini';
const geminiApiKey = process.env.GEMINI_API_KEY || '';
const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const mongoClient = new MongoClient(mongoUri, { appName: 'PromptWars', serverSelectionTimeoutMS: 3500, maxPoolSize: 10 });
const rateLimits = new Map();
let plans;
let users;
let sessions;
let openAi;
let server;
const scrypt = promisify(crypto.scrypt);
const sessionCookie = 'clearday_session';
const sessionDays = 30;

const householdValues = new Set(['children', 'older adult', 'asthma or heart/lung condition', 'outdoor worker']);
const routineValues = new Set(['school or childcare commute', 'commute by road or transit', 'outdoor exercise', 'cooking on a gas or solid-fuel stove', 'limited budget or no air purifier']);
const homeValues = new Set(['no air cleaner; use low-cost steps', 'a portable HEPA air cleaner', 'a recirculating air conditioner or HVAC filter', 'windows that must stay open for ventilation']);
const impactValues = new Set(['Personal exposure', 'Shared emissions']);

app.disable('x-powered-by');
app.use(express.json({ limit: '32kb', strict: true }));
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function publicUser(user) {
  return { id: String(user._id), name: user.name, email: user.email, preferences: user.preferences };
}

function cookieValue(req, name) {
  const entry = (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!entry) return '';
  try { return decodeURIComponent(entry.slice(name.length + 1)); }
  catch { return ''; }
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.set('Set-Cookie', `${sessionCookie}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionDays * 86400}${secure}`);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.set('Set-Cookie', `${sessionCookie}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

async function startSession(user, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await sessions.insertOne({ tokenHash, userId: user._id, expiresAt: new Date(Date.now() + sessionDays * 86400000) });
  setSessionCookie(res, token);
  res.json({ user: publicUser(user) });
}

async function requireUser(req, _res, next) {
  try {
    ensureDatabase();
    const token = cookieValue(req, sessionCookie);
    if (!token || token.length > 100) throw new ApiError(401, 'Sign in to continue.');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const session = await sessions.findOne({ tokenHash, expiresAt: { $gt: new Date() } });
    if (!session) throw new ApiError(401, 'Your session expired. Sign in again.');
    const user = await users.findOne({ _id: session.userId });
    if (!user) throw new ApiError(401, 'Your account could not be found. Sign in again.');
    req.user = user;
    next();
  } catch (error) { next(error); }
}

function normalizedEmail(value) {
  const email = textField(value, 'Email', 3, 254).toLowerCase();
  ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email address.');
  return email;
}

function validatePreferences(input) {
  ensure(input && typeof input === 'object' && !Array.isArray(input), 'Preferences are invalid.');
  const context = input.context || {};
  const home = context.home ?? 'no air cleaner; use low-cost steps';
  ensure(homeValues.has(home), 'Home setup is invalid.');
  const place = input.place || {};
  return {
    household: listField(context.household ?? [], 'Household selection', householdValues, 4),
    routines: listField(context.routines ?? [], 'Routine selection', routineValues, 5),
    home,
    place: {
      name: textField(place.name, 'Place name', 1, 80),
      country: typeof place.country === 'string' ? place.country.slice(0, 80) : '',
      admin1: typeof place.admin1 === 'string' ? place.admin1.slice(0, 80) : '',
      latitude: numberField(place.latitude, 'Latitude', -90, 90),
      longitude: numberField(place.longitude, 'Longitude', -180, 180),
    },
  };
}

function ensure(condition, message, status = 400) {
  if (!condition) throw new ApiError(status, message);
}

function textField(value, name, min, max) {
  ensure(typeof value === 'string' && value.trim().length >= min && value.length <= max, `${name} is invalid.`);
  return value.trim();
}

function numberField(value, name, min, max, optional = false) {
  if (optional && (value === null || value === undefined)) return null;
  ensure(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max, `${name} is invalid.`);
  return value;
}

function listField(value, name, allowed, max) {
  ensure(Array.isArray(value) && value.length <= max && value.every((item) => allowed.has(item)), `${name} is invalid.`);
  return [...new Set(value)];
}

function validateAction(action) {
  ensure(action && typeof action === 'object' && !Array.isArray(action), 'Each advice action must be an object.');
  return {
    title: textField(action.title, 'Action title', 3, 120),
    do: textField(action.do, 'Action instructions', 8, 600),
    why_fit: textField(action.why_fit, 'Action rationale', 8, 400),
    direct_impact: textField(action.direct_impact, 'Action impact', 8, 400),
    impact_type: (ensure(impactValues.has(action.impact_type), 'Action impact type is invalid.'), action.impact_type),
  };
}

function validatePlan(plan) {
  ensure(plan && typeof plan === 'object' && !Array.isArray(plan), 'Plan must be an object.');
  ensure(Array.isArray(plan.actions) && plan.actions.length >= 3 && plan.actions.length <= 5, 'A plan must have three to five actions.');
  return {
    summary: textField(plan.summary, 'Plan summary', 8, 350),
    actions: plan.actions.map(validateAction),
    caveat: textField(plan.caveat, 'Plan caveat', 8, 400),
  };
}

function readAirSnapshot(air) {
  if (air === null || air === undefined) return null;
  ensure(air && typeof air === 'object' && !Array.isArray(air), 'Air snapshot is invalid.');
  const current = air.current && typeof air.current === 'object' ? air.current : {};
  const hourly = air.hourly && typeof air.hourly === 'object' ? air.hourly : {};
  const times = hourly.time ?? [];
  const aqi = hourly.us_aqi ?? [];
  const pm25 = hourly.pm2_5 ?? [];
  ensure(Array.isArray(times) && times.length <= 24 && times.every((x) => typeof x === 'string' && x.length <= 40), 'Hourly forecast is invalid.');
  ensure(Array.isArray(aqi) && aqi.length <= 24 && aqi.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1000)), 'Hourly AQI is invalid.');
  ensure(Array.isArray(pm25) && pm25.length <= 24 && pm25.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 10000)), 'Hourly PM2.5 is invalid.');
  return {
    current: {
      us_aqi: numberField(current.us_aqi, 'Current AQI', 0, 1000, true),
      pm2_5: numberField(current.pm2_5, 'Current PM2.5', 0, 10000, true),
      pm10: numberField(current.pm10, 'Current PM10', 0, 10000, true),
      time: current.time == null ? null : textField(current.time, 'Forecast time', 1, 40),
    },
    hourly: { time: times, us_aqi: aqi, pm2_5: pm25 },
    timezone: typeof air.timezone === 'string' ? air.timezone.slice(0, 80) : 'auto',
  };
}

function validateAssistantRequest(body) {
  ensure(body && typeof body === 'object' && !Array.isArray(body), 'Request body is invalid.');
  const place = body.place;
  const context = body.context;
  ensure(place && typeof place === 'object' && context && typeof context === 'object', 'Place and household context are required.');
  const home = context.home ?? 'no air cleaner; use low-cost steps';
  ensure(homeValues.has(home), 'Home setup is invalid.');
  return {
    place: {
      name: textField(place.name, 'Place name', 1, 80),
      country: typeof place.country === 'string' ? place.country.slice(0, 80) : '',
      latitude: numberField(place.latitude, 'Latitude', -90, 90),
      longitude: numberField(place.longitude, 'Longitude', -180, 180),
    },
    air: readAirSnapshot(body.air),
    context: {
      household: listField(context.household ?? [], 'Household selection', householdValues, 4),
      routines: listField(context.routines ?? [], 'Routine selection', routineValues, 5),
      home,
    },
  };
}

function safeParsePlan(output) {
  try { return validatePlan(JSON.parse(output)); }
  catch (error) {
    if (error instanceof ApiError) throw new ApiError(502, 'The AI response was missing required plan fields. Please retry; your local safety plan is ready.');
    const match = String(output).match(/\{[\s\S]*\}/);
    if (!match) throw new ApiError(502, 'The AI response was not valid JSON. Please retry; your local safety plan is ready.');
    try { return validatePlan(JSON.parse(match[0])); }
    catch { throw new ApiError(502, 'The AI response was missing required plan fields. Please retry; your local safety plan is ready.'); }
  }
}

function consumePlanRateLimit(req) {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'local';
  const current = rateLimits.get(key) || { start: now, count: 0 };
  if (now - current.start > 10 * 60 * 1000) { current.start = now; current.count = 0; }
  current.count += 1;
  rateLimits.set(key, current);
  if (rateLimits.size > 500) {
    for (const [address, record] of rateLimits) if (now - record.start > 10 * 60 * 1000) rateLimits.delete(address);
  }
  ensure(current.count <= 10, 'Please wait a few minutes before creating another plan.', 429);
}

function consumeAuthRateLimit(req) {
  const now = Date.now();
  const key = `auth:${req.ip || req.socket.remoteAddress || 'local'}`;
  const current = rateLimits.get(key) || { start: now, count: 0 };
  if (now - current.start > 15 * 60 * 1000) { current.start = now; current.count = 0; }
  current.count += 1;
  rateLimits.set(key, current);
  ensure(current.count <= 12, 'Too many sign-in attempts. Wait 15 minutes, then try again.', 429);
}

async function fetchJson(url, message, timeoutMs = 12000, options = {}) {
  try {
    let response;
    const retryGeminiOverload = url.hostname === 'generativelanguage.googleapis.com';
    for (let attempt = 0; attempt < (retryGeminiOverload ? 2 : 1); attempt += 1) {
      response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json', ...(options.headers || {}) } });
      if (!retryGeminiOverload || response.status !== 503 || attempt === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    if (!response.ok) {
      if (url.hostname === 'generativelanguage.googleapis.com') {
        if (response.status === 429) throw new ApiError(503, 'Gemini quota or rate limit reached. Check the key’s Google AI Studio project and model quota, then try again later.');
        if (response.status === 401 || response.status === 403) throw new ApiError(503, 'Gemini rejected this API key or its permissions. Check that the key is active and allowed to use the Gemini API.');
        if (response.status === 404) throw new ApiError(503, `Gemini model “${geminiModel}” is unavailable for this key. Set GEMINI_MODEL to a model enabled in Google AI Studio, then restart ClearDay.`);
        if (response.status === 400) throw new ApiError(503, 'Gemini rejected the request format. Check the model setting and try again.');
        if (response.status >= 500) throw new ApiError(503, 'Gemini is temporarily unavailable. Your local safety plan is ready; try GenAI again shortly.');
      }
      throw new Error('Upstream API error');
    }
    return await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, message);
  }
}

app.get('/api/health', (_req, res) => res.json({ database: Boolean(plans), aiConfigured: Boolean(geminiApiKey || apiKey), aiProvider: geminiApiKey ? 'Gemini' : apiKey ? 'OpenAI' : null }));

app.get('/api/auth/me', async (req, res, next) => {
  try {
    ensureDatabase();
    const token = cookieValue(req, sessionCookie);
    if (!token || token.length > 100) return res.json({ user: null });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const session = await sessions.findOne({ tokenHash, expiresAt: { $gt: new Date() } });
    if (!session) return res.json({ user: null });
    const user = await users.findOne({ _id: session.userId });
    res.json({ user: user ? publicUser(user) : null });
  } catch (error) { next(error); }
});

app.post('/api/auth/register', async (req, res, next) => {
  try {
    ensureDatabase();
    consumeAuthRateLimit(req);
    const name = textField(req.body?.name, 'Name', 2, 60);
    const email = normalizedEmail(req.body?.email);
    ensure(typeof req.body?.password === 'string' && req.body.password.length >= 10 && req.body.password.length <= 128, 'Use a password with at least 10 characters.');
    const salt = crypto.randomBytes(16);
    const passwordHash = await scrypt(req.body.password, salt, 64);
    const user = {
      name, email,
      passwordHash: passwordHash.toString('hex'), passwordSalt: salt.toString('hex'),
      preferences: {
        household: [], routines: [], home: 'no air cleaner; use low-cost steps',
        place: { name: 'Delhi', country: 'India', admin1: '', latitude: 28.6139, longitude: 77.209 },
      },
      createdAt: new Date(), updatedAt: new Date(),
    };
    const result = await users.insertOne(user);
    user._id = result.insertedId;
    res.status(201);
    await startSession(user, res);
  } catch (error) {
    if (error.code === 11000) return next(new ApiError(409, 'An account with this email already exists.'));
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    ensureDatabase();
    consumeAuthRateLimit(req);
    const email = normalizedEmail(req.body?.email);
    ensure(typeof req.body?.password === 'string' && req.body.password.length <= 128, 'Enter your password.');
    const user = await users.findOne({ email });
    if (!user) throw new ApiError(401, 'Email or password is incorrect.');
    const candidate = await scrypt(req.body.password, Buffer.from(user.passwordSalt, 'hex'), 64);
    const expected = Buffer.from(user.passwordHash, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) throw new ApiError(401, 'Email or password is incorrect.');
    await startSession(user, res);
  } catch (error) { next(error); }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    const token = cookieValue(req, sessionCookie);
    if (token && token.length <= 100 && sessions) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await sessions.deleteOne({ tokenHash });
    }
    clearSessionCookie(res);
    res.json({ loggedOut: true });
  } catch (error) { next(error); }
});

app.patch('/api/profile/preferences', requireUser, async (req, res, next) => {
  try {
    const preferences = validatePreferences(req.body);
    await users.updateOne({ _id: req.user._id }, { $set: { preferences, updatedAt: new Date() } });
    res.json({ preferences });
  } catch (error) { next(error); }
});

app.get('/api/geocode', async (req, res, next) => {
  try {
    const query = textField(req.query.q, 'Location search', 2, 80);
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.search = new URLSearchParams({ name: query, count: '8', language: 'en', format: 'json' }).toString();
    const data = await fetchJson(url, 'Location search is temporarily unavailable.', 10000);
    const results = Array.isArray(data.results) ? data.results.slice(0, 8).map((place) => ({
      name: place.name ?? null, country: place.country ?? null, admin1: place.admin1 ?? null,
      latitude: place.latitude ?? null, longitude: place.longitude ?? null,
    })) : [];
    res.json({ results });
  } catch (error) { next(error); }
});

app.get('/api/air', async (req, res, next) => {
  try {
    const latitude = Number(req.query.latitude);
    const longitude = Number(req.query.longitude);
    numberField(latitude, 'Latitude', -90, 90);
    numberField(longitude, 'Longitude', -180, 180);
    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
    url.search = new URLSearchParams({
      latitude: String(latitude), longitude: String(longitude), current: 'us_aqi,pm2_5,pm10',
      hourly: 'us_aqi,pm2_5', forecast_hours: '24', timezone: 'auto', cell_selection: 'nearest',
    }).toString();
    const data = await fetchJson(url, 'The regional air-quality forecast is temporarily unavailable.');
    res.json({
      current: data.current ?? {}, hourly: data.hourly ?? {}, timezone: data.timezone ?? 'auto',
      grid: { latitude: data.latitude ?? latitude, longitude: data.longitude ?? longitude },
      source: 'Open-Meteo / CAMS current regional model estimate',
    });
  } catch (error) { next(error); }
});

const aiInstructions = `You are ClearDay, a careful public-information assistant helping families and communities make practical choices on winter smog and urban air pollution. Tailor a short plan to the supplied regional current AQI/model forecast, household needs, routine, and home setup. The US AQI is a model estimate, not a street-level sensor; other countries use different AQI scales. If hourly values show a clearly lower-pollution window, name its local time as a forecast; otherwise do not invent a cleaner hour. Never invent pollutant values, local laws, school closures, exact exposure reductions, AQI-point changes, or health outcomes. Clearly distinguish personal exposure from emissions avoided; a single household action does not change city AQI. Above US AQI 150, advise avoiding outdoor exertion and moving activity indoors where safe. Above 300, advise staying in filtered indoor air and keeping activity low, with a heat and ventilation safety caveat. Be more cautious for sensitive groups. Never advise blocking combustion or required ventilation, or closing windows if that creates dangerous heat or indoor fumes. Do not recommend walking/cycling into polluted air as automatically safer. A HEPA cleaner is optional, not required. Return exactly 3 concise actions. Each action must include title, do, why_fit, direct_impact, and impact_type. impact_type must be exactly Personal exposure or Shared emissions. The summary and caveat must each be complete sentences. Do not diagnose or replace a clinician's care plan. Return only the required JSON object. Do not ask for names or other sensitive details.`;

const planJsonSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          do: { type: 'string' },
          why_fit: { type: 'string' },
          direct_impact: { type: 'string' },
          impact_type: { type: 'string', enum: ['Personal exposure', 'Shared emissions'] },
        },
        required: ['title', 'do', 'why_fit', 'direct_impact', 'impact_type'],
      },
    },
    caveat: { type: 'string' },
  },
  required: ['summary', 'actions', 'caveat'],
};

app.post('/api/assistant', requireUser, async (req, res, next) => {
  try {
    ensure(Boolean(apiKey || geminiApiKey), 'GenAI is not configured on this server.', 503);
    consumePlanRateLimit(req);
    const input = validateAssistantRequest(req.body);
    if (geminiApiKey) {
      const response = await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`,
        'Gemini could not create a plan. Check its API key, quota, and model settings.',
        45000,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: aiInstructions }] },
            contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: planJsonSchema, maxOutputTokens: 2048, temperature: 0.25 },
          }),
        },
      );
      const candidate = response.candidates?.[0];
      if (candidate?.finishReason === 'MAX_TOKENS') throw new ApiError(502, 'Gemini stopped before completing the plan. Please retry; your local safety plan is ready.');
      const generatedText = candidate?.content?.parts?.map((part) => part.text || '').join('') || '';
      if (!generatedText) throw new ApiError(502, `Gemini returned no plan${candidate?.finishReason ? ` (${candidate.finishReason})` : ''}. Please retry; your local safety plan is ready.`);
      return res.json(safeParsePlan(generatedText));
    }
    openAi ??= new OpenAI({ apiKey, timeout: 45000, maxRetries: 1 });
    const response = await openAi.responses.create({ model: openAiModel, instructions: aiInstructions, input: JSON.stringify(input), max_output_tokens: 1100, store: false });
    res.json(safeParsePlan(response.output_text || ''));
  } catch (error) {
    if (error instanceof ApiError) return next(error);
    if (error?.status === 429 && error?.code === 'credit_balance_exhausted') {
      return next(new ApiError(503, 'OpenAI API credits are exhausted. Add API credits in your OpenAI billing settings to use GenAI; ClearDay is showing its local plan for now.'));
    }
    if (error?.status === 401) return next(new ApiError(503, 'OpenAI rejected the API key. Check OPENAI_API_KEY in .env and restart ClearDay.'));
    if (error?.status === 429) return next(new ApiError(503, 'OpenAI rate limit reached. Wait a moment and try again.'));
    if (error?.status || error?.name === 'APIError') return next(new ApiError(502, 'The AI service could not create a plan right now.'));
    next(error);
  }
});

function ensureDatabase() {
  if (!plans) throw new ApiError(503, 'MongoDB is not connected. Start MongoDB to access saved plans.');
}

app.get('/api/plans', requireUser, async (req, res, next) => {
  try {
    ensureDatabase();
    const docs = await plans.find({ userId: req.user._id }, { projection: { city: 1, aqi: 1, pm25: 1, forecastAt: 1, summary: 1, actions: 1, caveat: 1, createdAt: 1, expiresAt: 1 } })
      .sort({ createdAt: -1 }).limit(30).toArray();
    res.json({ plans: docs.map(({ _id, ...doc }) => ({ ...doc, id: String(_id), createdAt: doc.createdAt.toISOString(), expiresAt: doc.expiresAt.toISOString() })) });
  } catch (error) { next(error); }
});

app.post('/api/plans', requireUser, async (req, res, next) => {
  try {
    ensureDatabase();
    const plan = validatePlan(req.body);
    const city = textField(req.body.city, 'City', 1, 100);
    const aqi = numberField(req.body.aqi, 'AQI', 0, 1000, true);
    const pm25 = numberField(req.body.pm25, 'PM2.5', 0, 10000, true);
    const forecastAt = req.body.forecastAt == null && req.body.forecast_at == null ? null : textField(req.body.forecastAt ?? req.body.forecast_at, 'Forecast time', 1, 40);
    const now = new Date();
    const document = { ...plan, userId: req.user._id, city, aqi, pm25, forecastAt, createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000) };
    const result = await plans.insertOne(document);
    const { _id: ignored, userId: ignoredUserId, ...savedPlan } = document;
    res.status(201).json({ plan: { ...savedPlan, id: String(result.insertedId), createdAt: now.toISOString(), expiresAt: document.expiresAt.toISOString() } });
  } catch (error) { next(error); }
});

app.delete('/api/plans/:planId', requireUser, async (req, res, next) => {
  try {
    ensureDatabase();
    ensure(/^[a-fA-F0-9]{24}$/.test(req.params.planId), 'Invalid saved-plan ID.');
    const result = await plans.deleteOne({ _id: new ObjectId(req.params.planId), userId: req.user._id });
    if (!result.deletedCount) throw new ApiError(404, 'Saved plan was not found.');
    res.json({ deleted: true });
  } catch (error) { next(error); }
});

if (process.env.NODE_ENV === 'production') {
  const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
  app.use(express.static(frontendDist));
  app.get(/.*/, (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'), (error) => error && next(error));
  });
}

app.use((req, _res, next) => next(new ApiError(404, 'Route not found.')));
app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, 'body')) {
    return res.status(400).json({ detail: 'Request body contains invalid JSON.' });
  }
  if (error?.type === 'entity.too.large') return res.status(413).json({ detail: 'Request body is too large.' });
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  if (status === 500) console.error('ClearDay API request failed:', error?.name || 'Error');
  res.status(status).json({ detail: status === 500 ? 'The request could not be completed.' : error.message });
});

async function connectMongo() {
  if (plans && users && sessions) return true;
  try {
    await mongoClient.connect();
    const database = mongoClient.db(databaseName);
    const collectionCursor = database.listCollections({ name: collectionName }, { nameOnly: true });
    const collectionExists = await collectionCursor.hasNext();
    await collectionCursor.close();
    if (!collectionExists) {
      try {
        await database.createCollection(collectionName, {
          validator: {
            $jsonSchema: {
              bsonType: 'object',
              required: ['city', 'aqi', 'pm25', 'forecastAt', 'summary', 'actions', 'caveat', 'createdAt', 'expiresAt'],
              properties: {
                city: { bsonType: 'string', minLength: 1, maxLength: 100 },
                aqi: { bsonType: ['double', 'int', 'long', 'null'], minimum: 0, maximum: 1000 },
                pm25: { bsonType: ['double', 'int', 'long', 'null'], minimum: 0, maximum: 10000 },
                forecastAt: { bsonType: ['string', 'null'], maxLength: 40 },
                summary: { bsonType: 'string', minLength: 8, maxLength: 350 },
                actions: {
                  bsonType: 'array', minItems: 3, maxItems: 5,
                  items: {
                    bsonType: 'object',
                    required: ['title', 'do', 'why_fit', 'direct_impact', 'impact_type'],
                    properties: {
                      title: { bsonType: 'string', minLength: 3, maxLength: 120 },
                      do: { bsonType: 'string', minLength: 8, maxLength: 600 },
                      why_fit: { bsonType: 'string', minLength: 8, maxLength: 400 },
                      direct_impact: { bsonType: 'string', minLength: 8, maxLength: 400 },
                      impact_type: { enum: ['Personal exposure', 'Shared emissions'] },
                    },
                  },
                },
                caveat: { bsonType: 'string', minLength: 8, maxLength: 400 },
                createdAt: { bsonType: 'date' }, expiresAt: { bsonType: 'date' },
              },
            },
          },
          validationLevel: 'strict', validationAction: 'error',
        });
      } catch (error) { if (error.code !== 48) throw error; }
    }
    const collection = database.collection(collectionName);
    await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'saved_plans_expiry' });
    await collection.createIndex({ userId: 1, createdAt: -1 }, { name: 'saved_plans_by_user' });
    const existingIndexes = await collection.indexes();
    const newest = existingIndexes.find((index) => index.name === 'saved_plans_newest');
    if (newest && JSON.stringify(newest.key) !== JSON.stringify({ createdAt: -1 })) await collection.dropIndex('saved_plans_newest');
    await collection.createIndex({ createdAt: -1 }, { name: 'saved_plans_newest' });
    plans = collection;
    const ensureCollection = async (name, options) => {
      const cursor = database.listCollections({ name }, { nameOnly: true });
      const exists = await cursor.hasNext();
      await cursor.close();
      if (exists) return database.collection(name);
      try { await database.createCollection(name, options); }
      catch (error) { if (error.code !== 48) throw error; }
      return database.collection(name);
    };
    users = await ensureCollection('users', {
      validator: { $jsonSchema: {
        bsonType: 'object', required: ['name', 'email', 'passwordHash', 'passwordSalt', 'preferences', 'createdAt', 'updatedAt'],
        properties: {
          name: { bsonType: 'string', minLength: 2, maxLength: 60 },
          email: { bsonType: 'string', minLength: 3, maxLength: 254 },
          passwordHash: { bsonType: 'string', minLength: 128, maxLength: 128 },
          passwordSalt: { bsonType: 'string', minLength: 32, maxLength: 32 },
          preferences: { bsonType: 'object' }, createdAt: { bsonType: 'date' }, updatedAt: { bsonType: 'date' },
        },
      } },
      validationLevel: 'strict', validationAction: 'error',
    });
    await users.createIndex({ email: 1 }, { unique: true, name: 'users_email_unique' });
    sessions = await ensureCollection('sessions', {
      validator: { $jsonSchema: { bsonType: 'object', required: ['tokenHash', 'userId', 'expiresAt'], properties: {
        tokenHash: { bsonType: 'string', minLength: 64, maxLength: 64 }, userId: { bsonType: 'objectId' }, expiresAt: { bsonType: 'date' },
      } } },
      validationLevel: 'strict', validationAction: 'error',
    });
    await sessions.createIndex({ tokenHash: 1 }, { unique: true, name: 'sessions_token_unique' });
    await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'sessions_expiry' });
    console.log(`Prompt Wars connected to MongoDB database "${databaseName}".`);
    return true;
  } catch (error) {
    plans = undefined;
    console.error(`MongoDB is unavailable (${error.name}); saved plans will retry in the background.`);
    setTimeout(connectMongo, 12000).unref();
    return false;
  }
}

async function shutdown() {
  if (server) server.close();
  await mongoClient.close().catch(() => {});
  process.exit(0);
}

async function startServer() {
  console.log(`Prompt Wars database: ${databaseName}`);
  await connectMongo();
  server = app.listen(port, host, () => console.log(`ClearDay Express API listening on http://${host}:${port}`));
  server.on('error', (error) => { console.error(`ClearDay API could not start: ${error.message}`); process.exitCode = 1; });
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`ClearDay API could not start: ${error.message}`);
    process.exitCode = 1;
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { app, connectMongo, databaseName };
