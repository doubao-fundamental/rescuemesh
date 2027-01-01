'use strict';
const assert = require('assert');
const { createScenario, findPath, Simulation, runSimulation, benchmarkStrategies, STRATEGIES } =
  require('../src/engine.js');

// scenario shape + determinism of generation
const s1 = createScenario(90), s2 = createScenario(90);
assert.strictEqual(s1.victims.length, 90);
assert.strictEqual(s1.agents.length, 8);
assert.deepStrictEqual(s1.victims.map(v => [v.x, v.y]), s2.victims.map(v => [v.x, v.y]));
assert.ok(s1.victims.every(v => !s1.obstacles.has(v.x + ',' + v.y)), 'victim on obstacle');

// A*: same cell, straight line, walled-off goal
assert.deepStrictEqual(findPath(s1, { x: 2, y: 2 }, { x: 2, y: 2 }), []);
const open = { width: 5, height: 5, obstacles: new Set(['2,0', '2,1', '2,2', '2,3']) };
const p = findPath(open, { x: 0, y: 0 }, { x: 4, y: 0 });
assert.ok(p && p.length === 12, 'detour path length ' + (p && p.length)); // down 4, across 4, up 4
const walled = { width: 3, height: 3, obstacles: new Set(['1,0', '1,1', '1,2']) };
assert.strictEqual(findPath(walled, { x: 0, y: 0 }, { x: 2, y: 0 }), null);

// determinism + termination + accounting for every strategy
for (const strat of STRATEGIES) {
  const a = runSimulation(7, strat), b = runSimulation(7, strat);
  assert.deepStrictEqual(a, b, strat + ' not deterministic');
  assert.strictEqual(a.rescued + a.lost + a.waiting, 90);
  assert.ok(a.tick <= 400 && a.rescued > 0, strat + ' rescued none');
}

// no double-targeting during a run
const sim = new Simulation(11, 'auction');
for (let i = 0; i < 120 && !sim.done; i++) {
  sim.step();
  const targets = sim.scenario.agents.map(a => a.targetId).filter(v => v != null);
  assert.strictEqual(new Set(targets).size, targets.length, 'double target at tick ' + sim.tick);
}

// benchmark shape
const bench = benchmarkStrategies([1, 2, 3]);
for (const strat of STRATEGIES) assert.strictEqual(bench[strat].runs, 3);

console.log('ALL TESTS PASSED');
console.log(JSON.stringify(bench, null, 2));

// regression (BUG-SCAN-20261224): auction must not dispatch to a victim who
// would die during the rescue phase even though arrival beats the deadline
{
  const sim = new Simulation(7, 'auction');
  sim.scenario.obstacles.clear();
  sim.scenario.victims.forEach(v => { v.status = 'lost'; });
  const v = sim.scenario.victims[0];
  Object.assign(v, { x: 10, y: 2, severity: 3, status: 'waiting', deadline: 4 });
  sim.step();
  assert.ok(sim.scenario.agents.every(a => a.targetId !== v.id),
    'auction dispatched to victim who dies mid-rescue');
}
// regression: capacity sweep must not rescue through a rubble wall
{
  const sim = new Simulation(7, 'greedy');
  sim.scenario.victims.forEach(v => { v.status = 'lost'; });
  const truck = sim.scenario.agents[3];
  Object.assign(truck, { x: 5, y: 5, status: 'rescuing', rescueProgress: 1 });
  const v1 = sim.scenario.victims[0], v2 = sim.scenario.victims[1];
  Object.assign(v1, { x: 5, y: 5, severity: 1, status: 'waiting', deadline: 999 });
  Object.assign(v2, { x: 7, y: 5, severity: 3, status: 'waiting', deadline: 999 });
  truck.targetId = v1.id;
  sim.scenario.agents.forEach((x, i) => {
    if (i !== 3) { x.status = 'moving'; x.path = Array(50).fill({ x: x.x, y: x.y }); }
  });
  sim.scenario.obstacles = new Set(['6,4', '6,5', '6,6']);
  sim.step();
  assert.strictEqual(v1.status, 'rescued');
  assert.strictEqual(v2.status, 'waiting', 'sweep rescued through wall');
}
console.log('REGRESSION TESTS PASSED');
