'use strict';

const { app, connectMongo, databaseName } = require('../backend/server');

console.log(`Prompt Wars database: ${databaseName}`);

let databaseInitialization;

module.exports = async function handler(req, res) {
  if (databaseName !== 'promptwars') {
    throw new Error('Refusing to serve requests: DB_NAME must be "promptwars".');
  }

  if (!databaseInitialization) {
    databaseInitialization = connectMongo();
  }
  const connected = await databaseInitialization;
  if (!connected) databaseInitialization = undefined;

  return app(req, res);
};
