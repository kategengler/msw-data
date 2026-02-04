import { Emitter } from "rettime";

//#region src/hooks.ts
function createHooksEmitter() {
	return new Emitter();
}

//#endregion
export { createHooksEmitter };