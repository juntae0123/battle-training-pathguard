// Original offline controller for battle.training Armor. Prepared with OpenAI Codex.
// No account, wallet, network, or ranked match is accessed by this file.
(() => {
  const FP = 65536, TURN = 4096;
  let world, rules, width, height, fields, assignments, lastPlan, recovery;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const angle = (x, y) => (Math.round(Math.atan2(y, x) * TURN / (2 * Math.PI)) + TURN) % TURN;
  const delta = (a, b) => ((a - b + 6144) % TURN) - 2048;
  const passable = i => i >= 0 && i < width * height && rules.terrainSpeed[world.terrain[i]] > 0;
  function neighbors(i) {
    const x = i % width, y = Math.floor(i / width), out = [];
    if (x) out.push(i - 1);
    if (x + 1 < width) out.push(i + 1);
    if (y) out.push(i - width);
    if (y + 1 < height) out.push(i + width);
    return out;
  }
  function field(goal) {
    const d = new Int32Array(width * height); d.fill(1000000);
    const queue = new Int32Array(d.length); let head = 0, tail = 0;
    const gx = goal.x / FP, gy = goal.y / FP;
    const radius = Math.max(0.6, goal.radius / FP * 0.55);
    for (let y = Math.max(0, Math.floor(gy - radius)); y <= Math.min(height - 1, Math.ceil(gy + radius)); y++) {
      for (let x = Math.max(0, Math.floor(gx - radius)); x <= Math.min(width - 1, Math.ceil(gx + radius)); x++) {
        const i = y * width + x;
        if (passable(i) && Math.hypot(x + 0.5 - gx, y + 0.5 - gy) <= radius) { d[i] = 0; queue[tail++] = i; }
      }
    }
    // Some legal objectives are narrower than a tile or straddle a wall.
    if (!tail) {
      let nearest = -1, best = Infinity;
      for (let i = 0; i < d.length; i++) if (passable(i)) {
        const n = Math.hypot(i % width + 0.5 - gx, Math.floor(i / width) + 0.5 - gy);
        if (n < best) { nearest = i; best = n; }
      }
      if (nearest >= 0) { d[nearest] = 0; queue[tail++] = nearest; }
    }
    while (head < tail) {
      const i = queue[head++];
      for (const n of neighbors(i)) if (passable(n) && d[n] > d[i] + 1) { d[n] = d[i] + 1; queue[tail++] = n; }
    }
    return d;
  }
  function cell(u) {
    return clamp(Math.floor(u.y / FP), 0, height - 1) * width + clamp(Math.floor(u.x / FP), 0, width - 1);
  }
  function plan(o) {
    const counts = fields.map(() => 0); assignments = {};
    // Place the double-capture APCs first; combat support then fills the gaps.
    const priority = u => rules.units[u.kind].captureWeight || 1;
    for (const u of o.units.filter(u => u.alive).sort((a, b) => priority(b) - priority(a) || a.id - b.id)) {
      let best = -Infinity, chosen = 0;
      for (let j = 0; j < fields.length; j++) {
        const g = o.objectives[j], distance = fields[j][cell(u)];
        const opens = g.opensAt ?? 0;
        const unavailable = o.tick < opens ? 0.1 : 1;
        const score = (g.weight || 1) * unavailable * (g.owner === o.side ? 0.8 : 1.2) / (8 + distance + counts[j] * 20);
        if (score > best) { chosen = j; best = score; }
      }
      counts[chosen]++; assignments[u.id] = chosen;
    }
    lastPlan = o.tick;
  }
  function movement(u, objective, o) {
    if (!o.canMove) return { throttle: 0, steer: 0 };
    const d = fields[objective]; let current = cell(u), next = current;
    let bestCost = Infinity;
    for (const n of neighbors(current)) if (passable(n) && d[n] < d[current]) {
      const targetAngle = angle((n % width + 0.5) * FP - u.x, (Math.floor(n / width) + 0.5) * FP - u.y);
      const cost = d[n] * 100 + Math.abs(delta(targetAngle, u.heading)) / TURN;
      if (cost < bestCost) { bestCost = cost; next = n; }
    }
    if (d[current] === 0) return { throttle: 0, steer: 0 };
    if (next === current) return { throttle: 0, steer: 0 };
    // Look ahead only along one straight cardinal run: no corner cutting.
    const step = next - current;
    for (let n = 0; n < 3; n++) {
      const further = next + step;
      if (!neighbors(next).includes(further) || !passable(further) || d[further] >= d[next]) break;
      next = further;
    }
    // Aim at the next cardinal tile; never cut across a building corner.
    const tx = (next % width + 0.5) * FP, ty = (Math.floor(next / width) + 0.5) * FP;
    const turn = delta(angle(tx - u.x, ty - u.y), u.heading);
    const maxTurn = Math.max(1, rules.units[u.kind].turnRate || 20);
    let throttle = Math.abs(turn) > 1050 ? 0 : Math.abs(turn) > 430 ? 16000 : FP;
    if (u.blocked) recovery[u.id] = (recovery[u.id] || 0) + 1;
    else recovery[u.id] = 0;
    if (recovery[u.id] >= 6 && recovery[u.id] < 14) throttle = -22000;
    if (recovery[u.id] >= 14) recovery[u.id] = 0;
    return { throttle, steer: Math.round(clamp(turn / maxTurn, -1, 1) * FP) };
  }
  function weapon(u, o) {
    const spec = rules.units[u.kind], gun = spec.gun;
    if (!gun) return {};
    let best = null, bestCost = Infinity;
    for (const e of o.contacts) {
      if (e.kind === 'drone' && gun.antiAir === false) continue;
      const distance = Math.hypot(e.x - u.x, e.y - u.y);
      if (distance > gun.maxRange || distance < (gun.minRange || 0)) continue;
      if (Array.isArray(e.seenBy) && !e.seenBy.includes(u.id)) continue;
      const cost = distance * (e.kind === 'apc' ? 0.8 : 1) * (0.5 + e.hpFrac / FP);
      if (cost < bestCost) { best = e; bestCost = cost; }
    }
    if (!best) return {};
    const range = Math.hypot(best.x - u.x, best.y - u.y);
    const lead = gun.shellSpeed ? Math.min(25, range / gun.shellSpeed) : 0;
    const heading = best.heading * Math.PI * 2 / TURN;
    const aim = [Math.round(best.x + Math.cos(heading) * best.speed * lead), Math.round(best.y + Math.sin(heading) * best.speed * lead)];
    const dx = aim[0] - u.x, dy = aim[1] - u.y, length2 = dx * dx + dy * dy;
    const friendInLane = rules.friendlyFire && o.units.some(f => {
      if (!f.alive || f.id === u.id || f.kind === 'drone' || !length2) return false;
      const t = ((f.x - u.x) * dx + (f.y - u.y) * dy) / length2;
      return t > 0 && t < 1 && Math.hypot(f.x - u.x - t * dx, f.y - u.y - t * dy) < FP * 0.8;
    });
    const aligned = Math.abs(delta(angle(dx, dy), u.turret)) <= gun.aimTolerance;
    return { aimAt: aim, ...(!friendInLane && aligned && u.reload === 0 && u.ammo !== 0 ? { fire: aim } : {}) };
  }
  globalThis.controller = {
    draft(h) {
      const proposed = ['mbt', 'apc', 'apc', 'scout'];
      if (proposed.every(k => h.draft.roster.includes(k)) && proposed.reduce((n, k) => n + h.draft.costs[k], 0) <= h.draft.budget) return proposed;
      return h.draft.default;
    },
    hello(h) {
      world = h.map; rules = h.rules; width = world.width; height = world.height;
      fields = h.objectives.map(field); assignments = {}; lastPlan = -100; recovery = {};
    },
    tick(o) {
      if (!fields.length) return { units: [] };
      if (o.tick - lastPlan >= 40) plan(o);
      return { units: o.units.filter(u => u.alive).map(u => ({ id: u.id, ...movement(u, assignments[u.id] || 0, o), ...weapon(u, o) })) };
    }
  };
})();
