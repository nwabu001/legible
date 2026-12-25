/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as audits from "../audits.js";
import type * as crons from "../crons.js";
import type * as engine from "../engine.js";
import type * as engineData from "../engineData.js";
import type * as http from "../http.js";
import type * as lib_agent from "../lib/agent.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_badge from "../lib/badge.js";
import type * as lib_compare from "../lib/compare.js";
import type * as lib_html from "../lib/html.js";
import type * as lib_llms from "../lib/llms.js";
import type * as lib_robots from "../lib/robots.js";
import type * as lib_url from "../lib/url.js";
import type * as sites from "../sites.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  audits: typeof audits;
  crons: typeof crons;
  engine: typeof engine;
  engineData: typeof engineData;
  http: typeof http;
  "lib/agent": typeof lib_agent;
  "lib/audit": typeof lib_audit;
  "lib/badge": typeof lib_badge;
  "lib/compare": typeof lib_compare;
  "lib/html": typeof lib_html;
  "lib/llms": typeof lib_llms;
  "lib/robots": typeof lib_robots;
  "lib/url": typeof lib_url;
  sites: typeof sites;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
