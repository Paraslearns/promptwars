# ClearDay

ClearDay is a GenAI-powered winter smog and urban-air assistant for families and communities. It pairs a regional air-quality forecast with a household's selected needs and daily routines, then suggests practical steps and explains whether each step may affect personal exposure or shared emissions.

**Chosen vertical:** family and community support during severe winter smog and urban air pollution.

## Project structure

```text
frontend/       Responsive browser app and same-origin API proxy
backend/        Air-quality, location, GenAI, and saved-plan API
database/       MongoDB connection, schema, and saved-plan repository
dev.js          Starts frontend and backend together
.env.example    Local configuration template (no credentials)
```

## Run locally

Requirements: Node.js 20.19 or later, npm, and a running MongoDB deployment (local Community Server or Atlas).

```powershell
npm install
Copy-Item .env.example .env
npm start
```

Open <http://127.0.0.1:4173>. The app uses local MongoDB by default at `mongodb://127.0.0.1:27017`. If your MongoDB deployment uses another URI, set `MONGODB_URI` in `.env`. On first connection, ClearDay creates the `clearday` database, validates the `saved_plans` collection, and adds its indexes.

MongoDB Server is already installed in the current development environment. For a new machine, see the [official MongoDB Windows installation guide](https://www.mongodb.com/docs/manual/tutorial/install-mongodb-on-windows/) or create an Atlas deployment and follow the [official Node.js connection guide](https://www.mongodb.com/docs/drivers/node/current/connect/mongoclient/).

### Enable GenAI

The app works with a local, rules-based fallback until an OpenAI API key is configured. Put the key in the ignored root `.env` file:

```text
OPENAI_API_KEY=your-key
OPENAI_MODEL=gpt-5-mini
```

Restart `npm start` after changing `.env`. The key is read by the backend and is never included in browser code or logs. API use can incur charges under the account's current pricing. The backend uses the [OpenAI Responses API](https://platform.openai.com/docs/api-reference/responses).

## How it works

1. Enter a city or optionally grant browser geolocation. The backend looks up a regional forecast using Open-Meteo.
2. Review the current modelled US AQI and PM2.5, with a timestamp and a clear note that this is a forecast, not a roadside monitor.
3. Select household needs, routines, budget constraints, and home ventilation or filter options.
4. Choose **Make my day plan**. The backend sends the forecast plus the selected context to the OpenAI Responses API when configured. It asks for 3–5 actions, why each fits, and its direct impact. If GenAI is unavailable, the frontend renders a rules-based plan.
5. Choose **Save this plan in MongoDB for 30 days** to explicitly save the answer. The saved-plans view lets the user review and delete it sooner.

Recommendations adapt to children, older adults, people with heart or lung conditions, outdoor workers, school runs, commuting, exercise, cooking, tight budgets, and available filtration. The assistant avoids recommending outdoor exercise as an automatic alternative on polluted days.

## MongoDB data design

The app creates database `clearday` and collection `saved_plans` automatically. MongoDB's collection validator checks every inserted plan. The `saved_plans_expiry` TTL index removes plans after 30 days; a second index sorts them by save date.

A saved document contains the place label, modelled AQI and PM2.5 snapshot, forecast time, advice text, save time, and expiry time. It does **not** store coordinates or the selected household and routine checkboxes. Advice text can still refer to a health-related selection, so the save button discloses the 30-day retention and the app cautions users before saving. See [database/README.md](database/README.md) for schema and connection details.

## Personal exposure and shared emissions

- **Personal exposure:** choosing a lower-pollution time, limiting strenuous time outdoors, and reducing particles that enter or are produced in a room may reduce what someone breathes in some situations. No clean-air or health outcome is guaranteed.
- **Shared emissions:** switching off an idling vehicle or replacing some solo-car travel can avoid some exhaust. The scale of a community-wide effect depends on many people and sources. ClearDay does not claim that one household changes city AQI.

ClearDay never fabricates an AQI-point change or percentage impact. Recommendations are general information, not medical advice. Follow local official alerts, building ventilation safety, and any personal care plan from a clinician.

## Data and security

- Place search and coordinates are sent from the backend to Open-Meteo to retrieve regional forecasts. Browser location is accessed only when the user chooses **Use my location**.
- When a person requests a GenAI plan, the selected city, modelled air-quality snapshot, and selected household/routine context are sent to OpenAI. The Responses API request sets `store: false`; consult the provider's current processing and retention policies before deployment.
- Only explicitly saved plans are stored in MongoDB. Plans expire after 30 days and can be deleted in the app. MongoDB credentials belong in `.env`, which Git ignores.
- The API key stays server-side. The app uses same-origin requests, a restrictive content-security policy, input allowlists, request-size limits, and a small per-process AI request limit.
- The frontend and backend bind to localhost by default. A public deployment needs HTTPS, authentication and per-user authorization for saved plans, deployment-appropriate request controls, and a reviewed privacy notice.

## Air-quality sources and attribution

The regional forecast uses the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), based on [Copernicus Atmosphere Monitoring Service (CAMS)](https://atmosphere.copernicus.eu/) data. Model resolution and accuracy vary by region; readings are not direct local sensor observations. The displayed value is the **US AQI** scale, which may differ from a country's national index. ClearDay displays Open-Meteo/CAMS attribution in the air-outlook panel. Check the API's [current pricing and usage options](https://open-meteo.com/en/pricing) before commercial use.

Health guidance is informed by [AirNow's particle-pollution guide](https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf) and the [WHO personal-interventions and risk-communication guidance](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication).

## License

MIT. See [LICENSE](LICENSE).
