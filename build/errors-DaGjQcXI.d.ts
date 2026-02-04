import { Collection, PropertyPath, RelationDeclarationOptions } from "./collection-cOBwYa7q.js";

//#region src/errors.d.ts
declare enum OperationErrorCodes {
  UNEXPECTED_ERROR = "UNEXPECTED_ERROR",
  INVALID_INITIAL_VALUES = "INVALID_INITIAL_VALUES",
  STRICT_QUERY_WITHOUT_RESULTS = "STRICT_QUERY_WITHOUT_RESULTS",
}
declare class OperationError extends Error {
  readonly code: OperationErrorCodes;
  readonly cause?: unknown | undefined;
  static for(code: OperationErrorCodes): (message: string) => OperationError;
  constructor(message: string, code: OperationErrorCodes, cause?: unknown | undefined);
}
declare enum RelationErrorCodes {
  RELATION_NOT_READY = "RELATION_NOT_READY",
  UNEXPECTED_SET_EXPRESSION = "UNEXPECTED_SET_EXPRESSION",
  INVALID_FOREIGN_RECORD = "INVALID_FOREIGN_RECORD",
  FORBIDDEN_UNIQUE_CREATE = "FORBIDDEN_UNIQUE_CREATE",
  FORBIDDEN_UNIQUE_UPDATE = "FORBIDDEN_UNIQUE_UPDATE",
}
interface RelationErrorDetails {
  path: PropertyPath;
  ownerCollection: Collection<any>;
  foreignCollections: Array<Collection<any>>;
  options: RelationDeclarationOptions;
}
declare class RelationError extends Error {
  readonly code: RelationErrorCodes;
  readonly details: RelationErrorDetails;
  static for(code: RelationErrorCodes, details: RelationErrorDetails): (message: string) => RelationError;
  constructor(message: string, code: RelationErrorCodes, details: RelationErrorDetails);
}
//#endregion
export { OperationError, OperationErrorCodes, RelationError, RelationErrorCodes, RelationErrorDetails };