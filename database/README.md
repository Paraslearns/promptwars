# ClearDay MongoDB

The FastAPI backend uses MongoDB's official asynchronous PyMongo driver. On startup it connects to the configured deployment, creates the `promptwars_clearday.saved_plans` collection when needed, applies a strict MongoDB JSON Schema validator, and creates indexes for newest-first reads and 30-day TTL expiration.

Only a plan the user explicitly saves is written. A document stores the city label, modelled AQI and PM2.5 snapshot, forecast time, generated summary and actions, caveat, and creation/expiry timestamps. Coordinates and the original household/routine selections are not stored. Saved advice might still mention a health-related selection, so the UI discloses this before saving.

Configure `MONGODB_URI` in the project-root `.env` with either a local URI such as `mongodb://127.0.0.1:27017` or a MongoDB Atlas connection string. The default database is `promptwars_clearday`; `MONGO_DATABASE` and `MONGO_COLLECTION` override the defaults. This database is separate from other databases on the same MongoDB server. Do not commit `.env` or database credentials.

See the [official PyMongo asynchronous connection guide](https://www.mongodb.com/docs/languages/python/pymongo-driver/current/connect/) for connection details.
