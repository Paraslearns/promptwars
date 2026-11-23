'use strict';

const { MongoClient, ObjectId } = require('mongodb');
const { ensureSchema } = require('./schema');

let client=null;let collection=null;let connected=false;let retryTimer=null;
const databaseName=process.env.MONGO_DB||'clearday';
const collectionName=process.env.MONGO_COLLECTION||'saved_plans';

async function connect(){
  const uri=process.env.MONGODB_URI||'mongodb://127.0.0.1:27017';
  try{
    client=new MongoClient(uri,{appName:'ClearDay',serverSelectionTimeoutMS:5000,maxPoolSize:10});
    await client.connect();
    const db=client.db(databaseName);await ensureSchema(db,collectionName);collection=db.collection(collectionName);
    await collection.createIndex({expiresAt:1},{expireAfterSeconds:0,name:'saved_plans_expiry'});
    await collection.createIndex({savedAt:-1},{name:'saved_plans_newest'});
    connected=true;console.log(`MongoDB connected (${databaseName}.${collectionName}).`);return true;
  }catch(error){connected=false;collection=null;if(client)await client.close().catch(()=>{});client=null;console.warn(`MongoDB connection unavailable: ${error.name||'connection error'}.`);scheduleRetry();return false;}
}
function scheduleRetry(){if(retryTimer)return;retryTimer=setTimeout(()=>{retryTimer=null;connect().catch(()=>{});},15000);retryTimer.unref();}
function isConnected(){return connected&&Boolean(collection);}
function toPlan(doc){return{id:doc._id.toHexString(),city:doc.city,aqi:doc.aqi,pm25:doc.pm25,forecastAt:doc.forecastAt,savedAt:doc.savedAt.toISOString(),expiresAt:doc.expiresAt.toISOString(),advice:doc.advice};}
async function savePlan(plan){if(!isConnected())throw new Error('MongoDB is not connected.');const savedAt=new Date();const doc={...plan,savedAt,expiresAt:new Date(savedAt.getTime()+30*24*60*60*1000)};const result=await collection.insertOne(doc);return toPlan({...doc,_id:result.insertedId});}
async function listPlans(){if(!isConnected())throw new Error('MongoDB is not connected.');const docs=await collection.find({}, {projection:{city:1,aqi:1,pm25:1,forecastAt:1,savedAt:1,expiresAt:1,advice:1}}).sort({savedAt:-1}).limit(30).toArray();return docs.map(toPlan);}
async function deletePlan(id){if(!isConnected()||!ObjectId.isValid(id))return false;const result=await collection.deleteOne({_id:new ObjectId(id)});return result.deletedCount===1;}
async function close(){if(retryTimer)clearTimeout(retryTimer);connected=false;if(client)await client.close().catch(()=>{});}

module.exports={connect,isConnected,savePlan,listPlans,deletePlan,close};
