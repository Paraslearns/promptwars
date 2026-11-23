# ClearDay MongoDB

The FastAPI backend uses MongoDB's official asynchronous PyMongo driver. The project startup script launches a dedicated MongoDB server on `127.0.0.1:27018`, using only the `database/clearday-data` directory. The backend creates `promptwars_clearday.saved_plans` when needed, applies a strict MongoDB JSON Schema validator, and creates indexes for newest-first reads and 30-day TTL expiration.

Only a plan the user explicitly saves is written. A document stores the city label, modelled AQI and PM2.5 snapshot, forecast time, generated summary and actions, caveat, and creation/expiry timestamps. Coordinates and the original household/routine selections are not stored. Saved advice might still mention a health-related selection, so the UI discloses this before saving.

The default URI is `mongodb://127.0.0.1:27018`, and the default database is `promptwars_clearday`. The project refuses a different local MongoDB port so it cannot silently attach to another local project's server. `MONGO_DATABASE` and `MONGO_COLLECTION` override the defaults. Do not commit `.env` or database credentials. In Compass, connect directly to `mongodb://127.0.0.1:27018` to view this isolated instance.

See the [official PyMongo asynchronous connection guide](https://www.mongodb.com/docs/languages/python/pymongo-driver/current/connect/) for connection details.
