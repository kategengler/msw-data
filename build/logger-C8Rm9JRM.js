//#region src/logger.ts
var Logger = class Logger {
	constructor(domain) {
		this.domain = domain;
	}
	log(...args) {}
	warn(...args) {}
	trace(...args) {}
	extend(subdomain) {
		return new Logger(`${this.domain}] [${subdomain}`);
	}
};

//#endregion
export { Logger };