import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Every Monday at 06:00 UTC, re-audit the sites people asked Legible to watch.
crons.weekly("re-audit watched sites", { dayOfWeek: "monday", hourUTC: 6, minuteUTC: 0 }, internal.sites.reauditWatched, {});

// Fail audits whose action crashed or timed out, so no report spins forever.
crons.interval("sweep stuck audits", { minutes: 15 }, internal.audits.sweepStuck, {});

export default crons;
