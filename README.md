# ClearDay

ClearDay is a GenAI-powered winter smog and urban air-quality assistant for families and communities. It pairs a regional forecast with a household's selected needs and routines, then provides practical steps with a clear explanation of personal-exposure or shared-emissions impact.

**Chosen vertical:** family and community support during severe winter smog and urban air pollution.

## Technology

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, and Lucide icons.
- **Backend:** Node.js API gateway plus Python 3.11+ / FastAPI domain API, using Pydantic, HTTPX, and the OpenAI Python SDK.
- **Database:** MongoDB with the official asynchronous PyMongo driver.

## Project structure

```text
frontend/       React + TypeScript single-page app, Tailwind styles, Vite config
backend/        FastAPI routes, models, settings, Python dependencies
database/       Async MongoDB connection, validation, indexes, and saved-plan storage
dev.js          Starts Vite, Node, FastAPI, and ClearDay's isolated MongoDB
.env.example    Local settings template without credentials
```

## Run locally

Requirements: Node.js 20.19 or later, Python 3.11 or later, npm, and MongoDB Server (`mongod`). `npm start` launches a dedicated ClearDay MongoDB process on `127.0.0.1:27018` with its own `database/clearday-data` storage directory. It does not reuse the default MongoDB port or the existing `database/data` directory.

In PowerShell, from the project root:

```powershell
npm install
python -m venv backend/.venv
.\backend\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
Copy-Item .env.example .env
npm start
```

Open <http://127.0.0.1:5173>. The Node.js API gateway listens at port `4174`, and the FastAPI OpenAPI interface is at <http://127.0.0.1:4175/docs>. `npm start` launches Vite, the Node gateway, and FastAPI. Vite proxies `/api` calls to Node; the gateway limits request bodies and forwards API traffic to FastAPI.

ClearDay defaults to its own MongoDB server at `mongodb://127.0.0.1:27018`, database `promptwars_clearday`, with storage under `database/clearday-data`. Port `27018` and that data directory keep it separate from other local MongoDB projects. The startup script refuses to connect to a different local MongoDB port. If port `27018` is occupied, it stops with an error instead of connecting to an unknown database. To view ClearDay in Compass, add a connection to `mongodb://127.0.0.1:27018`. Set `MONGO_DATABASE` to change its database name. Configure an Atlas URI in `MONGODB_URI` only when you intentionally want a remote deployment.

### Enable GenAI

The app uses a rules-based safety fallback until an OpenAI API key is configured. Add these settings to the root `.env`:

```text
OPENAI_API_KEY=your-key
OPENAI_MODEL=gpt-5-mini
```

Restart `npm start`. The key stays in the FastAPI backend and is never sent to the browser. API use may incur charges under the account's current pricing. The backend uses the [OpenAI Responses API](https://platform.openai.com/docs/api-reference/responses).

## How it works

1. Search a city or grant browser location permission to load a regional forecast.
2. Review the modelled US AQI and PM2.5 reading, which ClearDay identifies as a forecast rather than a street-level sensor observation.
3. Select relevant household groups, routines, and home filtration or ventilation options.
4. Ask for a day plan. With a configured key, FastAPI sends that context and the forecast snapshot to OpenAI. Otherwise, the browser shows the rules-based fallback.
5. Optionally save a plan to MongoDB. The saved-plans panel allows review and early deletion.

## MongoDB data design

MongoDB validates saved documents using a strict JSON Schema validator. A TTL index deletes them 30 days after creation; a second index supports newest-first reads. Saved records include a place label, modelled AQI/PM2.5 snapshot, advice actions, a caveat, and timestamps. They do not include the original coordinates or the household/routine selections. The generated advice could still mention a selected health-related need, so saving is explicit and disclosed. See [database/README.md](database/README.md).

## Personal exposure and community emissions

- **Personal exposure:** reducing time spent in polluted outdoor air or lowering indoor particle sources may reduce what someone breathes in some situations. No clean-air or health outcome is guaranteed.
- **Shared emissions:** avoiding engine idling or replacing some solo-car trips can avoid some exhaust. The scale of any community-wide effect depends on other people and sources. ClearDay does not claim one household changes city AQI.

The assistant is instructed not to invent percentage reductions, AQI-point changes, local closures, or medical outcomes. It gives general information, not medical advice; follow local alerts, building ventilation safety, and individual care plans.

## Data and security

- City searches and coordinates are sent to Open-Meteo for the forecast. Browser location is only requested after the user chooses **Use my location**.
- When GenAI is enabled, the selected place, regional air snapshot, and chosen household/routine context are sent to OpenAI to create that plan. The Responses request sets `store: false`; review the provider's current terms before deployment.
- Only explicitly saved plans are stored in MongoDB. They expire after 30 days and can be deleted sooner. MongoDB and OpenAI credentials belong in `.env`, which Git ignores.
- FastAPI binds to localhost by default. Before public deployment, add authentication and per-user authorization for saved plans, HTTPS, deployment-specific request controls, and a reviewed privacy notice.

## Air-quality references and attribution

ClearDay uses the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), based on [Copernicus Atmosphere Monitoring Service (CAMS)](https://atmosphere.copernicus.eu/) data. Forecast resolution and accuracy vary by region, and model readings are not direct local sensor measurements. The displayed value uses the **US AQI** scale, which may differ from a country's national index. Open-Meteo/CAMS attribution appears in the air-outlook panel. Check [current API usage terms](https://open-meteo.com/en/pricing) before commercial use.

Health guidance is informed by [AirNow's particle-pollution guide](https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf) and the [WHO personal-interventions and risk-communication guidance](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication).

## License

MIT. See [LICENSE](LICENSE).
