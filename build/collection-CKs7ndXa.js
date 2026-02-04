import { Logger } from "./logger-C8Rm9JRM.js";
import { createHooksEmitter } from "./hooks-xbgk8a4G.js";
import { OperationError, OperationErrorCodes, RelationError, RelationErrorCodes } from "./errors-CVsx5ebH.js";
import { get, set, unset } from "es-toolkit/compat";
import { apply, create } from "mutative";
import { InvariantError, invariant } from "outvariant";
import { TypedEvent } from "rettime";
import { isEqual, isPlainObject } from "es-toolkit";

//#region src/utils.ts
/**
* Checks if the given value is a plain object.
*/
function isObject(value) {
	return isPlainObject(value);
}
/**
* Checks if the given value is a record object.
*/
function isRecord(value) {
	/**
	* @note Have a loose object check, allowing arrays, since records
	* might be root-level arrays.
	*/
	return typeof value === "object" && value != null && kPrimaryKey in value;
}
function definePropertyAtPath(target, path, descriptor) {
	let deepTarget = target;
	const lastKey = path[path.length - 1];
	invariant(lastKey != null, "Failed to define a property at path \"%j\": expected the path to have at least one item", path);
	for (const key of path.slice(0, -1)) {
		invariant(typeof deepTarget[key] === "object", "Failed to define property at path \"%j\": part \"%s\" is not an object", path, key);
		deepTarget = deepTarget[key];
	}
	Object.defineProperty(deepTarget, lastKey, descriptor);
}
function toDeepEntries(source, entryPredicate = () => true, parentPath = []) {
	return Reflect.ownKeys(source).flatMap((key) => {
		const value = source[key];
		const path = parentPath.concat(key);
		if (entryPredicate(value, path)) {
			if (isObject(value)) return toDeepEntries(value, entryPredicate, path);
		}
		return [[path, value]];
	});
}
function cloneWithInternals(value, predicate) {
	const clone = structuredClone(value);
	const descriptors = Object.getOwnPropertyDescriptors(value);
	for (const key of Reflect.ownKeys(descriptors)) {
		const descriptor = descriptors[key];
		if (predicate({
			key,
			descriptor
		}) ?? true) Object.defineProperty(clone, key, descriptor);
	}
	return clone;
}

//#endregion
//#region src/query.ts
var Query = class Query {
	#predicate;
	constructor(predicate) {
		this.#predicate = predicate;
	}
	test(value) {
		return !!this.#predicate?.(value);
	}
	where(condition) {
		return new Query(Query.#and(this.#predicate, Query.#normalize(condition)));
	}
	and(...conditions) {
		return new Query(Query.#and(this.#predicate, ...conditions.map(Query.#normalize)));
	}
	or(...conditions) {
		return new Query(Query.#or(this.#predicate, ...conditions.map(Query.#normalize)));
	}
	static #normalize(condition) {
		if (condition instanceof Query) return condition.#predicate;
		if (typeof condition === "function") return condition;
		if (isObject(condition)) {
			function compileCondition(condition$1) {
				return (record) => {
					if (Array.isArray(record)) return record.every((item) => compileCondition(condition$1)(item));
					return Object.entries(condition$1).every(([key, selector]) => {
						const actualValue = record[key];
						if (actualValue === void 0) return false;
						if (Array.isArray(actualValue)) return actualValue.every((value) => {
							return compileCondition(selector)(value);
						});
						if (isObject(actualValue)) return compileCondition(selector)(actualValue);
						if (typeof selector === "function") return selector(actualValue);
						return actualValue === selector;
					});
				};
			}
			return compileCondition(condition);
		}
		throw new TypeError("Invalid condition type");
	}
	static #and(...predicates) {
		return (value) => {
			return predicates.filter(Boolean).every((predicate) => {
				return predicate?.(value);
			});
		};
	}
	static #or(...predicates) {
		return (value) => {
			return predicates.filter(Boolean).some((predicate) => {
				return predicate?.(value);
			});
		};
	}
};

//#endregion
//#region src/relation.ts
const createRelationBuilder = (ownerCollection) => {
	return {
		one(foreignCollection, options) {
			return () => new One(ownerCollection, Array.isArray(foreignCollection) ? foreignCollection : [foreignCollection], options);
		},
		many(foreignCollection, options) {
			return () => new Many(ownerCollection, Array.isArray(foreignCollection) ? foreignCollection : [foreignCollection], options);
		}
	};
};
var Relation = class {
	#logger;
	#path;
	constructor(ownerCollection, foreignCollections, options = {}) {
		this.ownerCollection = ownerCollection;
		this.foreignCollections = foreignCollections;
		this.options = options;
		this.#logger = new Logger("Relation");
		this.#logger.log("creating relation:", {
			ownerCollection,
			foreignCollections,
			options
		});
		this.foreignKeys = /* @__PURE__ */ new Set();
	}
	get path() {
		invariant(this.#path != null, "Failed to retrieve path for relation: relation is not initialized");
		return this.#path;
	}
	/**
	* Initializes the relation on the owner record.
	*/
	initialize(record, path, initialValues) {
		this.#path = path;
		const serializedPath = path.join(".");
		this.#initializeRelation(path, record, initialValues);
		for (const foreignCollection of this.foreignCollections) {
			foreignCollection.hooks.on("create", (event) => {
				const { record: foreignRecord } = event.data;
				const foreignRelations = this.getRelationsToOwner(foreignRecord);
				for (const foreignRelation of foreignRelations) {
					const ownerRecords = this.ownerCollection.findMany((q) => q.where((record$1) => {
						return foreignRelation.foreignKeys.has(record$1[kPrimaryKey]);
					}));
					for (const ownerRecord of ownerRecords) ownerRecord[kRelationMap].get(serializedPath).foreignKeys.add(foreignRecord[kPrimaryKey]);
				}
			});
			foreignCollection.hooks.on("delete", (event) => {
				const { deletedRecord: deletedForeignRecord } = event.data;
				this.foreignKeys.delete(deletedForeignRecord[kPrimaryKey]);
				if (this.options.onDelete === "cascade") {
					const foreignRelations = this.getRelationsToOwner(deletedForeignRecord);
					this.ownerCollection.deleteMany((q) => {
						return q.where((record$1) => {
							return foreignRelations.some((foreignRelation) => {
								return foreignRelation.foreignKeys.has(record$1[kPrimaryKey]);
							});
						});
					});
				}
			});
		}
		/**
		* @note Handle foreign record updates through the owner record in an early hook
		* because if such an update occurs, it must NOT translate to the owner "update" event
		* (the owner had no updates, it just updated a foreign record through itself).
		*
		* @example
		* await users.update(q, { data: { country: { code: 'uk' } } })
		*/
		this.ownerCollection.hooks.earlyOn("update", (event) => {
			const update = event.data;
			if (update.path.length > path.length && path.every((key, index) => key === update.path[index]) && !isRecord(update.nextValue) && typeof update.path[path.length] !== "number") {
				event.preventDefault();
				event.stopImmediatePropagation();
				const foreignUpdatePath = update.path.slice(path.length);
				for (const foreignCollection of this.foreignCollections) foreignCollection.updateMany((q) => {
					return q.where((record$1) => {
						return this.foreignKeys.has(record$1[kPrimaryKey]);
					});
				}, { data(foreignRecord) {
					set(foreignRecord, foreignUpdatePath, update.nextValue);
				} });
			}
		});
		/**
		* Handle owner updates where the relational property changes to another foreign record.
		*
		* @example
		* await users.update(q, { data: { country: await countries.create({}) } })
		*/
		this.ownerCollection.hooks.on("update", (event) => {
			const update = event.data;
			if (this instanceof Many && isEqual(update.path, path)) {
				if (Array.isArray(update.nextValue)) {
					event.preventDefault();
					const nextForeignRecords = update.nextValue;
					const otherOwnersAssociatedWithForeignRecord = this.#getOtherOwnerForRecords(nextForeignRecords);
					invariant.as(RelationError.for(RelationErrorCodes.FORBIDDEN_UNIQUE_UPDATE, this.#createErrorDetails()), this.options.unique ? otherOwnersAssociatedWithForeignRecord == null : true, "Failed to update a unique relation at \"%s\": the foreign record is already associated with another owner", update.path.join("."));
					const nextForeignKeys = /* @__PURE__ */ new Set();
					for (const foreignRecord of nextForeignRecords) {
						invariant.as(RelationError.for(RelationErrorCodes.INVALID_FOREIGN_RECORD, this.#createErrorDetails()), isRecord(foreignRecord), "Failed to update a relation at \"%s\": expected relational value to be a record but got \"%j\"", update.path.join("."), foreignRecord);
						const foreignKey = foreignRecord[kPrimaryKey];
						invariant.as(RelationError.for(RelationErrorCodes.INVALID_FOREIGN_RECORD, this.#createErrorDetails()), foreignKey != null, "Failed to update a relation at \"%s\": foreign record is missing primary key", update.path.join("."));
						nextForeignKeys.add(foreignKey);
					}
					for (const foreignKey of this.foreignKeys) {
						if (nextForeignKeys.has(foreignKey)) continue;
						this.foreignKeys.delete(foreignKey);
						for (const foreignCollection of this.foreignCollections) {
							const foreignRecord = foreignCollection.findFirst((q) => q.where((record$1) => record$1[kPrimaryKey] === foreignKey));
							if (foreignRecord) for (const foreignRelation of this.getRelationsToOwner(foreignRecord)) foreignRelation.foreignKeys.delete(update.prevRecord[kPrimaryKey]);
						}
					}
					for (const foreignRecord of nextForeignRecords) {
						const foreignKey = foreignRecord[kPrimaryKey];
						invariant.as(RelationError.for(RelationErrorCodes.INVALID_FOREIGN_RECORD, this.#createErrorDetails()), foreignKey != null, "Failed to update a relation at \"%s\": foreign record is missing primary key", update.path.join("."));
						if (foreignKey == null) continue;
						if (!this.foreignKeys.has(foreignKey)) this.foreignKeys.add(foreignKey);
						for (const foreignRelation of this.getRelationsToOwner(foreignRecord)) foreignRelation.foreignKeys.add(update.prevRecord[kPrimaryKey]);
					}
				}
			}
			if (this instanceof Many && path.length + 1 === update.path.length && path.every((key, index) => key === update.path[index])) {
				const prevValue = update.prevValue;
				const nextValue = update.nextValue;
				const prevForeignRecord = isRecord(prevValue) ? prevValue : void 0;
				const nextForeignRecord = isRecord(nextValue) ? nextValue : void 0;
				if (prevForeignRecord) {
					this.foreignKeys.delete(prevForeignRecord[kPrimaryKey]);
					for (const foreignRelation of this.getRelationsToOwner(prevForeignRecord)) foreignRelation.foreignKeys.delete(update.prevRecord[kPrimaryKey]);
				}
				if (nextForeignRecord) {
					const otherOwnersAssociatedWithForeignRecord = this.options.unique ? this.#getOtherOwnerForRecords([nextForeignRecord]) : void 0;
					invariant.as(RelationError.for(RelationErrorCodes.FORBIDDEN_UNIQUE_UPDATE, this.#createErrorDetails()), this.options.unique ? otherOwnersAssociatedWithForeignRecord == null : true, "Failed to update a unique relation at \"%s\": the foreign record is already associated with another owner", update.path.join("."));
					this.foreignKeys.add(nextForeignRecord[kPrimaryKey]);
					for (const foreignRelation of this.getRelationsToOwner(nextForeignRecord)) foreignRelation.foreignKeys.add(update.prevRecord[kPrimaryKey]);
				}
			}
			if (isEqual(update.path, path) && isRecord(update.nextValue)) {
				event.preventDefault();
				if (this instanceof One) {
					const foreignRelationsToDisassociate = this.foreignCollections.flatMap((foreignCollection) => {
						return foreignCollection.findMany((q) => {
							return q.where((record$1) => {
								return this.foreignKeys.has(record$1[kPrimaryKey]);
							});
						});
					}).flatMap((record$1) => this.getRelationsToOwner(record$1));
					if (this.options.unique) invariant.as(RelationError.for(RelationErrorCodes.FORBIDDEN_UNIQUE_UPDATE, this.#createErrorDetails()), foreignRelationsToDisassociate.length === 0, "Failed to update a unique relation at \"%s\": the foreign record is already associated with another owner", update.path.join("."));
					for (const foreignRelation of foreignRelationsToDisassociate) foreignRelation.foreignKeys.delete(update.prevRecord[kPrimaryKey]);
					const otherOwnersAssociatedWithForeignRecord = this.#getOtherOwnerForRecords([update.nextValue]);
					invariant.as(RelationError.for(RelationErrorCodes.FORBIDDEN_UNIQUE_UPDATE, this.#createErrorDetails()), otherOwnersAssociatedWithForeignRecord == null, "Failed to update a unique relation at \"%s\": the foreign record is already associated with another owner", update.path.join("."));
					this.foreignKeys.clear();
				}
				const foreignRecord = update.nextValue;
				this.foreignKeys.add(foreignRecord[kPrimaryKey]);
				for (const foreignRelation of this.getRelationsToOwner(foreignRecord)) foreignRelation.foreignKeys.add(update.prevRecord[kPrimaryKey]);
			}
		});
	}
	#initializeRelation(path, record, initialValues) {
		const logger = this.#logger;
		const serializedPath = path.join(".");
		logger.log("owner record is being created:", {
			record,
			path,
			initialValues,
			ownerCollectionId: this.ownerCollection[kCollectionId],
			foreignCollectionIds: Array.from(this.foreignCollections)
		});
		const relationMap = record[kRelationMap];
		logger.log("owner relation map (before update):", relationMap);
		relationMap.set(serializedPath, this);
		logger.log("owner relation map (after update):", relationMap);
		const initialValue = get(record, path);
		if (initialValue != null) {
			logger.log(`found initial value for "${serializedPath}" relation:`, initialValue);
			const initialForeignRecords = Array.prototype.concat([], get(initialValues, path)).filter(Boolean);
			logger.log("all foreign entries:", initialForeignRecords);
			if (this.options.unique) {
				const isUnique = initialForeignRecords.flatMap((foreignRecord) => {
					return this.getRelationsToOwner(foreignRecord);
				}).every((relation) => relation.foreignKeys.size === 0);
				invariant.as(RelationError.for(RelationErrorCodes.FORBIDDEN_UNIQUE_CREATE, this.#createErrorDetails()), isUnique, `Failed to create a unique relation at "%s": the foreign record is already associated with another owner`, serializedPath);
				const otherOwnersAssociatedWithForeignRecord = this.#getOtherOwnerForRecords(initialForeignRecords);
				invariant.as(RelationError.for(RelationErrorCodes.FORBIDDEN_UNIQUE_CREATE, this.#createErrorDetails()), otherOwnersAssociatedWithForeignRecord == null, "Failed to create a unique relation at \"%s\": the foreign record is already associated with another owner", serializedPath);
			}
			for (const foreignRecord of initialForeignRecords) {
				const foreignKey = foreignRecord[kPrimaryKey];
				invariant.as(RelationError.for(RelationErrorCodes.INVALID_FOREIGN_RECORD, this.#createErrorDetails()), foreignKey != null, "Failed to store foreign record reference for \"%s\" relation: the referenced record (%j) is missing the primary key", serializedPath, foreignRecord);
				if (foreignKey != null) this.foreignKeys.add(foreignKey);
			}
			logger.log("updated foreign keys:", this.foreignKeys);
			unset(record, path);
		}
		definePropertyAtPath(record, path, {
			enumerable: true,
			configurable: true,
			get: () => {
				const returnValue = this.resolve(this.foreignKeys);
				logger.log(`resolving "${serializedPath}" for`, record, "result:", returnValue);
				if (returnValue !== void 0) return returnValue;
				/**
				* @note If the relational key is present in initial values
				* and is null, that means it's a nullable relation. Allow nulls.
				*/
				if (initialValue === null) return null;
				return this.getDefaultValue();
			},
			set: () => {
				throw new RelationError(`Failed to set property "${serializedPath}" on collection (${this.ownerCollection[kCollectionId]}): relational properties are read-only and can only be updated via collection updates`, RelationErrorCodes.UNEXPECTED_SET_EXPRESSION, this.#createErrorDetails());
			}
		});
		logger.log(`defined getter over "${serializedPath}"!`);
	}
	/**
	* Returns a list of relations from the given foreign record
	* to the owner collection. Takes `role` into account.
	*/
	getRelationsToOwner(foreignRecord) {
		const result = [];
		for (const [, relation] of foreignRecord[kRelationMap]) if (relation.foreignCollections.some((foreignCollection) => {
			return foreignCollection[kCollectionId] === this.ownerCollection[kCollectionId];
		}) && relation.options.role === this.options.role) result.push(relation);
		return result;
	}
	#getOtherOwnerForRecords(foreignRecords) {
		const serializedPath = this.path.join(".");
		return this.ownerCollection.findFirst((q) => {
			return q.where((otherOwner) => {
				const otherOwnerRelation = otherOwner[kRelationMap].get(serializedPath);
				return foreignRecords.some((foreignRecord) => {
					return otherOwnerRelation.foreignKeys.has(foreignRecord[kPrimaryKey]);
				});
			});
		});
	}
	#createErrorDetails() {
		return {
			path: this.path,
			ownerCollection: this.ownerCollection,
			foreignCollections: this.foreignCollections,
			options: this.options
		};
	}
};
var One = class extends Relation {
	resolve(foreignKeys) {
		if (foreignKeys.size === 0) return;
		for (const foreignCollection of this.foreignCollections) {
			const record = foreignCollection.findFirst((q) => q.where((record$1) => {
				return record$1[kPrimaryKey] === foreignKeys.values().next().value;
			}));
			/**
			* @note `null` is a valid value for nullable relations.
			*/
			if (record !== void 0) return record;
		}
	}
	getDefaultValue() {}
};
var Many = class extends Relation {
	resolve(foreignKeys) {
		if (foreignKeys.size === 0) {
			this.resolvedCache ??= [];
			this.resolvedCache.length = 0;
			return;
		}
		const resolved = this.foreignCollections.flatMap((foreignCollection) => {
			return foreignCollection.findMany((q) => q.where((record) => {
				return foreignKeys.has(record[kPrimaryKey]);
			}));
		});
		this.resolvedCache ??= [];
		this.resolvedCache.length = 0;
		this.resolvedCache.push(...resolved);
		return this.resolvedCache;
	}
	getDefaultValue() {
		this.resolvedCache ??= [];
		this.resolvedCache.length = 0;
		return this.resolvedCache;
	}
};

//#endregion
//#region src/sort.ts
function sortResults(sortOptions, data) {
	if (sortOptions.orderBy == null) return;
	const criteria = toDeepEntries(sortOptions.orderBy);
	data.sort((left, right) => {
		for (const [path, sortDirection] of criteria) {
			const leftValue = get(left, path);
			const rightValue = get(right, path);
			if (leftValue > rightValue) return sortDirection === "asc" ? 1 : -1;
			if (leftValue < rightValue) return sortDirection === "asc" ? -1 : 1;
		}
		return 0;
	});
}

//#endregion
//#region src/collection.ts
let collectionsCreated = 0;
const kCollectionId = Symbol("kCollectionId");
const kPrimaryKey = Symbol("kPrimaryKey");
const kRelationMap = Symbol("kRelationMap");
/**
* A collection of data.
* @example
* const users = new Collection({ schema: userSchema })
*/
var Collection = class {
	#records;
	#logger;
	constructor(options) {
		this.options = options;
		this[kCollectionId] = this.#generateCollectionId();
		this.#logger = new Logger("Collection").extend(this[kCollectionId]);
		this.#records = [];
		this.hooks = createHooksEmitter();
		this.options.extensions?.forEach((extension) => extension.extend(this));
	}
	/**
	* Creates a new record with the given values.
	* @param initialValues Initial values for the new record.
	* @return The created record.
	*
	* @example
	* await users.create({ id: 1, name: 'John' })
	*/
	async create(initialValues) {
		let logger = this.#logger.extend("create");
		logger.log("initial values:", initialValues);
		const { sanitizedInitialValues, restoreProperties } = this.#sanitizeInitialValues(initialValues);
		const validationResult = await this.options.schema["~standard"].validate(sanitizedInitialValues);
		if (validationResult.issues) {
			console.error(validationResult.issues);
			throw new OperationError("Failed to create a new record with initial values: does not match the schema. Please see the schema validation errors above.", OperationErrorCodes.INVALID_INITIAL_VALUES);
		}
		let record = validationResult.value;
		invariant.as(OperationError.for(OperationErrorCodes.INVALID_INITIAL_VALUES), typeof record === "object", "Failed to create a record with initial values (%j): expected the record to be an object or an array", initialValues);
		restoreProperties(record);
		const primaryKey = isObject(initialValues) && initialValues[kPrimaryKey] || crypto.randomUUID();
		Object.defineProperties(record, {
			[kPrimaryKey]: {
				enumerable: false,
				configurable: false,
				value: primaryKey
			},
			[kRelationMap]: {
				enumerable: false,
				configurable: false,
				value: /* @__PURE__ */ new Map()
			}
		});
		logger = logger.extend(primaryKey);
		logger.log("symbols defined!", record[kRelationMap]);
		if (this.hooks.listenerCount("create") > 0) await this.hooks.emitAsPromise(new TypedEvent("create", { data: {
			record,
			initialValues
		} }));
		logger.log("create hooks done!");
		this.#records.push(record);
		logger.log("create done!", record);
		return record;
	}
	/**
	* Creates multiple records using the given initial values factory.
	* @param count Number of records to create.
	* @param initialValuesFactory Factory function to generate initial values for each record.
	* @return Array of created records.
	*
	* @example
	* await users.createMany(5, (index) => ({ id: index + 1}))
	*/
	async createMany(count, initialValuesFactory) {
		const pendingPromises = [];
		for (let i = 0; i < count; i++) pendingPromises.push(this.create(initialValuesFactory(i)));
		return await Promise.all(pendingPromises).catch((error) => {
			throw new OperationError("Failed to execute \"createMany\" on collection: unexpected error", OperationErrorCodes.UNEXPECTED_ERROR, error);
		});
	}
	/**
	* Returns the first record matching the query.
	* If no query is provided, returns the first record in the collection.
	* @example
	* users.findFirst((q) => q.where({ id: 123 }))
	*/
	findFirst(predicate, options) {
		if (predicate == null) {
			const firstRecord = this.#records[0];
			invariant.as(OperationError.for(OperationErrorCodes.STRICT_QUERY_WITHOUT_RESULTS), options?.strict ? firstRecord != null : true, "Failed to execute \"findFirst\" on collection without a query: the collection is empty");
			return firstRecord;
		}
		const result = this.#query(predicate instanceof Query ? predicate : predicate(new Query())).next().value;
		invariant.as(OperationError.for(OperationErrorCodes.STRICT_QUERY_WITHOUT_RESULTS), options?.strict ? result != null : true, "Failed to execute \"findFirst\" on collection: no record found matching the query");
		return result;
	}
	/**
	* Returns all records matching the query.
	* If no query is provided, returns all records in the collection.
	* @example
	* users.findMany((q) => q.where({ subscribed: false }))
	*/
	findMany(predicate, options) {
		const query = predicate == null ? new Query(() => true) : predicate instanceof Query ? predicate : predicate(new Query());
		const results = Array.from(this.#query(query, options)).filter((result) => !!result);
		invariant.as(OperationError.for(OperationErrorCodes.STRICT_QUERY_WITHOUT_RESULTS), options?.strict ? results.length > 0 : true, "Failed to execute \"findMany\" on collection: no records found matching the query");
		if (options?.orderBy) sortResults(options, results);
		return results;
	}
	/**
	* Updates the first record matching the query.
	* Returns the updated record.
	* @example
	* await users.update(
	*   (q) => q.where({ name: 'John' }),
	*   {
	*     data(user) {
	*       user.name = 'Johnatan'
	*     }
	*   }
	* )
	*/
	async update(predicate, options) {
		const prevRecord = this.findFirst(isRecord(predicate) ? new Query((record) => {
			return record[kPrimaryKey] === predicate[kPrimaryKey];
		}) : predicate);
		if (prevRecord == null) {
			invariant.as(OperationError.for(OperationErrorCodes.STRICT_QUERY_WITHOUT_RESULTS), !options.strict, "Failed to execute \"update\" on collection: no record found matching the query");
			return;
		}
		const nextRecord = await this.#produceRecord(prevRecord, options.data);
		this.#replaceRecord(prevRecord, nextRecord);
		return nextRecord;
	}
	/**
	* Updates all records matching the query.
	* Resolves to the list of updated records.
	* @example
	* await users.updateMany(
	*   (q) => q.where({ subscribed: false }),
	*   {
	*     data(user) {
	*       user.subscribed = true
	*     }
	*   }
	* )
	*/
	async updateMany(predicate, options) {
		const prevRecords = this.findMany(predicate);
		if (prevRecords.length === 0) {
			invariant.as(OperationError.for(OperationErrorCodes.STRICT_QUERY_WITHOUT_RESULTS), !options.strict, "Failed to execute \"updateMany\" on collection: no records found matching the query");
			return [];
		}
		const nextRecords = [];
		for (const prevRecord of prevRecords) {
			const nextRecord = await this.#produceRecord(prevRecord, options.data);
			this.#replaceRecord(prevRecord, nextRecord);
			nextRecords.push(nextRecord);
		}
		if (options.orderBy) sortResults(options, nextRecords);
		return nextRecords;
	}
	/**
	* Deletes the first record matching the query.
	* @example
	* users.delete((q) => q.where({ id: 123 }))
	*/
	delete(predicate, options) {
		if (isRecord(predicate)) {
			this.#deleteRecord(predicate);
			return predicate;
		}
		const record = this.findFirst(predicate);
		if (record == null) {
			invariant.as(OperationError.for(OperationErrorCodes.STRICT_QUERY_WITHOUT_RESULTS), !options?.strict, "Failed to execute \"delete\" on collection: no record found matching the query");
			return;
		}
		this.#deleteRecord(record);
		return record;
	}
	/**
	* Deletes all records matching the query.
	* @example
	* users.deleteMany((q) => q.where({ subscribed: false }))
	*/
	deleteMany(predicate, options) {
		/**
		* @note Do NOT forward the sorting options to the querying phase
		* so the results are returned in the order they are present in the store.
		* That way, we can delete them right-to-left correctly.
		*/
		const records = this.findMany(predicate);
		for (let i = records.length - 1; i >= 0; i--) this.#deleteRecord(records[i]);
		if (records.length === 0) {
			invariant.as(OperationError.for(OperationErrorCodes.STRICT_QUERY_WITHOUT_RESULTS), !options?.strict, "Failed to execute \"deleteMany\" on collection: no records found matching the query");
			return [];
		}
		if (options?.orderBy) sortResults(options, records);
		return records;
	}
	/**
	* Returns the total number of records in this collection.
	* @example
	* const users = new Collection({ schema })
	* await users.create({ id: 1, name: 'John' })
	* users.count() // 1
	*/
	count() {
		return this.#records.length;
	}
	/**
	* Returns a list of all records from this collection.
	*/
	all() {
		/**
		* @note Preserve exact record references so they might be used
		* when querying (must contain primary keys).
		*/
		return this.#records;
	}
	/**
	* Deletes all the records in this collection.
	*/
	clear() {
		for (const record of this.#records) this.#deleteRecord(record);
		this.#records.length = 0;
	}
	/**
	* Defines relations for the records in this collection.
	* @example
	* users.defineRelations(({ many }) => ({
	*   posts: many(posts),
	* }))
	*/
	defineRelations(resolver) {
		let logger = this.#logger.extend("defineRelations");
		logger.log("defining relations...");
		const relations = toDeepEntries(resolver(createRelationBuilder(this)));
		logger.log("relations declaration:", relations);
		const initializeRelations = (record, initialValues = record) => {
			for (const [path, createRelation] of relations) {
				logger.log(`initializing relation for "${path.join(".")}"...`);
				const relation = createRelation();
				relation.initialize(record, path, initialValues);
				logger.log("relation initialized!", relation);
			}
		};
		for (const record of this.#records) initializeRelations(record);
		this.hooks.earlyOn("create", (event) => {
			initializeRelations(event.data.record, event.data.initialValues);
		});
	}
	/**
	* Sanitizes the given object so it can be accepted as the input to Standard Schema validation.
	* This removes getters to prevent potentially infinite object references in self-referencing
	* relations. This also drops the internal symbols but gives a function to restore them back.
	*/
	#sanitizeInitialValues(initialValues) {
		const propertiesToRestore = [];
		const sanitize = (value, path = []) => {
			if (Array.isArray(value)) return value.map((value$1, index) => sanitize(value$1, path.concat(index)));
			if (isObject(value)) {
				const relations = isRecord(value) ? value[kRelationMap] : void 0;
				return Object.fromEntries(Reflect.ownKeys(value).map((key) => {
					const childValue = value[key];
					const childPath = path.concat(key);
					if (typeof key === "symbol") {
						/**
						* @note Preserve primary keys on sanitized initial values.
						* Otherwise, internal symbols are stripped off and record references are lost.
						* This is curcial when handling relations for records that were created
						* before the relation was defined.
						*/
						if (key === kPrimaryKey) propertiesToRestore.push({
							path: childPath,
							descriptor: Object.getOwnPropertyDescriptor(value, key)
						});
						return [key, childValue];
					}
					const relation = relations?.get(key);
					if (relation && childValue != null) {
						propertiesToRestore.push({
							path: childPath,
							descriptor: Object.getOwnPropertyDescriptor(value, key)
						});
						return [key, relation.getDefaultValue()];
					}
					return [key, sanitize(childValue, childPath)];
				}));
			}
			return value;
		};
		return {
			sanitizedInitialValues: sanitize(initialValues),
			restoreProperties(record) {
				for (const { path, descriptor } of propertiesToRestore) definePropertyAtPath(record, path, descriptor);
			}
		};
	}
	*#query(query, options = { take: Infinity }) {
		const { take, cursor, skip } = options;
		invariant(skip !== void 0 ? Number.isInteger(skip) && skip >= 0 : true, "Failed to query the collection: expected the \"skip\" pagination option to be a number larger or equal to 0 but got %j", skip);
		let taken = 0;
		let skipped = 0;
		const shouldTake = Math.abs(take ?? Infinity);
		const delta = take && take < 0 ? -1 : 1;
		let start = delta === 1 ? 0 : this.#records.length - 1;
		const end = delta === 1 ? this.#records.length : -1;
		if (cursor != null) {
			const cursorIndex = this.#records.findIndex((record) => {
				return record[kPrimaryKey] === cursor[kPrimaryKey];
			});
			if (cursorIndex === -1) return;
			start = cursorIndex;
		}
		for (let i = start; i !== end; i += delta) {
			const record = this.#records[i];
			if (query.test(record)) {
				if (skip != null) {
					if (skipped < skip) {
						skipped++;
						continue;
					}
				}
				yield record;
				taken++;
			}
			if (taken >= shouldTake) break;
		}
	}
	/**
	* Returns the index of the given record in this collection.
	* Performs a primary key-based lookup instead of a reference lookup
	* because certain references (like root-level arrays) might become stale
	* after updates, but will retain their primary keys.
	*/
	#indexOf(record) {
		return this.#records.findIndex((existingRecord) => {
			return existingRecord[kPrimaryKey] === record[kPrimaryKey];
		});
	}
	/**
	* Replaces the given record with the next version of it.
	*/
	#replaceRecord(prevRecord, nextRecord) {
		const index = this.#indexOf(prevRecord);
		invariant(index !== -1, "Failed to replace record \"%j\" with \"%j\": previous record not found", prevRecord, nextRecord);
		this.#records[index] = nextRecord;
	}
	/**
	* Deletes the given record from the collection.
	*/
	#deleteRecord(record) {
		const index = this.#indexOf(record);
		if (index !== -1) {
			const deleteEvent = new TypedEvent("delete", { data: { deletedRecord: record } });
			this.hooks.emit(deleteEvent);
			if (!deleteEvent.defaultPrevented) this.#records.splice(index, 1);
		}
	}
	/**
	* Produces the next version of the given record by applying the `data` changes to it.
	* Re-applies the schema to the end record to ensure validity and apply user-defined transforms.
	*/
	async #produceRecord(prevRecord, updateData) {
		const logger = this.#logger.extend("produceRecord");
		logger.log("updating the record with options:", prevRecord, updateData);
		/**
		* @note Clone the previous record, preserving the symbols (so it's considered a record)
		* but stripping off relational keys (getters) to preserve the values of foreign records
		* at the moment of update.
		*/
		const frozenPrevRecord = cloneWithInternals(prevRecord, ({ key, descriptor }) => {
			return typeof key === "symbol" && descriptor.get == null;
		});
		invariant(isRecord(frozenPrevRecord), "Failed to update a record (%j): frozen previous record copy is not a record", prevRecord);
		const [maybeNextRecord, patches, inversePatches] = await create(prevRecord, updateData, {
			strict: false,
			enablePatches: true
		});
		Object.defineProperties(maybeNextRecord, {
			[kPrimaryKey]: {
				value: prevRecord[kPrimaryKey],
				enumerable: false,
				configurable: false
			},
			[kRelationMap]: {
				value: prevRecord[kRelationMap],
				enumerable: false,
				configurable: false
			}
		});
		invariant(isRecord(maybeNextRecord), "Failed to update a record (%j): a record produced by the draft is not a record", prevRecord);
		const patchesToUndo = [];
		for (let i = 0; i < patches.length; i++) {
			const patch = patches[i];
			if (!patch) continue;
			const updateEvent = new TypedEvent("update", { data: {
				prevRecord: frozenPrevRecord,
				nextRecord: maybeNextRecord,
				path: patch.path,
				prevValue: get(prevRecord, patch.path),
				nextValue: patch.value
			} });
			this.hooks.emit(updateEvent);
			if (updateEvent.defaultPrevented) {
				const inversePatch = inversePatches[i];
				invariant(inversePatch != null, "Failed to update a record (%j): missing inverse patch at index %d", prevRecord, i);
				patchesToUndo.push(inversePatch);
			}
		}
		const nextRecord = patchesToUndo.length > 0 ? apply(maybeNextRecord, patchesToUndo) : maybeNextRecord;
		logger.log("re-applying the schema...");
		const { sanitizedInitialValues } = this.#sanitizeInitialValues(nextRecord);
		const validationResult = await this.options.schema["~standard"].validate(sanitizedInitialValues);
		if (validationResult.issues) {
			console.error(validationResult.issues);
			throw new InvariantError("Failed to update record (%j): resulting record does not match the schema", frozenPrevRecord);
		}
		const finalRecord = validationResult.value;
		logger.log("schema re-applied!");
		const descriptors = Object.getOwnPropertyDescriptors(prevRecord);
		for (const key of Reflect.ownKeys(descriptors)) {
			const descriptor = descriptors[key];
			if (typeof key === "symbol" || typeof descriptor.get === "function") Object.defineProperty(finalRecord, key, descriptor);
		}
		return finalRecord;
	}
	/**
	* Returns a reproducible collection ID number based on the collection
	* creation order. Collection ID has to be reproducible across runtimes
	* to enable synchronization.
	*/
	#generateCollectionId() {
		collectionsCreated++;
		const seed = 0;
		const value = collectionsCreated.toString();
		let h1 = 3735928559 ^ seed, h2 = 1103547991 ^ seed;
		for (let i = 0, ch; i < value.length; i++) {
			ch = value.charCodeAt(i);
			h1 = Math.imul(h1 ^ ch, 2654435761);
			h2 = Math.imul(h2 ^ ch, 1597334677);
		}
		h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507);
		h1 ^= Math.imul(h2 ^ h2 >>> 13, 3266489909);
		h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507);
		h2 ^= Math.imul(h1 ^ h1 >>> 13, 3266489909);
		return 4294967296 * (2097151 & h2) + (h1 >>> 0);
	}
};

//#endregion
export { Collection, Many, Query, Relation, cloneWithInternals, createRelationBuilder, definePropertyAtPath, isObject, isRecord, kCollectionId, kPrimaryKey, kRelationMap, sortResults, toDeepEntries };