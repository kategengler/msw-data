//#region src/logger.d.ts
declare class Logger {
  private readonly domain;
  constructor(domain: string);
  log(...args: Array<unknown>): void;
  warn(...args: Array<unknown>): void;
  trace(...args: Array<unknown>): void;
  extend(subdomain: string | number): Logger;
}
//#endregion
export { Logger };