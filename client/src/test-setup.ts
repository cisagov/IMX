import "fake-indexeddb/auto";

// Angular's unit builder derives compiler roots from tests and setup files.
// Preserve the application NgModule scopes and polyfill type checking in that graph
// without instantiating the application module in individual TestBed fixtures.
export type { AppModule } from "./app/app.module";
export type * from "./polyfills";
