import { StandardSchemaV1 } from "@standard-schema/spec";

//#region src/sort.d.ts
type SortDirection = 'asc' | 'desc';
interface SortOptions<Schema extends StandardSchemaV1> {
  orderBy?: OrderBy<Schema>;
}
type OrderBy<Schema extends StandardSchemaV1, T = StandardSchemaV1.InferOutput<Schema>> = NonNullable<T> extends Array<infer V> ? OrderBy<Schema, V> : NonNullable<T> extends Record<any, any> ? { [K in keyof T]?: OrderBy<Schema, T[K]> } : SortDirection;
declare function sortResults<Schema extends StandardSchemaV1>(sortOptions: SortOptions<Schema>, data: Array<StandardSchemaV1.InferOutput<Schema>>): void;
//#endregion
export { SortDirection, SortOptions, sortResults };