# ClearDay

ClearDay is a GenAI-powered winter smog and urban air-quality assistant for families and communities. It pairs a regional forecast with selected household needs and routines, then suggests practical steps and explains their likely personal-exposure or shared-emissions impact.

**Chosen vertical:** family and community support during severe winter smog and urban air pollution.

## Technology

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, and Lucide icons.
- **Backend:** Node.js 20.19+ and Express 5, with input validation, rate limits, OpenAI's Node SDK, and native `fetch` for Open-Meteo.
- **Database:** MongoDB using the official Node.js driver.

## Project structure

```text
frontend/       React + TypeScript single-page app, Tailwind styles, Vite config
backend/        Express API, OpenAI integration, input validation
database/       Prompt Wars MongoDB documentation and local data (ignored by Git)
dev.js          Starts Express and Vite for local development
.env.example    Local settings template without credentials
```

## Run locally

Requirements: Node.js 20.19 or later, npm, and MongoDB reachable using the URI in `.env`. From the project root:

```powershell
npm install
Copy-Item .env.example .env
npm start
```

Open <http://127.0.0.1:5173>. Vite serves the frontend and proxies `/api` to the Express API at <http://127.0.0.1:4174>. MongoDB must already be running and reachable at `MONGODB_URI`; local development defaults to `mongodb://127.0.0.1:27017/`.

Prompt Wars reads `MONGODB_URI` and `DB_NAME` from the project root `.env`, explicitly selects `promptwars`, and stops unless `DB_NAME=promptwars`. Local database files and credentials are excluded from Git. See [database/README.md](database/README.md).

For production, configure an externally reachable MongoDB URI and provider API keys as deployment environment variables. A `127.0.0.1` MongoDB URI only points back to the developer's own machine and will not work from a hosted service. Never publish `.env` or database files.

### Deploy as a Node service

Build with `npm run build` and start with `node backend/server.js`. In production, Express serves the compiled frontend and API from the same origin and listens on the platform-provided `PORT`. Configure `NODE_ENV=production`, `DB_NAME=promptwars`, a hosted `MONGODB_URI`, and at least one GenAI key (`GEMINI_API_KEY` or `OPENAI_API_KEY`) in the hosting dashboard. Do not use the local `127.0.0.1` MongoDB URI in a hosted service.

### Enable GenAI

ClearDay uses a rules-based safety fallback until an OpenAI API key is configured.

1. Create a secret API key in the [OpenAI API keys page](https://platform.openai.com/api-keys). The secret is shown when created, so save it securely.
2. In the project root, copy `.env.example` to `.env` if you have not already:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Open the root `.env` file and replace the empty `OPENAI_API_KEY=` value with your key. Keep the key on this line, with no quotes:

```text
OPENAI_API_KEY=your-secret-key
OPENAI_MODEL=gpt-5-mini
```

4. Restart ClearDay with `npm start`. Confirm `aiConfigured` is `true` at <http://127.0.0.1:4174/api/health>.

The key stays on the Express server and is never sent to the browser. Never paste it into the frontend or commit `.env`. API usage can incur charges. ClearDay uses the [OpenAI Responses API](https://platform.openai.com/docs/api-reference/responses).

### Optional: use Gemini's free tier

Alternatively, create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey), then set `GEMINI_API_KEY=your-key` in the root `.env`. ClearDay prefers Gemini when that setting is present; otherwise it uses OpenAI. The default model is `gemini-3.5-flash-lite` and can be changed with `GEMINI_MODEL`. Google's free-tier eligibility, model access, and rate limits vary; see [current Gemini API pricing and limits](https://ai.google.dev/gemini-api/docs/pricing). On the free tier, Google states prompts and responses may be used to improve its products, so avoid entering sensitive personal details.

## How it works

1. Create an account or sign in. ClearDay keeps a password hash, email, display name, and opaque session records in MongoDB; it never stores a plain-text password.
2. Search for a city or grant browser location permission to load a regional forecast.
3. Review current modelled US AQI and PM2.5 for the selected city or chosen device location. ClearDay sends that location’s coordinates to Open-Meteo, selects the nearest model grid, and rechecks every 15 minutes while signed in. It is a current regional model estimate, not a live roadside sensor reading; upstream model data may update less often.
4. Select household groups, routines, and home ventilation options. These preferences and the selected location are saved to the signed-in user's profile and loaded on the next visit.
5. Request a day plan. Express uses Gemini when `GEMINI_API_KEY` is configured, otherwise OpenAI when `OPENAI_API_KEY` is configured. If neither provider is available, ClearDay uses a rules-based local fallback and reports provider errors in the interface.
6. Optionally save the plan to MongoDB. Saved plans can be reviewed and deleted by that account only, and expire after 30 days.

## MongoDB data design

The backend creates `promptwars.users`, `promptwars.sessions`, and `promptwars.saved_plans`. User email addresses have a unique index. Passwords are salted and hashed with Node's scrypt implementation. Sessions contain only a hash of a random token, expire after 30 days, and are delivered in an HttpOnly, SameSite=Lax cookie. User profiles store a display name, email, household selections, routines, home setup, and preferred forecast location. Saved plans include the owning user's ID, have a TTL index for 30-day expiration, and are only returned to that user. Saved advice could mention selected household needs, so the app discloses this. See [database/README.md](database/README.md).

## Personal exposure and community emissions

- **Personal exposure:** reducing time spent in polluted outdoor air or lowering indoor particle sources may reduce what someone breathes in some situations. No clean-air or health outcome is guaranteed.
- **Shared emissions:** avoiding engine idling or replacing some solo-car trips can avoid some exhaust. The scale of any community-wide effect depends on other people and sources. ClearDay does not claim one household changes city AQI.

The assistant is instructed not to invent percentage reductions, AQI-point changes, local closures, or medical outcomes. It gives general information, not medical advice; follow local alerts, building ventilation safety, and individual care plans.

## Data and security

- City searches and coordinates are sent to Open-Meteo for forecasts. Browser location is requested only when the user chooses **Use my location**.
- When GenAI is enabled, the selected place, regional air snapshot, and chosen household/routine context are sent to the configured provider (Gemini takes priority over OpenAI). OpenAI Responses requests set `store: false`; check each provider's current terms before deployment.
- Only account and preference data needed for personalization, session hashes, and explicitly saved plans are stored in MongoDB. Sessions and plans expire after 30 days. MongoDB and AI provider credentials belong in `.env`, which Git ignores.
- Passwords use salted scrypt hashes and the login routes have rate limits. Before public deployment, add verified email and account recovery, enforce HTTPS and production cookie settings, review privacy and retention requirements, and deploy behind monitored infrastructure.

## Air-quality references and attribution

ClearDay requests current conditions and hourly outlooks from the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), based on [Copernicus Atmosphere Monitoring Service (CAMS)](https://atmosphere.copernicus.eu/) data. The API's current fields use current model data, and selected coordinates are mapped to the nearest available model grid. Resolution and accuracy vary by region; values are not station observations. The displayed value uses the **US AQI** scale, which may differ from a country's national index. Open-Meteo/CAMS attribution appears in the air-outlook panel. Check [current API usage terms](https://open-meteo.com/en/pricing) before commercial use.

Health guidance is informed by [AirNow's particle-pollution guide](https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf) and the [WHO personal-interventions and risk-communication guidance](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication).

## License

MIT. See [LICENSE](LICENSE).
