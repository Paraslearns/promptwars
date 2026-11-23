# ClearDay

ClearDay is a GenAI-powered winter smog and urban-air assistant for families and communities. It turns a regional air-quality forecast plus a household's selected needs and routines into practical daily steps for reducing personal exposure and avoiding some local emissions.

**Chosen vertical:** family and community support during severe winter smog and urban air pollution.

## How it works

1. Enter a city or use the browser's optional location permission. The server geocodes city searches and retrieves an hourly air-quality forecast for the selected coordinates.
2. Review the regional, modelled US AQI and PM2.5 reading. ClearDay labels it as a forecast, not a street-level sensor observation, and notes that readings vary within a city.
3. Select relevant household groups, daily routines, and home ventilation or filter options.
4. Choose **Make my day plan**. When an API key is configured, the local server sends the selected city, forecast snapshot, and chosen context to the OpenAI Responses API. The model is instructed to produce 3–5 practical actions, explain why each fits, and state whether its direct impact is on personal exposure or emissions. It must not invent numerical exposure reductions or claim a household action changes city AQI.
5. If the GenAI service is not configured or unavailable, ClearDay provides a rules-based fallback plan. It still includes practical suggestions and safety caveats.

The assistant prioritizes practical protection: adapting exercise and school routines on poor-air days, reducing indoor particle sources, using a suitable HEPA filter when one is available, and considering lower-emission travel when the air and journey make that appropriate. It does not tell people to walk or cycle into high pollution as an automatic substitute for driving.

## Run locally

Requirements: Node.js 18.17 or later. No npm packages are required.

```powershell
npm start
```

Open <http://127.0.0.1:4173>.

### Enable GenAI

The API key must stay on the server. In PowerShell, set it in the current terminal session before starting the app:

```powershell
$env:OPENAI_API_KEY = "your-key"
$env:OPENAI_MODEL = "gpt-5-mini"
npm start
```

Or set `OPENAI_API_KEY` and optionally `OPENAI_MODEL` in the server's deployment environment. Do not put a real key in source control, browser JavaScript, `index.html`, or a public `.env` file. `.env.example` contains placeholders only. API use may incur charges under the account's current API pricing.

The server binds to `127.0.0.1` by default. The app is designed as a local demo. A public deployment needs an HTTPS host, appropriate request controls, and a reviewed privacy notice before accepting public traffic.

## Personalization and direct impact

The plan adapts to selected children, older adults, people with heart or lung conditions, outdoor workers, school runs, commutes, exercise, cooking, budget constraints, and home filtration or ventilation options. Users may leave every checkbox blank and still get general advice.

Recommendations make two kinds of impact explicit:

- **Personal exposure:** time spent in polluted outdoor air or particles that enter or are produced inside a room. Advice can help reduce exposure in some situations; it cannot guarantee clean air or a health outcome.
- **Shared emissions:** for example, switching off an idling vehicle or replacing some solo-car travel can avoid some tailpipe emissions. The size of a community-wide effect depends on scale and other sources. ClearDay does not attribute a citywide AQI change to an individual.

The assistant does not promise a specific AQI improvement, percentage reduction, or medical benefit. It cannot account for every block-level source, indoor sensor, building, or personal health need.

## Data and privacy

- ClearDay does not save your location, routines, or household selections. It does not include analytics or a database.
- A typed city is sent through the local server to Open-Meteo's geocoding service. Selected coordinates are sent to Open-Meteo to fetch an air-quality forecast. Browser geolocation is requested only after a person chooses **Use my location**.
- When GenAI is enabled and a person asks for a plan, the selected place name, air-quality snapshot, and selected household and routine context are sent to the OpenAI Responses API. The server sets `store: false`; this is not a promise about the provider's broader data-processing terms. See the provider's current privacy and retention policies before deployment. Do not include names, medical records, or other sensitive free text (the app has no free-text health field).
- The OpenAI key is read from the server environment, never returned to the browser, and never written to logs.
- The app uses a strict content security policy, same-origin API calls, request-size bounds, input allowlists, a small per-process AI-request limit, and no external runtime packages.

## Air-quality data and references

The regional forecast comes from the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api) and its [CAMS forecast sources](https://atmosphere.copernicus.eu/). Model resolution and accuracy vary by region; this is not a sensor observation. The displayed AQI is specifically the model's **US AQI** scale. Other countries may publish a national index with different thresholds. Open-Meteo requires attribution to it and the underlying CAMS data. For use outside a non-commercial demo, review the API's current [terms and usage options](https://open-meteo.com/en/pricing) and arrange any required commercial licence.

Protective guidance is informed by the [US AirNow particle-pollution guide](https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf) and the [WHO information on personal interventions and risk communication](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication). Advice is intentionally general: follow local emergency alerts, building safety requirements, and any individual care plan from a clinician.

## Project files

- `index.html` — page structure, source and privacy disclosures
- `styles.css` — responsive, keyboard-friendly interface
- `app.js` — location, forecast, household context, and safe fallback plan
- `server.js` — local static server, data proxy, and OpenAI Responses API integration
- `.env.example` — safe placeholder configuration

## License

MIT. See [LICENSE](LICENSE).
