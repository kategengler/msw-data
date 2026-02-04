import { Logger } from "../logger-C8Rm9JRM.js";
import "../hooks-xbgk8a4G.js";
import { isObject, kCollectionId, kPrimaryKey, kRelationMap } from "../collection-CKs7ndXa.js";
import "../errors-CVsx5ebH.js";
import { defineExtension } from "../extensions-DGGwHMJO.js";
import { createFromSerializedRecord, serializeRecord } from "../persist-Drp09FMG.js";
import { set } from "es-toolkit/compat";

//#region src/extensions/sync.ts
const BROADCAST_CHANNEL_NAME = "msw/data/sync";
/**
* Synchronizes collection operations (create/update/delete)
* with the same collection in another browser tab(s).
*/
function sync() {
	const logger = new Logger("extension").extend("sync");
	return defineExtension({
		name: "sync",
		extend(collection) {
			if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
			const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
			const hookContext = { skip: false };
			logger.log("applying extension...", { channel });
			const performWithoutBroadcasting = async (callback) => {
				try {
					hookContext.skip = true;
					await callback();
				} finally {
					hookContext.skip = false;
				}
			};
			channel.onmessage = async (event) => {
				const { data } = event;
				if (!isObject(data)) return;
				logger.log(`sync event from another collection (${event.data.type})`, event);
				if (data.senderId !== collection[kCollectionId]) {
					logger.log(`sender id (${data.senderId}) differs from this collection id (${collection[kCollectionId]}), skipping...`);
					return;
				}
				switch (data.type) {
					case "create":
						logger.warn("creating new record...", data);
						/**
						* @note Use the `.create()` method to correctly evolve the schema.
						* This way, non-serializable schemas can survive sync as long as
						* the initial values are serializable.
						*/
						await performWithoutBroadcasting(async () => {
							const record = await createFromSerializedRecord(collection, data.record);
							/**
							* @note Extraneous records might not have been associated with their owners
							* at the time of sync. Manually ensure the owner is referenced in those relations.
							*/
							record[kRelationMap].forEach((relation) => {
								relation.foreignCollections.forEach((foreignCollection) => {
									foreignCollection.findMany((q) => q.where((foreignRecord) => {
										return relation.foreignKeys.has(foreignRecord[kPrimaryKey]);
									})).flatMap((foreignRecord) => {
										return relation.getRelationsToOwner(foreignRecord);
									}).forEach((foreignRelation) => {
										foreignRelation.foreignKeys.add(record[kPrimaryKey]);
									});
								});
							});
						});
						break;
					case "update":
						logger.log("updating record...");
						await performWithoutBroadcasting(async () => {
							collection.update((q) => q.where((record) => {
								return record[kPrimaryKey] === data.primaryKey;
							}), { data(record) {
								set(record, data.path, data.nextValue);
							} });
						});
						break;
					case "delete":
						logger.log("deleting record...");
						await performWithoutBroadcasting(async () => {
							collection.delete((q) => q.where((record) => {
								return record[kPrimaryKey] === data.primaryKey;
							}));
						});
						break;
					default: throw new Error(`Unknown sync event type "${data.type}"`);
				}
			};
			channel.onmessageerror = (event) => {
				logger.log("sync channel error!", event);
			};
			const broadcastOperation = (operation) => {
				logger.log("broadcasting...", operation);
				channel.postMessage(operation);
			};
			collection.hooks.on("create", (event) => {
				const { record, initialValues } = event.data;
				logger.warn("record created, should broadcast?", {
					record,
					initialValues
				}, !hookContext.skip);
				if (!hookContext.skip) broadcastOperation({
					type: "create",
					senderId: collection[kCollectionId],
					record: serializeRecord(record)
				});
			});
			collection.hooks.on("update", (event) => {
				const { prevRecord, path, nextValue } = event.data;
				logger.log("record updated, should broadcast?", !hookContext.skip);
				if (!hookContext.skip) broadcastOperation({
					type: "update",
					senderId: collection[kCollectionId],
					primaryKey: prevRecord[kPrimaryKey],
					path,
					nextValue
				});
			});
			collection.hooks.on("delete", (event) => {
				logger.log("record deleted, should broadcast?", !hookContext.skip);
				if (!hookContext.skip) broadcastOperation({
					type: "delete",
					senderId: collection[kCollectionId],
					primaryKey: event.data.deletedRecord[kPrimaryKey]
				});
			});
		}
	});
}

//#endregion
export { sync };