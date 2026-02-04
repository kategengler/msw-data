import { Collection, Extension, PropertyPath, RecordType } from "../collection-cOBwYa7q.js";
import "../query-Z3b4Y1e2.js";
import "../sort-BjL_YttM.js";

//#region src/extensions/persist.d.ts
declare const METADATA_KEY = "__metadata__";
interface SerializedRecord {
  [key: string]: unknown;
  [METADATA_KEY]: RecordMetadata;
}
interface RecordMetadata {
  primaryKey: string;
  relations: Array<{
    path: PropertyPath;
    foreignKeys: Array<string>;
  }>;
}
/**
 * Persists the collection between page reloads.
 */
declare function persist(): Extension;
declare function serializeRecord(record: RecordType): SerializedRecord;
declare function deserializeRecord(record: SerializedRecord): Record<string, any>;
declare function createFromSerializedRecord(collection: Collection<any>, serializedRecord: SerializedRecord): Promise<RecordType>;
//#endregion
export { SerializedRecord, createFromSerializedRecord, deserializeRecord, persist, serializeRecord };