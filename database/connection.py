from datetime import datetime, timedelta, timezone

from bson import ObjectId
from pymongo import ASCENDING, DESCENDING, AsyncMongoClient
from pymongo.errors import PyMongoError

from backend.config import get_settings

settings = get_settings()
client: AsyncMongoClient | None = None
collection = None

PLAN_VALIDATOR = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["city", "aqi", "pm25", "forecastAt", "summary", "actions", "caveat", "createdAt", "expiresAt"],
        "properties": {
            "_id": {"bsonType": "objectId"},
            "city": {"bsonType": "string", "minLength": 1, "maxLength": 100},
            "aqi": {"bsonType": ["double", "int", "long", "null"], "minimum": 0, "maximum": 1000},
            "pm25": {"bsonType": ["double", "int", "long", "null"], "minimum": 0, "maximum": 10000},
            "forecastAt": {"bsonType": ["string", "null"], "maxLength": 40},
            "summary": {"bsonType": "string", "minLength": 8, "maxLength": 350},
            "actions": {
                "bsonType": "array",
                "minItems": 3,
                "maxItems": 5,
                "items": {
                    "bsonType": "object",
                    "required": ["title", "do", "why_fit", "direct_impact", "impact_type"],
                    "properties": {
                        "title": {"bsonType": "string", "minLength": 3, "maxLength": 120},
                        "do": {"bsonType": "string", "minLength": 8, "maxLength": 600},
                        "why_fit": {"bsonType": "string", "minLength": 8, "maxLength": 400},
                        "direct_impact": {"bsonType": "string", "minLength": 8, "maxLength": 400},
                        "impact_type": {"enum": ["Personal exposure", "Shared emissions"]},
                    },
                },
            },
            "caveat": {"bsonType": "string", "minLength": 8, "maxLength": 400},
            "createdAt": {"bsonType": "date"},
            "expiresAt": {"bsonType": "date"},
        },
    }
}


async def connect() -> bool:
    global client, collection
    try:
        client = AsyncMongoClient(settings.mongodb_uri, appname="ClearDay", serverSelectionTimeoutMS=3500, maxPoolSize=10)
        await client.admin.command("ping")
        db = client[settings.mongo_database]
        existing = await db.list_collection_names(filter={"name": settings.mongo_collection})
        if not existing:
            await db.create_collection(
                settings.mongo_collection,
                validator=PLAN_VALIDATOR,
                validationLevel="strict",
                validationAction="error",
            )
        else:
            await db.command(
                {
                    "collMod": settings.mongo_collection,
                    "validator": PLAN_VALIDATOR,
                    "validationLevel": "strict",
                    "validationAction": "error",
                }
            )
        collection = db[settings.mongo_collection]
        await collection.create_index([("expiresAt", ASCENDING)], expireAfterSeconds=0, name="saved_plans_expiry")
        indexes = await collection.index_information()
        legacy_newest = indexes.get("saved_plans_newest")
        if legacy_newest and list(legacy_newest.get("key", [])) != [("createdAt", DESCENDING)]:
            await collection.drop_index("saved_plans_newest")
        await collection.create_index([("createdAt", DESCENDING)], name="saved_plans_newest")
        return True
    except PyMongoError as exc:
        collection = None
        if client is not None:
            await client.close()
        client = None
        print(f"MongoDB is unavailable ({type(exc).__name__}); the API will retry in the background.")
        return False


def is_connected() -> bool:
    return collection is not None


async def reconnect_loop() -> None:
    import asyncio

    while not is_connected():
        await asyncio.sleep(12)
        await connect()


async def close() -> None:
    global client, collection
    collection = None
    if client is not None:
        await client.close()
    client = None


def serialize_plan(document: dict) -> dict:
    result = {key: value for key, value in document.items() if key != "_id"}
    result["id"] = str(document["_id"])
    result["createdAt"] = document["createdAt"].isoformat()
    result["expiresAt"] = document["expiresAt"].isoformat()
    return result


async def save_plan(plan: dict) -> dict:
    if collection is None:
        raise RuntimeError("MongoDB is not connected.")
    now = datetime.now(timezone.utc)
    document = {
        **plan,
        "createdAt": now,
        "expiresAt": now + timedelta(days=30),
    }
    result = await collection.insert_one(document)
    document["_id"] = result.inserted_id
    return serialize_plan(document)


async def list_plans() -> list[dict]:
    if collection is None:
        raise RuntimeError("MongoDB is not connected.")
    cursor = collection.find(
        {},
        {"city": 1, "aqi": 1, "pm25": 1, "forecastAt": 1, "summary": 1, "actions": 1, "caveat": 1, "createdAt": 1, "expiresAt": 1},
    ).sort("createdAt", DESCENDING).limit(30)
    return [serialize_plan(doc) async for doc in cursor]


async def delete_plan(plan_id: str) -> bool:
    if collection is None or not ObjectId.is_valid(plan_id):
        return False
    result = await collection.delete_one({"_id": ObjectId(plan_id)})
    return result.deleted_count == 1
