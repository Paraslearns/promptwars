# Prompt Wars MongoDB

Prompt Wars connects to the MongoDB URI in the project root `.env` and selects the `promptwars` database explicitly using `DB_NAME`. All project collections are created only in that database.

Startup refuses to continue unless `DB_NAME=promptwars` and `MONGODB_URI` is set. The server logs the selected database name before connecting. Do not change the database name to another value. Do not commit `.env` or database credentials.

For the configured local URI, MongoDB Compass can connect to `mongodb://127.0.0.1:27017/`; the application still explicitly selects `promptwars`.
