//#region src/query.d.ts
type Condition<T> = NonNullable<T> extends Array<infer V> ? Condition<V> | PredicateFunction<T> | Extract<V, null | undefined> : T extends Record<any, any> ? { [K in keyof T]?: NonNullable<T[K]> extends Array<infer V> ? Condition<V> | PredicateFunction<T[K]> | Extract<T[K], null | undefined> : NonNullable<T[K]> extends Record<any, any> ? Condition<T[K]> | Extract<T[K], null | undefined> : T[K] | PredicateFunction<T[K]> } : never;
type PredicateFunction<T> = (value: T) => boolean;
declare class Query<T> {
  #private;
  constructor(predicate?: PredicateFunction<NoInfer<T>>);
  test(value: T): boolean;
  where(condition: Condition<T>): Query<T>;
  and(...conditions: Array<Query<T> | Condition<T>>): Query<T>;
  or(...conditions: Array<Query<T> | Condition<T>>): Query<T>;
}
//#endregion
export { Condition, PredicateFunction, Query };