'use strict';

const savedPlanValidator={$jsonSchema:{bsonType:'object',required:['city','aqi','pm25','forecastAt','advice','savedAt','expiresAt'],properties:{
  _id:{bsonType:'objectId'},city:{bsonType:'string',minLength:1,maxLength:100},aqi:{bsonType:['double','int','long','null'],minimum:0,maximum:1000},pm25:{bsonType:['double','int','long','null'],minimum:0,maximum:10000},forecastAt:{bsonType:['string','null'],maxLength:40},advice:{bsonType:'string',minLength:1,maxLength:5000},savedAt:{bsonType:'date'},expiresAt:{bsonType:'date'}
}}};

async function ensureSchema(db,name){
  const exists=await db.listCollections({name},{nameOnly:true}).hasNext();
  if(!exists)await db.createCollection(name,{validator:savedPlanValidator,validationLevel:'strict',validationAction:'error'});
  else await db.command({collMod:name,validator:savedPlanValidator,validationLevel:'strict',validationAction:'error'});
}

module.exports={savedPlanValidator,ensureSchema};
