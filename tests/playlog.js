// Play tracking: durations freeze while the page is hidden, modes split
// a visit, and pruning keeps all-time totals. No browser.
// Run: node tests/playlog.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../lib/playlog.js'), 'utf8');

function harness(initial, start) {
  const map = new Map(Object.entries(initial || {}));
  const context = vm.createContext({
    clock: start || Date.parse('2026-11-26T15:00:00'),
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    },
    Date, Math, JSON, Number, Object, String, Array,
  });
  vm.runInContext(source, context);
  vm.runInContext('LawsonPlay._setNow(() => clock)', context);
  return {
    map,
    advance(ms) { context.clock += ms; },
    play: context.LawsonPlay,
  };
}

// Hidden time does not count, and a short lock continues the same visit.
{
  const h = harness();
  h.play.enter('pop', 'free');
  h.advance(5000);
  h.play.setHidden(true);
  const frozen = h.play.snapshot().ranges.all.ms;
  assert.ok(frozen >= 5000 && frozen < 6000, `visible time should be about 5s, got ${frozen}`);
  h.advance(60000);
  assert.equal(h.play.snapshot().ranges.all.ms, frozen, 'a locked screen must not add time');
  h.play.setHidden(false);
  h.advance(2000);
  const resumed = h.play.snapshot().ranges.all.ms;
  assert.ok(resumed >= frozen + 2000, `resume should keep counting, got ${resumed}`);
  assert.equal(h.play.snapshot().ranges.all.sessions, 1, 'a short lock stays one session');
  const pop = h.play.snapshot().ranges.all.games.find((g) => g.id === 'pop');
  assert.ok(pop, 'pop should be listed');
  assert.equal(pop.plays, 1);
  assert.ok(pop.modes.some((m) => m.id === 'free' && m.plays === 1));
}

// Waiting on the menu counts for the visit, not for the next game.
{
  const h = harness();
  h.play.enter('pop', 'free');
  h.advance(1000);
  h.play.leave();
  h.advance(5000);
  h.play.enter('piano', 'Free play');
  h.advance(1000);
  h.play.leave();
  const all = h.play.snapshot().ranges.all;
  const piano = all.games.find((g) => g.id === 'piano');
  const pop = all.games.find((g) => g.id === 'pop');
  assert.equal(piano.plays, 1);
  assert.ok(piano.ms >= 1000 && piano.ms < 2000, `piano should be the second stretch only, got ${piano.ms}`);
  assert.ok(pop.ms >= 1000 && pop.ms < 2000, `pop should stay at its own stretch, got ${pop.ms}`);
  assert.ok(all.ms >= 7000 && all.ms < 8000, `the visit keeps the menu wait, got ${all.ms}`);
}

// A long gap closes the visit. Switching mode splits time and plays.
{
  const h = harness();
  h.play.enter('pop', '');
  h.play.setMode('free');
  h.advance(1000);
  h.play.setMode('letters');
  h.advance(2000);
  h.play.setMode('letters'); // same mode does not split
  h.advance(1000);
  h.play.leave();
  h.play.onPageHide();
  const held = h.play.snapshot().ranges.all.ms;
  h.advance(30000);
  assert.equal(h.play.snapshot().ranges.all.ms, held, 'pagehide must freeze the clock');
  h.advance(h.play.limits.resumeGapMs);
  h.play.setHidden(false);
  h.advance(1000);
  const all = h.play.snapshot().ranges.all;
  const pop = all.games.find((g) => g.id === 'pop');
  assert.ok(pop.ms >= 4000, `pop should keep both modes, got ${pop.ms}`);
  const free = pop.modes.find((m) => m.id === 'free');
  const abc = pop.modes.find((m) => m.id === 'letters');
  assert.equal(free.plays, 1);
  assert.ok(free.ms >= 1000 && free.ms < 2000, `free mode about 1s, got ${free.ms}`);
  assert.equal(abc.plays, 1);
  assert.ok(abc.ms >= 3000, `ABC should include both stretches, got ${abc.ms}`);
  assert.equal(all.sessions, 2, 'the gap starts a second session');
}

// A tap-and-leave under half a second is not a play. Other saved keys stay.
{
  const h = harness({
    'lawson:kidName': 'Lawson',
    'lawson:popBest': '12',
    'lawson:stickers': '["finder"]',
  });
  h.play.enter('whack', '');
  h.advance(200);
  h.play.leave();
  assert.equal(h.play.snapshot().ranges.all.plays, 0);
  h.play.reset();
  assert.equal(h.map.get('lawson:kidName'), 'Lawson');
  assert.equal(h.map.get('lawson:popBest'), '12');
  assert.equal(h.map.get('lawson:stickers'), '["finder"]');
  assert.equal(h.play.snapshot().ranges.all.plays, 0);
  assert.equal(h.play.snapshot().days.length, 7);
  assert.equal(h.play.snapshot().days.every((d) => d.ms === 0), true);
  const exported = h.play.exportJson();
  assert.equal(exported.includes('Lawson'), false, 'export must not contain the kid name');
  assert.equal(exported.includes('popBest'), false);
}

// Corrupt storage is replaced; neighbouring keys are left alone.
{
  const h = harness({
    'lawson:playlog': '{not json',
    'lawson:kidName': 'Lawson',
    'lawson:farmBest': '4',
  });
  h.play.enter('farm', '');
  h.advance(1500);
  h.play.leave();
  const saved = JSON.parse(h.map.get('lawson:playlog'));
  assert.equal(saved.v, 1);
  assert.equal(saved.totals.plays, 1);
  assert.equal(h.map.get('lawson:kidName'), 'Lawson');
  assert.equal(h.map.get('lawson:farmBest'), '4');
}

// Detail is capped, all-time totals are not.
{
  const h = harness();
  for (let i = 0; i < 65; i++) {
    h.play.enter('find', i % 2 ? 'letters' : 'free');
    h.advance(2000);
    h.play.leave();
    h.play.setHidden(true);
    h.advance(h.play.limits.resumeGapMs);
    h.play.setHidden(false);
  }
  const saved = JSON.parse(h.play.exportJson());
  assert.ok(saved.sessions.length <= h.play.limits.maxSessions, `sessions ${saved.sessions.length}`);
  assert.equal(saved.totals.plays, 65);
  assert.equal(saved.totals.sessions, 65);
  assert.ok(saved.totals.ms >= 65 * 2000);
  const today = h.play.snapshot().ranges.today;
  assert.equal(today.plays, 65);
  assert.equal(h.play.snapshot().recent.length <= 8, true);
}

// Today vs an older day.
{
  const h = harness();
  h.play.enter('story', '');
  h.play.setMode('The Little Duck');
  h.advance(3000);
  h.play.leave();
  h.play.setHidden(true);
  h.advance(h.play.limits.resumeGapMs);
  h.play.setHidden(false);
  h.play.setHidden(true);
  h.advance(2 * 86400000);
  h.play.setHidden(false);
  h.play.enter('piano', 'Free play');
  h.advance(4000);
  h.play.setMode('Twinkle Twinkle');
  h.advance(2000);
  const snap = h.play.snapshot();
  const today = snap.ranges.today;
  const week = snap.ranges.week;
  assert.equal(today.games.some((g) => g.id === 'story'), false, 'a two-day-old story is not today');
  assert.ok(today.games.some((g) => g.id === 'piano'));
  assert.ok(week.games.some((g) => g.id === 'story'), 'the story is still inside 7 days');
  assert.ok(week.ms >= today.ms);
  assert.equal(snap.days.length, 7, 'a week is seven daily bars');
  assert.ok(snap.days[6].ms >= 6000, 'today is the last bar');
  assert.ok(snap.days.some((d, i) => i < 6 && d.ms >= 3000), 'an older day keeps its own bar');
  const sum = snap.days.reduce((n, d) => n + d.ms, 0);
  assert.ok(Math.abs(sum - week.ms) < 5, `daily bars ${sum} should match the 7-day total ${week.ms}`);
}

// Milestones and the recent-game list Play Again uses. Hello is not a room.
{
  const h = harness();
  const empty = h.play.milestones();
  assert.equal(empty.firstGame, false);
  assert.equal(empty.fiveGames, false);
  assert.equal(empty.rooms, 0);
  assert.equal(empty.allRooms, false);
  assert.equal(empty.favorite, '');
  assert.deepEqual(Array.from(h.play.recentGameIds(3)), []);
  ['pop', 'whack', 'find', 'cook', 'dino'].forEach((id) => {
    h.play.enter(id, '');
    h.advance(800);
  });
  h.play.enter('dollhouse', 'Hello');
  h.advance(800);
  h.play.setMode('Dollhouse');
  h.advance(800);
  ['Kitchen', 'Craft Room', 'Music Room', 'Bathroom', 'Fairy Tail Garden', 'Playroom', 'Bedroom'].forEach((mode) => {
    h.play.setMode(mode);
    h.advance(800);
  });
  h.play.leave();
  const done = h.play.milestones();
  assert.equal(done.firstGame, true);
  assert.equal(done.fiveGames, true);
  assert.equal(done.rooms, 7);
  assert.equal(done.allRooms, true);
  assert.equal(done.favorite, 'dollhouse');
  const recent = Array.from(h.play.recentGameIds(3));
  assert.deepEqual(recent, ['dollhouse', 'dino', 'cook']);
  assert.equal(JSON.stringify(done).includes('<'), false);
}

// A reload must keep the visit on the day it happened. Date.now() is past
// 1e12 ms (9 Sep 2001); clamping a timestamp there dated the visit then
// and the 90-day prune removed it, so Today showed the plays and 0 sessions.
{
  const h = harness();
  h.play.enter('pop', 'free');
  h.advance(1500);
  h.play.leave();
  h.play.enter('piano', 'Free play');
  h.advance(1500);
  h.play.leave();
  h.play.onPageHide();
  const stored = JSON.parse(h.map.get('lawson:playlog'));
  assert.ok(stored.open && stored.open.start > 1e12, 'the open visit keeps a real timestamp');
  const h2 = harness({ 'lawson:playlog': h.map.get('lawson:playlog') });
  const snap = h2.play.snapshot();
  const today = snap.ranges.today;
  const pop = today.games.find((g) => g.id === 'pop');
  const piano = today.games.find((g) => g.id === 'piano');
  assert.equal(pop && pop.plays, 1, 'pop stays one play after reload');
  assert.equal(piano && piano.plays, 1, 'piano stays one play after reload');
  assert.equal(today.plays, 2);
  assert.equal(today.sessions, 1, 'today keeps the visit after reload');
  assert.equal(snap.ranges.week.sessions, 1);
  assert.equal(snap.ranges.all.sessions, 1);
  assert.equal(snap.ranges.all.plays, 2);
  const recent = snap.recent[0];
  assert.ok(recent && recent.start > 1e12, `the visit stays in 2026, got ${recent && recent.start}`);
  assert.equal(new Date(recent.start).getFullYear(), 2026);
  const saved = JSON.parse(h2.map.get('lawson:playlog'));
  assert.ok(saved.sessions[0].start > 1e12, 'the stored visit is not rewritten to 2001');
}

// A log from before the version field, plus a high score stored as a
// string. Both have to come back. Neighbouring keys stay put.
{
  const h = harness({
    'lawson:playlog': JSON.stringify({
      totals: { ms: 4000, sessions: 1, plays: 2, games: { pop: { ms: 4000, plays: 2, modes: { free: { ms: 4000, plays: 2 } } } } },
      sessions: [{ id: 's-old', start: 1735689600000, end: 1735689604000, ms: 4000, plays: [{ game: 'pop', mode: 'free', ms: 4000 }] }],
    }),
    'lawson:popBest': '9',
    'lawson:kidName': 'Lawson',
  });
  const all = h.play.snapshot().ranges.all;
  assert.equal(all.plays, 2, 'an unversioned log still counts its plays');
  assert.equal(all.ms, 4000);
  const pop = all.games.find((g) => g.id === 'pop');
  assert.equal(pop && pop.plays, 2);
  assert.equal(pop.modes.find((m) => m.id === 'free').plays, 2);
  assert.equal(h.map.get('lawson:popBest'), '9', 'an older high score string is left readable');
  assert.equal(h.map.get('lawson:kidName'), 'Lawson');
}

// A visit that runs past midnight stays on the day it started.
// Today must not inherit the plays or the minutes, and the chart
// bar for the start day must still match the 7-day total.
{
  const start = new Date(2026, 10, 26, 23, 50, 0).getTime();
  const h = harness(null, start);
  h.play.enter('pop', 'free');
  h.advance(20 * 60 * 1000);
  const snap = h.play.snapshot();
  assert.equal(snap.ranges.today.plays, 0, 'after midnight, today does not take the visit\'s play');
  assert.equal(snap.ranges.today.sessions, 0, 'after midnight, today does not take the visit');
  assert.equal(snap.ranges.today.ms, 0, 'after midnight, today does not take the visit\'s minutes');
  assert.equal(snap.ranges.today.games.length, 0);
  assert.equal(snap.ranges.week.plays, 1);
  assert.equal(snap.ranges.week.sessions, 1);
  assert.ok(snap.ranges.week.ms >= 20 * 60 * 1000, 'the week keeps the whole visit');
  const pop = snap.ranges.week.games.find((g) => g.id === 'pop');
  assert.equal(pop && pop.plays, 1);
  assert.equal(snap.ranges.all.plays, 1);
  assert.equal(snap.ranges.all.sessions, 1);
  const sum = snap.days.reduce((n, d) => n + d.ms, 0);
  assert.ok(Math.abs(sum - snap.ranges.week.ms) < 5, `bars ${sum} should match the week ${snap.ranges.week.ms}`);
  assert.ok(snap.days[5].ms >= 20 * 60 * 1000, 'the start day\'s bar keeps the visit');
  assert.equal(snap.days[6].ms, 0, 'today\'s bar stays empty');
  h.play.noteRound();
  const withRound = h.play.snapshot();
  assert.equal(withRound.ranges.today.games.length, 0, 'a round after midnight stays on the visit');
  assert.equal(withRound.ranges.week.games.find((g) => g.id === 'pop').rounds, 1);

  h.play.onPageHide();
  const saved = h.map.get('lawson:playlog');
  const morning = new Date(2026, 10, 27, 8, 0, 0).getTime();
  const h2 = harness({ 'lawson:playlog': saved }, morning);
  const reloaded = h2.play.snapshot();
  assert.equal(reloaded.ranges.today.plays, 0, 'a reload in the morning does not move the play to today');
  assert.equal(reloaded.ranges.today.sessions, 0);
  assert.equal(reloaded.ranges.all.plays, 1);
  assert.equal(reloaded.ranges.all.sessions, 1);
  assert.equal(reloaded.ranges.all.games.find((g) => g.id === 'pop').rounds, 1, 'the round survives the reload');
  assert.equal(reloaded.ranges.week.sessions, 1);
  assert.ok(reloaded.ranges.week.ms >= 20 * 60 * 1000);
}

console.log('PASS: play log — hidden time, modes, reset, prune, today/7-day, milestones, reload, midnight');
