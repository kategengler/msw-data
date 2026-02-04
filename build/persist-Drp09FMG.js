import { Logger } from "./logger-C8Rm9JRM.js";
import { kCollectionId, kPrimaryKey, kRelationMap } from "./collection-CKs7ndXa.js";
import { defineExtension } from "./extensions-DGGwHMJO.js";
import { unset } from "es-toolkit/compat";
import { invariant } from "outvariant";

//#region src/extensions/persist.ts
const STORAGE_KEY = "msw/data/storage";
const METADATA_KEY = "__metadata__";
/**
* Persists the collection between page reloads.
*/
function persist() {
	return defineExtension({
		name: "persist",
		async extend(collection) {
			if (typeof window === "undefined" || typeof localStorage === "undefined") return;
			const logger = new Logger("extension").extend("persist");
			const COLLECTION_KEY = `${STORAGE_KEY}/${collection[kCollectionId]}`;
			window.addEventListener("unload", () => {
				localStorage.setItem(
					COLLECTION_KEY,
					/**
					* @fixme Stringifying relations errors because they produce
					* circular structures. Relations have to be stripped out of the records.
					* Maybe preserved in the metadata?
					*/
					JSON.stringify({
						version: 1,
						collectionId: collection[kCollectionId],
						records: collection.all().map(serializeRecord)
					})
				);
			});
			const rawPersistedData = localStorage.getItem(COLLECTION_KEY);
			if (!rawPersistedData) return;
			const persistedData = JSON.parse(rawPersistedData);
			invariant(persistedData.collectionId === collection[kCollectionId], "Failed to hydrate data for collection \"%s\": parsed a state of an unknown collection \"%s\"", collection[kCollectionId], persistedData.collectionId);
			logger.log(`found (${persistedData.records.length}) records to hydrate!`);
			await Promise.all(persistedData.records.map(async (serializedRecord) => {
				logger.log("hydrating record...", { serializedRecord });
				await createFromSerializedRecord(collection, serializedRecord);
			}));
			logger.log("hydration done!", collection.all());
		}
	});
}
function serializeRecord(record) {
	const result = structuredClone(record);
	const metadata = {
		primaryKey: record[kPrimaryKey],
		relations: []
	};
	const relations = record[kRelationMap];
	for (const [path, relation] of relations) {
		metadata.relations.push({
			path: relation.path,
			foreignKeys: Array.from(relation.foreignKeys)
		});
		unset(result, path);
	}
	result[METADATA_KEY] = metadata;
	return result;
}
function deserializeRecord(record) {
	const metadata = record[METADATA_KEY];
	invariant(metadata, "Failed to deserialize record (%j): metadata is missing", record);
	Object.defineProperties(record, { [kPrimaryKey]: {
		enumerable: false,
		configurable: false,
		value: metadata.primaryKey
	} });
	delete record[METADATA_KEY];
	invariant(!(METADATA_KEY in record), "Failed to deserialize record (%j): metadata not cleared", record);
	return record;
}
async function createFromSerializedRecord(collection, serializedRecord) {
	const metadata = serializedRecord[METADATA_KEY];
	const initialValues = deserializeRecord(serializedRecord);
	invariant(!(METADATA_KEY in initialValues), "Failed to create record from deserialized record (%j): metadata not cleared", initialValues);
	const record = await collection.create(initialValues);
	const relationMap = record[kRelationMap];
	for (const serializedRelation of metadata.relations) {
		const relation = relationMap.get(serializedRelation.path.join("."));
		if (relation == null) continue;
		for (const foreignKey of serializedRelation.foreignKeys) relation.foreignKeys.add(foreignKey);
	}
	return record;
}

//#endregion
export { createFromSerializedRecord, deserializeRecord, persist, serializeRecord };