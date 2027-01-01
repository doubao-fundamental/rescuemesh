/* RescueMesh engine — deterministic multi-agent disaster-response simulation.
   UMD: Node (module.exports) + browser (window.RescueMesh). No dependencies.
   NOTE: skeleton written 2026-12-22 pre-competition; substantial development
   must happen inside 2027-01-01..03-31 window per rules (see PLAN.md). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RescueMesh = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STRATEGIES = ['greedy', 'triage', 'auction'];
  const WEIGHT = { 1: 1, 2: 3, 3: 6 };
  const key = (x, y) => x + ',' + y;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createScenario(seed, opts = {}) {
    const width = opts.width || 36, height = opts.height || 24;
    const victimCount = opts.victimCount || 90;
    const obstacleRate = opts.obstacleRate != null ? opts.obstacleRate : 0.10;
    const rng = mulberry32(seed);
    const depot = { x: 2, y: 2 };
    const obstacles = new Set(), obstacleList = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (Math.abs(x - depot.x) + Math.abs(y - depot.y) <= 3) continue;
      if (rng() < obstacleRate) { obstacles.add(key(x, y)); obstacleList.push({ x, y }); }
    }
    const free = (x, y) => x >= 0 && y >= 0 && x < width && y < height && !obstacles.has(key(x, y));
    // 5 victim clusters (collapsed buildings), severity skewed critical near centre
    const clusters = [];
    for (let i = 0; i < 5; i++) clusters.push({ x: 5 + Math.floor(rng() * (width - 8)), y: 3 + Math.floor(rng() * (height - 6)) });
    const victims = [], used = new Set([key(depot.x, depot.y)]);
    let guard = 0;
    while (victims.length < victimCount && guard++ < 5000) {
      const c = clusters[Math.floor(rng() * clusters.length)];
      const x = c.x + Math.floor((rng() + rng() - 1) * 4);
      const y = c.y + Math.floor((rng() + rng() - 1) * 4);
      if (!free(x, y) || used.has(key(x, y))) continue;
      used.add(key(x, y));
      const r = rng();
      const severity = r < 0.25 ? 3 : r < 0.6 ? 2 : 1;
      const dlScale = opts.deadlineScale != null ? opts.deadlineScale : 1;
      const deadline = Math.max(5, Math.floor(dlScale * (severity === 3 ? 30 + Math.floor(rng() * 35)
        : severity === 2 ? 55 + Math.floor(rng() * 45) : 90 + Math.floor(rng() * 65))));
      victims.push({ id: victims.length, x, y, severity, deadline, status: 'waiting', rescuedTick: null });
    }
    const specs = [['drone', 3, 1], ['drone', 3, 1], ['drone', 3, 1],
      ['truck', 1, 4], ['truck', 1, 4], ['truck', 1, 4], ['medic', 2, 2], ['medic', 2, 2]];
    const starts = [[2, 2], [3, 2], [2, 3], [1, 2], [2, 1], [3, 3], [1, 3], [3, 1]];
    const agents = specs.map((s, i) => ({
      id: i, type: s[0], speed: s[1], capacity: s[2],
      x: starts[i][0], y: starts[i][1],
      status: 'idle', targetId: null, path: [], rescueProgress: 0, distance: 0,
    }));
    return { seed, width, height, obstacles, obstacleList, depot, victims, agents, clusters };
  }

  function findPath(scenario, start, goal) {
    const { width, height, obstacles } = scenario;
    if (goal.x < 0 || goal.y < 0 || goal.x >= width || goal.y >= height) return null;
    if (obstacles.has(key(goal.x, goal.y))) return null;
    if (start.x === goal.x && start.y === goal.y) return [];
    const h = (x, y) => Math.abs(x - goal.x) + Math.abs(y - goal.y);
    const open = [{ x: start.x, y: start.y, g: 0, f: h(start.x, start.y), parent: null }];
    const best = new Map([[key(start.x, start.y), 0]]);
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur.x === goal.x && cur.y === goal.y) {
        const path = [];
        for (let n = cur; n.parent; n = n.parent) path.unshift({ x: n.x, y: n.y });
        return path;
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx, ny = cur.y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || obstacles.has(key(nx, ny))) continue;
        const g = cur.g + 1;
        if (best.has(key(nx, ny)) && best.get(key(nx, ny)) <= g) continue;
        best.set(key(nx, ny), g);
        open.push({ x: nx, y: ny, g, f: g + h(nx, ny), parent: cur });
      }
    }
    return null;
  }

  class Simulation {
    constructor(seed, strategy = 'auction', opts = {}) {
      if (!STRATEGIES.includes(strategy)) throw new Error('unknown strategy: ' + strategy);
      this.seed = seed; this.strategy = strategy;
      this.scenario = createScenario(seed, opts);
      this.tick = 0; this.history = [{ tick: 0, rescued: 0, lost: 0 }];
      this.unreachable = new Set(); // "agentId:victimId" pairs with no path
    }
    _candidates(agent) {
      const taken = new Set(this.scenario.agents.map(a => a.targetId).filter(v => v != null));
      return this.scenario.victims.filter(v =>
        v.status === 'waiting' && !taken.has(v.id) && !this.unreachable.has(agent.id + ':' + v.id));
    }
    _assignOne(agent, victim) {
      const path = findPath(this.scenario, agent, victim);
      if (!path) { this.unreachable.add(agent.id + ':' + victim.id); return false; }
      agent.targetId = victim.id; agent.path = path; agent.status = 'moving'; agent.rescueProgress = 0;
      return true;
    }
    _assign() {
      const idle = () => this.scenario.agents.filter(a => a.status === 'idle');
      if (this.strategy === 'auction') {
        // Global auction: repeatedly commit the lowest-bid (agent, victim) pair.
        // Bid prices travel time against severity value, deadline urgency, capacity.
        for (;;) {
          let bestPair = null;
          for (const agent of idle()) for (const v of this._candidates(agent)) {
            const path = findPath(this.scenario, agent, v);
            if (!path) { this.unreachable.add(agent.id + ':' + v.id); continue; }
            const eta = Math.ceil(path.length / agent.speed);
            // Completion tick, not arrival: agent moves the tick it is assigned,
            // then rescue takes severity*2 further ticks; victim dies at the
            // first tick > deadline. Arriving by the deadline is not enough.
            const completion = this.tick + Math.max(eta - 1, 0) + v.severity * 2;
            const slack = v.deadline - completion;
            if (slack < 0) continue; // cannot finish rescue in time; don't waste the agent
            const bid = eta - WEIGHT[v.severity] * 6 - agent.capacity * 1.5 - Math.max(0, 40 - slack) * 0.3;
            if (!bestPair || bid < bestPair.bid) bestPair = { agent, v, path, bid };
          }
          if (!bestPair) break;
          const { agent, v, path } = bestPair;
          agent.targetId = v.id; agent.path = path; agent.status = 'moving'; agent.rescueProgress = 0;
        }
        return;
      }
      for (const agent of idle()) {
        let cands = this._candidates(agent);
        if (this.strategy === 'greedy')
          cands.sort((a, b) => (Math.abs(a.x - agent.x) + Math.abs(a.y - agent.y)) - (Math.abs(b.x - agent.x) + Math.abs(b.y - agent.y)));
        else // triage
          cands.sort((a, b) => b.severity - a.severity ||
            (Math.abs(a.x - agent.x) + Math.abs(a.y - agent.y)) - (Math.abs(b.x - agent.x) + Math.abs(b.y - agent.y)));
        for (const v of cands) if (this._assignOne(agent, v)) break;
      }
    }
    step() {
      this.tick++;
      const { victims, agents } = this.scenario;
      for (const v of victims) {
        if (v.status === 'waiting' && this.tick > v.deadline) {
          v.status = 'lost';
          for (const a of agents) if (a.targetId === v.id) { a.targetId = null; a.path = []; a.status = 'idle'; }
        }
      }
      this._assign();
      for (const a of agents) {
        if (a.status === 'moving') {
          let steps = a.speed;
          while (steps-- > 0 && a.path.length) {
            const n = a.path.shift(); a.x = n.x; a.y = n.y; a.distance++;
          }
          if (!a.path.length) { a.status = 'rescuing'; a.rescueProgress = 0; }
        } else if (a.status === 'rescuing') {
          const v = victims[a.targetId];
          if (!v || v.status !== 'waiting') { a.status = 'idle'; a.targetId = null; continue; }
          if (++a.rescueProgress >= v.severity * 2) {
            v.status = 'rescued'; v.rescuedTick = this.tick;
            // capacity: sweep nearby waiting victims (truck/medic advantage)
            let extra = a.capacity - 1;
            for (const o of victims) {
              if (extra <= 0) break;
              const sweepPath = o.status === 'waiting' && o.id !== v.id &&
                  Math.abs(o.x - a.x) + Math.abs(o.y - a.y) <= 2 &&
                  !agents.some(x => x.targetId === o.id)
                  ? findPath(this.scenario, a, o) : null;
              if (sweepPath && sweepPath.length <= 2) { // reachable, not through rubble
                o.status = 'rescued'; o.rescuedTick = this.tick; extra--;
              }
            }
            a.status = 'idle'; a.targetId = null; a.rescueProgress = 0;
          }
        }
      }
      if (this.tick % 10 === 0) {
        const m = this.metrics();
        this.history.push({ tick: this.tick, rescued: m.rescued, lost: m.lost });
      }
      return this;
    }
    get done() { return this.scenario.victims.every(v => v.status !== 'waiting'); }
    run(maxTicks = 400) { while (!this.done && this.tick < maxTicks) this.step(); return this.metrics(); }
    metrics() {
      const vs = this.scenario.victims;
      const rescued = vs.filter(v => v.status === 'rescued');
      const lost = vs.filter(v => v.status === 'lost').length;
      return {
        seed: this.seed, strategy: this.strategy, tick: this.tick,
        rescued: rescued.length, lost, waiting: vs.length - rescued.length - lost,
        weightedScore: rescued.reduce((s, v) => s + WEIGHT[v.severity], 0),
        avgResponseTick: rescued.length ? +(rescued.reduce((s, v) => s + v.rescuedTick, 0) / rescued.length).toFixed(1) : null,
        distanceTravelled: this.scenario.agents.reduce((s, a) => s + a.distance, 0),
        rescueRate: +(rescued.length / vs.length).toFixed(3),
        rescuedBySeverity: [1, 2, 3].map(sv =>
          vs.filter(v => v.severity === sv && v.status === 'rescued').length),
        totalBySeverity: [1, 2, 3].map(sv =>
          vs.filter(v => v.severity === sv).length),
      };
    }
  }

  function runSimulation(seed, strategy, opts) { return new Simulation(seed, strategy, opts).run(); }

  function benchmarkStrategies(seeds, strategies = STRATEGIES, opts) {
    const out = {};
    for (const s of strategies) {
      const runs = seeds.map(seed => runSimulation(seed, s, opts));
      const avg = k => +(runs.reduce((a, r) => a + (r[k] || 0), 0) / runs.length).toFixed(2);
      out[s] = { runs: runs.length, rescuedAvg: avg('rescued'), lostAvg: avg('lost'),
        weightedScoreAvg: avg('weightedScore'), avgResponseTickAvg: avg('avgResponseTick'),
        rescueRateAvg: avg('rescueRate') };
    }
    return out;
  }

  return { mulberry32, createScenario, findPath, Simulation, runSimulation, benchmarkStrategies, STRATEGIES, WEIGHT };
});
