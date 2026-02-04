import { Query } from "./query-Z3b4Y1e2.js";
import { SortOptions } from "./sort-BjL_YttM.js";
import { Draft } from "mutative";
import { Emitter, TypedEvent } from "rettime";
import { StandardSchemaV1 } from "@standard-schema/spec";

//#region src/hooks.d.ts
type HookEventMap<Schema extends StandardSchemaV1> = {
  create: TypedEvent<{
    record: RecordType<StandardSchemaV1.InferOutput<Schema>>;
    initialValues?: StandardSchemaV1.InferInput<Schema>;
  }>;
  update: TypedEvent<{
    prevRecord: RecordType<StandardSchemaV1.InferOutput<Schema>>;
    nextRecord: RecordType<StandardSchemaV1.InferOutput<Schema>>;
    path: Array<symbol | string | number>;
    prevValue: unknown;
    nextValue: unknown;
  }>;
  delete: TypedEvent<{
    deletedRecord: RecordType<StandardSchemaV1.InferOutput<Schema>>;
  }>;
};
type HookEventListener<T extends Collection<any>, Hook extends keyof HookEventMap<Schema>, Schema extends StandardSchemaV1 = (T extends Collection<infer Schema> ? Schema : any)> = Emitter.ListenerType<T['hooks'], Hook>;
declare function createHooksEmitter<Schema extends StandardSchemaV1>(): Emitter<HookEventMap<Schema>>;
//#endregion
//#region src/utils.d.ts
/**
 * Checks if the given value is a plain object.
 */
declare function isObject(value: unknown): value is Record<string, any>;
/**
 * Checks if the given value is a record object.
 */
declare function isRecord(value: unknown): value is RecordType;
declare function definePropertyAtPath(target: Record<string | number | symbol, any>, path: Array<string | number | symbol>, descriptor: PropertyDescriptor): void;
type PropertyPath = Array<string | number | symbol>;
declare function toDeepEntries<V>(source: Record<string | symbol, V>, entryPredicate?: (value: unknown, path: PropertyPath) => boolean, parentPath?: PropertyPath): Array<[PropertyPath, V]>;
declare function cloneWithInternals<T>(value: T, predicate: (args: {
  key: string | symbol;
  descriptor: PropertyDescriptor;
}) => boolean): T;
//#endregion
//#region src/relation.d.ts
interface RelationDeclarationOptions {
  /**
   * Unique relation role to disambiguate between multiple relations
   * to the same target collection.
   */
  role?: string;
  /**
   * Marks this relation as unique.
   * Unique relations cannot reference foreign records that is already
   * associated with other owner records by the same relation.
   */
  unique?: boolean;
  /**
   * Decides how to handle the deletion of the referenced record.
   * - `cascade`: Delete all owner records referencing the deleted record.
   *
   * By default, removes the reference to the deleted record from the owner record.
   */
  onDelete?: 'cascade';
}
type RelationsFunction<T extends StandardSchemaV1.InferOutput<any>> = (builder: RelationBuilder) => RelationMapDefinition<T>;
type RelationMapDefinition<T extends StandardSchemaV1.InferOutput<any>> = T extends Array<infer V> ? RelationMapDefinition<V> : T extends Record<any, any> ? { [K in keyof T]?: RelationMapDefinition<T[K]> | (() => Relation) } : () => Relation;
interface RelationBuilder {
  one: (foreignCollection: Collection<any> | Array<Collection<any>>, options?: RelationDeclarationOptions) => () => Relation;
  many: (foreignCollection: Collection<any> | Array<Collection<any>>, options?: RelationDeclarationOptions) => () => Relation;
}
declare const createRelationBuilder: <Owner extends Collection<any>>(ownerCollection: Owner) => RelationBuilder;
declare abstract class Relation {
  #private;
  readonly ownerCollection: Collection<any>;
  /** The list of collecftions referenced by this relation. */
  readonly foreignCollections: Array<Collection<any>>;
  readonly options: RelationDeclarationOptions;
  foreignKeys: Set<string>;
  constructor(ownerCollection: Collection<any>, /** The list of collecftions referenced by this relation. */
  foreignCollections: Array<Collection<any>>, options?: RelationDeclarationOptions);
  get path(): PropertyPath;
  /**
   * Initializes the relation on the owner record.
   */
  initialize(record: RecordType, path: Array<string>, initialValues: unknown): void;
  abstract resolve(foreignKeys: Set<string>): unknown;
  abstract getDefaultValue(): unknown;
  /**
   * Returns a list of relations from the given foreign record
   * to the owner collection. Takes `role` into account.
   */
  getRelationsToOwner(foreignRecord: RecordType): Array<Relation>;
}
declare class Many extends Relation {
  private resolvedCache?;
  resolve(foreignKeys: Set<string>): unknown;
  getDefaultValue(): unknown;
}
//#endregion
//#region src/extensions/index.d.ts
interface Extension {
  /**
   * Name of your extension.
   */
  name: string;
  /**
   * A function that is called when your extension is applied by a collection.
   * @param collection Reference to the `Collection` instance that applies the extension.
   */
  extend: (collection: Collection<any>) => void;
}
/**
 * Creates a new extension.
 */
declare function defineExtension(options: Extension): Extension;
//#endregion
//#region src/collection.d.ts
type CollectionOptions<Schema extends StandardSchemaV1> = {
  /**
   * A [Standard Schema](https://standardschema.dev/) describing the records in this collection.
   */
  schema: Schema;
  /**
   * Extensions to apply to this collection.
   */
  extensions?: Array<Extension>;
};
interface PaginationOptions<Schema extends StandardSchemaV1> {
  /**
   * A reference to a record to use as a cursor to start the querying from.
   */
  cursor?: RecordType<StandardSchemaV1.InferOutput<Schema>>;
  /**
   * A number of matching records to take (after `skip`, if any).
   */
  take?: number;
  /**
   * A number of matching records to skip.
   */
  skip?: number;
}
interface UpdateOptions<T> {
  data: UpdateFunction<T>;
}
interface StrictOptions<Strict extends boolean = boolean> {
  /**
   * Throws an error if no records match the given query.
   */
  strict?: Strict;
}
type UpdateFunction<T> = (draft: Draft<T>) => Promise<void> | void;
type RecordType<V = Record<string, any>> = V & {
  [kPrimaryKey]: string;
  [kRelationMap]: Map<string, Relation>;
};
declare const kCollectionId: unique symbol;
declare const kPrimaryKey: unique symbol;
declare const kRelationMap: unique symbol;
/**
 * A collection of data.
 * @example
 * const users = new Collection({ schema: userSchema })
 */
declare class Collection<Schema extends StandardSchemaV1> {
  #private;
  private readonly options;
  private [kCollectionId];
  hooks: Emitter<HookEventMap<Schema>>;
  constructor(options: CollectionOptions<Schema>);
  /**
   * Creates a new record with the given values.
   * @param initialValues Initial values for the new record.
   * @return The created record.
   *
   * @example
   * await users.create({ id: 1, name: 'John' })
   */
  create(initialValues: StandardSchemaV1.InferInput<Schema>): Promise<RecordType<StandardSchemaV1.InferOutput<Schema>>>;
  /**
   * Creates multiple records using the given initial values factory.
   * @param count Number of records to create.
   * @param initialValuesFactory Factory function to generate initial values for each record.
   * @return Array of created records.
   *
   * @example
   * await users.createMany(5, (index) => ({ id: index + 1}))
   */
  createMany(count: number, initialValuesFactory: (index: number) => StandardSchemaV1.InferInput<Schema>): Promise<Array<RecordType<StandardSchemaV1.InferOutput<Schema>>>>;
  /**
   * Returns the first record matching the query.
   * If no query is provided, returns the first record in the collection.
   * @example
   * users.findFirst((q) => q.where({ id: 123 }))
   */
  findFirst<Strict extends boolean>(predicate?: ((query: Query<StandardSchemaV1.InferOutput<Schema>>) => Query<any>) | Query<StandardSchemaV1.InferOutput<Schema>>, options?: StrictOptions<Strict>): Strict extends true ? RecordType<StandardSchemaV1.InferOutput<Schema>> : RecordType<StandardSchemaV1.InferOutput<Schema>> | undefined;
  /**
   * Returns all records matching the query.
   * If no query is provided, returns all records in the collection.
   * @example
   * users.findMany((q) => q.where({ subscribed: false }))
   */
  findMany(predicate?: ((query: Query<StandardSchemaV1.InferOutput<Schema>>) => Query<any>) | Query<StandardSchemaV1.InferOutput<Schema>>, options?: PaginationOptions<Schema> & SortOptions<Schema> & StrictOptions): Array<RecordType<StandardSchemaV1.InferOutput<Schema>>>;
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
  update<Strict extends boolean>(predicate: ((query: Query<StandardSchemaV1.InferOutput<Schema>>) => Query<any>) | Query<StandardSchemaV1.InferOutput<Schema>> | RecordType<StandardSchemaV1.InferOutput<Schema>>, options: UpdateOptions<StandardSchemaV1.InferOutput<Schema>> & StrictOptions<Strict>): Promise<Strict extends true ? RecordType<StandardSchemaV1.InferOutput<Schema>> : RecordType<StandardSchemaV1.InferOutput<Schema>> | undefined>;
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
  updateMany(predicate: ((query: Query<StandardSchemaV1.InferOutput<Schema>>) => Query<any>) | Query<StandardSchemaV1.InferOutput<Schema>>, options: UpdateOptions<StandardSchemaV1.InferOutput<Schema>> & SortOptions<Schema> & StrictOptions): Promise<Array<RecordType<StandardSchemaV1.InferOutput<Schema>>>>;
  /**
   * Deletes the first record matching the query.
   * @example
   * users.delete((q) => q.where({ id: 123 }))
   */
  delete<Strict extends boolean>(predicate: ((query: Query<StandardSchemaV1.InferOutput<Schema>>) => Query<any>) | Query<StandardSchemaV1.InferOutput<Schema>> | RecordType<StandardSchemaV1.InferOutput<Schema>>, options?: StrictOptions<Strict>): Strict extends true ? RecordType<StandardSchemaV1.InferOutput<Schema>> : RecordType<StandardSchemaV1.InferOutput<Schema>> | undefined;
  /**
   * Deletes all records matching the query.
   * @example
   * users.deleteMany((q) => q.where({ subscribed: false }))
   */
  deleteMany(predicate: ((query: Query<StandardSchemaV1.InferOutput<Schema>>) => Query<any>) | Query<StandardSchemaV1.InferOutput<Schema>>, options?: SortOptions<Schema> & StrictOptions): Array<RecordType<StandardSchemaV1.InferOutput<Schema>>>;
  /**
   * Returns the total number of records in this collection.
   * @example
   * const users = new Collection({ schema })
   * await users.create({ id: 1, name: 'John' })
   * users.count() // 1
   */
  count(): number;
  /**
   * Returns a list of all records from this collection.
   */
  all(): Array<RecordType<StandardSchemaV1.InferOutput<Schema>>>;
  /**
   * Deletes all the records in this collection.
   */
  clear(): void;
  /**
   * Defines relations for the records in this collection.
   * @example
   * users.defineRelations(({ many }) => ({
   *   posts: many(posts),
   * }))
   */
  defineRelations(resolver: RelationsFunction<StandardSchemaV1.InferOutput<Schema>>): void;
}
//#endregion
export { Collection, CollectionOptions, Extension, HookEventListener, HookEventMap, Many, PaginationOptions, PropertyPath, RecordType, Relation, RelationBuilder, RelationDeclarationOptions, RelationsFunction, UpdateFunction, UpdateOptions, cloneWithInternals, createHooksEmitter, createRelationBuilder, defineExtension, definePropertyAtPath, isObject, isRecord, kCollectionId, kPrimaryKey, kRelationMap, toDeepEntries };