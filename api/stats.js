// GET /api/stats?site=lawson
// {
//   site, truncated,
//   devices: { desktop, mobile, unknown },
//   deviceClasses: { phone, tablet, laptop, desktop, unknown },
//   games: [{ id, plays, totalMs, medianMs, devices, deviceClasses }]
// }
// devices.desktop is laptop + desktop. devices.mobile is phone + tablet.
// Unknown stays out of both. Each bucket is { plays, totalMs }.
// Games are sorted by total active time, then by plays. Device ids are not included.
"use strict";

const { handleStats } = require("../server/play-store");

module.exports = handleStats;
