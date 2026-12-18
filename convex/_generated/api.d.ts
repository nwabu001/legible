/* eslint-disable */
/** Placeholder written before the first `npx convex dev`; Convex regenerates this file. */
import type * as audits from "../audits.js";
import type * as crons from "../crons.js";
import type * as engine from "../engine.js";
import type * as engineData from "../engineData.js";
import type * as http from "../http.js";
import type * as sites from "../sites.js";
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  audits: typeof audits;
  crons: typeof crons;
  engine: typeof engine;
  engineData: typeof engineData;
  http: typeof http;
  sites: typeof sites;
}>;

export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
