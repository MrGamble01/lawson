// GET /api/stats?site=lawson
// { site, truncated, games: [{ id, plays, totalMs, medianMs }] }
// Sorted by total active time, then by plays. Device ids are not included.
"use strict";

const { handleStats } = require("../server/play-store");

module.exports = handleStats;
