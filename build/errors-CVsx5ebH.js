//#region src/errors.ts
let OperationErrorCodes = /* @__PURE__ */ function(OperationErrorCodes$1) {
	OperationErrorCodes$1["UNEXPECTED_ERROR"] = "UNEXPECTED_ERROR";
	OperationErrorCodes$1["INVALID_INITIAL_VALUES"] = "INVALID_INITIAL_VALUES";
	OperationErrorCodes$1["STRICT_QUERY_WITHOUT_RESULTS"] = "STRICT_QUERY_WITHOUT_RESULTS";
	return OperationErrorCodes$1;
}({});
var OperationError = class OperationError extends Error {
	static for(code) {
		return (message) => {
			return new OperationError(message, code);
		};
	}
	constructor(message, code, cause) {
		super(message);
		this.code = code;
		this.cause = cause;
	}
};
let RelationErrorCodes = /* @__PURE__ */ function(RelationErrorCodes$1) {
	RelationErrorCodes$1["RELATION_NOT_READY"] = "RELATION_NOT_READY";
	RelationErrorCodes$1["UNEXPECTED_SET_EXPRESSION"] = "UNEXPECTED_SET_EXPRESSION";
	RelationErrorCodes$1["INVALID_FOREIGN_RECORD"] = "INVALID_FOREIGN_RECORD";
	RelationErrorCodes$1["FORBIDDEN_UNIQUE_CREATE"] = "FORBIDDEN_UNIQUE_CREATE";
	RelationErrorCodes$1["FORBIDDEN_UNIQUE_UPDATE"] = "FORBIDDEN_UNIQUE_UPDATE";
	return RelationErrorCodes$1;
}({});
var RelationError = class RelationError extends Error {
	static for(code, details) {
		return (message) => {
			return new RelationError(message, code, details);
		};
	}
	constructor(message, code, details) {
		super(message);
		this.code = code;
		this.details = details;
	}
};

//#endregion
export { OperationError, OperationErrorCodes, RelationError, RelationErrorCodes };