# ClearDay MongoDB

The backend creates the `clearday` database and its `saved_plans` collection when it connects. MongoDB's schema validator rejects malformed saved-plan documents. MongoDB's TTL index automatically removes a saved plan after 30 days; deletion from the app removes it sooner.

Only an explicitly saved plan is stored. Documents contain the place label, modelled AQI and PM2.5 snapshot, forecast time, generated advice, save time, and expiration time. Raw coordinates, household selections, and routine selections are not stored. Because advice may refer to a selected household need, the app discloses this before saving.

Set `MONGODB_URI` to a local MongoDB URI (`mongodb://127.0.0.1:27017`) or a MongoDB Atlas connection string. Set `MONGO_DB` and `MONGO_COLLECTION` to override their defaults. Keep credentials in the root `.env` file or process environment; `.env` is ignored by Git.

For a local project, a MongoDB server must be running. A MongoDB Atlas deployment can be used instead. See the [official MongoDB Node.js driver connection guide](https://www.mongodb.com/docs/drivers/node/current/connect/mongoclient/) for supported connection settings.
