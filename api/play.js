// POST /api/play
// Body: { site, gameId, startedAt, durationMs, deviceClass, deviceId, eventId }
// site is "lawson" or "eureka". No cookies. The read-write token stays here.
"use strict";

const { handlePlay } = require("../server/play-store");

module.exports = handlePlay;
