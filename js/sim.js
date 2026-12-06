/* Sistema de simulación de vida: reloj en minutos de juego, necesidades, acciones, autonomía y rutas.
   Consulta el hogar (House) para rutas y objetos, pero nunca lo modifica. Determinista: mismo estado + mismos pasos = mismo resultado. */
(function (G) {
  const CB = (G.CB = G.CB || {});
  const ok = (extra) => Object.assign({ ok: true }, extra || {});
  const fail = (reason, extra) => Object.assign({ ok: false, reason }, extra || {});

  class Simulation {
    constructor(house, data) {
      this.house = house;
      const d = CB.deepClone(data);
      this.minute = d.minute;
      this.rng = { seed: d.rngSeed };
      this.reservations = d.reservations || {}; // objId -> { spotIndex: charId }
      this.log = d.log || [];
      this.steps = d.steps || 0;
      this.chars = d.chars.map((c) =>
        Object.assign({ action: null, posture: 'stand', moodlets: [], nextEval: d.minute, lastEval: [], face: 0, inventory: [], relationships: {}, queue: [] }, c, { prevCell: c.prevCell || Object.assign({}, c.cell) })
      );
      this.events = new CB.Emitter();
    }

    toData() {
      return CB.deepClone({ minute: this.minute, rngSeed: this.rng.seed, steps: this.steps, chars: this.chars, reservations: this.reservations, log: this.log.slice(-80) });
    }

    char(id) { return this.chars.find((c) => c.id === id) || null; }

    event(kind, text, c, data) {
      const e = { t: this.minute, kind, text, who: c ? c.id : null, data: data || null };
      this.log.push(e);
      if (this.log.length > 200) this.log.splice(0, this.log.length - 200);
      this.events.emit('event', e);
    }

    // ---------------- rutas (A* sobre la cuadrícula) ----------------
    findPath(sx, sz, gx, gz) {
      const H = this.house;
      if (sx === gx && sz === gz) return [];
      if (!H.walkable(gx, gz)) return null;
      const W = H.W, key = (x, z) => z * W + x, h = (x, z) => Math.abs(x - gx) + Math.abs(z - gz);
      const open = [{ x: sx, z: sz, g: 0, f: h(sx, sz) }];
      const best = new Map([[key(sx, sz), 0]]), came = new Map(), closed = new Set();
      while (open.length) {
        let bi = 0;
        for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f || (open[i].f === open[bi].f && open[i].g > open[bi].g)) bi = i;
        const cur = open.splice(bi, 1)[0], ck = key(cur.x, cur.z);
        if (closed.has(ck)) continue;
        closed.add(ck);
        if (cur.x === gx && cur.z === gz) {
          const path = [];
          let k = ck;
          while (k !== key(sx, sz)) { path.unshift({ x: k % W, z: Math.floor(k / W) }); k = came.get(k); }
          return path;
        }
        for (let r = 0; r < 4; r++) {
          const nx = cur.x + CB.FRONT[r][0], nz = cur.z + CB.FRONT[r][1];
          if (!H.inBounds(nx, nz) || !H.walkable(nx, nz) || !H.passable(cur.x, cur.z, nx, nz)) continue;
          const nk = key(nx, nz), ng = cur.g + 1;
          if (best.has(nk) && best.get(nk) <= ng) continue;
          best.set(nk, ng); came.set(nk, ck);
          open.push({ x: nx, z: nz, g: ng, f: ng + h(nx, nz) });
        }
      }
      return null;
    }

    // ---------------- reservas ----------------
    reserve(objId, spotIndex, charId) { (this.reservations[objId] = this.reservations[objId] || {})[spotIndex] = charId; }
    release(c) {
      const a = c.action;
      if (a && a.objId && this.reservations[a.objId]) {
        delete this.reservations[a.objId][a.spotIndex];
        if (!Object.keys(this.reservations[a.objId]).length) delete this.reservations[a.objId];
      }
    }
    usersOf(objId) { return Object.values(this.reservations[objId] || {}); }

    // ---------------- requisitos y planificación ----------------
    checkRequirements(o, actionId) {
      const H = this.house, def = H.def(o), A = CB.ACTIONS[actionId];
      if (!def.actions.includes(actionId)) return fail(def.name + ' no permite «' + A.label + '».');
      if (A.requires && A.requires.objectInRoom && def.id !== A.requires.objectInRoom) {
        const room = H.roomAt(o.x, o.z), need = A.requires.objectInRoom;
        if (!H.data.objects.some((x) => x.defId === need && H.roomAt(x.x, x.z) === room)) return fail('Necesita ' + CB.CATALOG_BY_ID[need].name + ' en la misma habitación.');
      }
      return ok();
    }

    bestSpot(c, o) {
      const H = this.house, def = H.def(o), spots = H.objSpots(o), res = this.reservations[o.id] || {};
      const others = Object.values(res).filter((id) => id !== c.id);
      if (others.length >= def.capacity) return { fail: 'En uso por ' + others.map((id) => this.char(id).name).join(' y ') + '.' };
      let best = null, anyFree = false;
      spots.forEach((s, i) => {
        if (res[i] && res[i] !== c.id) return;
        if (!H.spotValid(s)) return;
        anyFree = true;
        const path = this.findPath(c.cell.x, c.cell.z, s.x, s.z);
        if (path && (!best || path.length < best.path.length)) best = { spotIndex: i, spot: s, path };
      });
      if (!best) return { fail: anyFree ? 'No puede llegar a ' + def.name + ': no hay ruta (¿falta una puerta?).' : 'No queda sitio libre en ' + def.name + '.' };
      return best;
    }

    talkAvailability(c, t, forOrder) {
      if (!t || t.id === c.id) return fail('Necesita otra persona.');
      const a = t.action;
      if (!a) return ok();
      if (a.id === 'passout') return fail(t.name + ' está agotado y no responde.');
      if (a.id === 'talk') return fail(t.name + ' ya está conversando.');
      if (a.source === 'order') return fail(t.name + ' está ocupado con una orden.');
      return forOrder ? ok() : ok({ interrupts: true });
    }

    talkPlan(c, t) {
      const H = this.house;
      let best = null;
      for (let r = 0; r < 4; r++) {
        const nx = t.cell.x + CB.FRONT[r][0], nz = t.cell.z + CB.FRONT[r][1];
        if (!H.walkable(nx, nz) || !H.passable(nx, nz, t.cell.x, t.cell.z)) continue;
        const path = this.findPath(c.cell.x, c.cell.z, nx, nz);
        if (path && (!best || path.length < best.path.length)) best = { spot: { x: nx, z: nz }, path };
      }
      return best || { fail: 'No puede llegar hasta ' + t.name + '.' };
    }

    // ---------------- puntuación (ver README) ----------------
    traitMult(c, actionId) {
      return c.traits.reduce((m, t) => m * ((CB.TRAITS[t].mult || {})[actionId] || 1), 1);
    }
    decayMult(c, need) {
      return c.traits.reduce((m, t) => m * ((CB.TRAITS[t].decay || {})[need] || 1), 1);
    }
    urgency(c, n) {
      const W = CB.CONFIG.autonomy, v = c.needs[n];
      return Math.pow(1 - v / 100, 2) * (v < CB.NEEDS[n].threshold ? W.urgentMult : W.calmMult);
    }
    scoreBase(c, actionId) {
      const A = CB.ACTIONS[actionId];
      let s = 0;
      for (const [n, rate] of Object.entries(A.effects)) {
        let total = rate * A.duration;
        if (total > 0) total = Math.min(total, 100 - c.needs[n]);
        s += (this.urgency(c, n) * total) / 100;
      }
      return s * this.traitMult(c, actionId);
    }

    /** Opciones posibles ordenadas por puntuación. allowed restringe acciones; forOrder ignora la necesidad (órdenes del jugador). */
    evaluate(c, allowed, forOrder) {
      const H = this.house, W = CB.CONFIG.autonomy, opts = [], fails = [];
      for (const o of H.data.objects) {
        const def = H.def(o);
        for (const aid of def.actions) {
          if (allowed && !allowed.includes(aid)) continue;
          const req = this.checkRequirements(o, aid);
          if (!req.ok) { fails.push(req.reason); continue; }
          const base = this.scoreBase(c, aid);
          if (!forOrder && base <= 0) continue;
          const plan = this.bestSpot(c, o);
          if (plan.fail) { fails.push(plan.fail); continue; }
          opts.push({ actionId: aid, objId: o.id, plan, base, dist: plan.path.length, score: base - W.distanceWeight * plan.path.length + (forOrder ? 1 : 0), label: CB.ACTIONS[aid].label + ' · ' + def.name });
        }
      }
      if (!allowed || allowed.includes('talk')) {
        for (const t of this.chars) {
          if (t.id === c.id) continue;
          const av = this.talkAvailability(c, t, forOrder);
          if (!av.ok) { fails.push(av.reason); continue; }
          const plan = this.talkPlan(c, t);
          if (plan.fail) { fails.push(plan.fail); continue; }
          const base = this.scoreBase(c, 'talk') * (av.interrupts ? 0.5 : 1);
          if (!forOrder && base <= 0) continue;
          opts.push({ actionId: 'talk', targetId: t.id, plan, base, dist: plan.path.length, score: base - W.distanceWeight * plan.path.length + (forOrder ? 1 : 0), label: 'Conversar · ' + t.name });
        }
      }
      opts.sort((a, b) => b.score - a.score || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
      return { opts, fails };
    }

    // ---------------- ciclo de acción ----------------
    begin(c, opt, source) {
      const A = CB.ACTIONS[opt.actionId];
      if (opt.actionId === 'talk') {
        const t = this.char(opt.targetId);
        if (t.action) this.cancel(t, c.name + ' quiere conversar.', { noMood: true });
        const plan = this.talkPlan(c, t); // replanificar: el otro ya se detuvo
        if (plan.fail) { this.event('fail', c.name + ' no puede conversar: ' + plan.fail, c); return false; }
        t.action = { id: 'talk', partnerId: c.id, follower: true, phase: 'wait', elapsed: 0, source: 'auto', gains: {} };
        c.action = { id: 'talk', targetId: t.id, phase: 'walk', path: plan.path, spot: plan.spot, elapsed: 0, source, started: this.minute, gains: {} };
        this.event(source === 'order' ? 'start' : 'auto', c.name + ' va a conversar con ' + t.name + '.', c);
      } else {
        const o = opt.objId ? this.house.obj(opt.objId) : null;
        if (o) this.reserve(o.id, opt.plan.spotIndex, c.id);
        c.action = { id: opt.actionId, objId: o ? o.id : null, spotIndex: opt.plan.spotIndex, spot: { x: opt.plan.spot.x, z: opt.plan.spot.z }, path: opt.plan.path.slice(), phase: 'walk', elapsed: 0, source, started: this.minute, gains: {} };
        if (!A.internal) this.event(source === 'order' ? 'start' : 'auto', c.name + (source === 'order' ? ' obedece: ' : ' decide: ') + A.label.toLowerCase() + (o ? ' (' + this.house.def(o).name + ')' : '') + '.', c);
      }
      if (!c.action.path.length) this.arrive(c);
      return true;
    }

    arrive(c) {
      const a = c.action, A = CB.ACTIONS[a.id], H = this.house;
      if (a.id === 'wander') return this.finish(c);
      if (a.id === 'talk') {
        const t = this.char(a.targetId);
        if (!t || !t.action || t.action.partnerId !== c.id) return this.cancel(c, 'La otra persona ya no está disponible.');
        a.phase = 'do'; t.action.phase = 'do';
        c.face = CB.dirToRot(t.cell.x - c.cell.x, t.cell.z - c.cell.z);
        t.face = (c.face + 2) % 4;
        return;
      }
      const o = H.obj(a.objId);
      if (!o) return this.cancel(c, 'El objeto ya no existe.');
      const spot = H.objSpots(o)[a.spotIndex];
      if (!spot || spot.x !== c.cell.x || spot.z !== c.cell.z) return this.cancel(c, 'El objeto cambió de lugar.');
      a.phase = 'do';
      c.posture = A.posture || H.def(o).posture;
      c.face = c.posture === 'stand' ? spot.face : spot.seatFace;
      a.seat = { x: spot.sx, z: spot.sz };
    }

    applyEffects(c, A, a, mult) {
      for (const [n, rate] of Object.entries(A.effects)) {
        const d = rate * mult;
        c.needs[n] += d;
        a.gains[n] = (a.gains[n] || 0) + d;
      }
    }

    advanceDo(c) {
      const a = c.action, A = CB.ACTIONS[a.id];
      if (a.follower) return; // quien inicia la charla aplica los efectos a ambos
      a.elapsed++;
      if (a.id === 'talk') {
        const t = this.char(a.targetId);
        if (!t || !t.action || t.action.partnerId !== c.id) return this.cancel(c, 'La conversación se interrumpió.');
        this.applyEffects(c, A, a, t.needs.hygiene < 20 ? 0.6 : 1);
        this.applyEffects(t, A, t.action, c.needs.hygiene < 20 ? 0.6 : 1);
        t.action.elapsed = a.elapsed;
      } else {
        this.applyEffects(c, A, a, 1);
      }
      const full = A.endWhenFull && Object.entries(A.effects).filter(([, r]) => r > 0).every(([n]) => c.needs[n] >= 99.5);
      if (a.elapsed >= A.duration || full) this.finish(c, full);
      else this.maybeSwitch(c);
    }

    /** Compromiso mínimo + penalización por abandonar: solo cambia de idea si la alternativa es claramente mejor. */
    maybeSwitch(c) {
      const a = c.action, W = CB.CONFIG.autonomy;
      if (a.source !== 'auto' || a.id === 'talk' || a.elapsed < W.commitMinutes || a.elapsed % W.interval !== 0) return;
      const cur = this.scoreBase(c, a.id);
      // solo por algo que atienda una necesidad bajo su umbral
      const urgentHelp = (o) => Object.entries(CB.ACTIONS[o.actionId].effects).some(([n, r]) => r > 0 && c.needs[n] < CB.NEEDS[n].threshold);
      const best = this.evaluate(c, null, false).opts.find((o) => !(o.actionId === a.id && o.objId === a.objId) && urgentHelp(o));
      if (best && best.score > cur + W.abandonPenalty) {
        this.cancel(c, 'prefiere ' + best.label.toLowerCase() + '.', { noMood: true, kind: 'info' });
        const again = this.evaluate(c, null, false).opts[0];
        if (again) this.begin(c, again, 'auto');
      }
    }

    advanceWalk(c) {
      const a = c.action, H = this.house;
      if (a.path.length) {
        const n = a.path[0];
        if (!H.walkable(n.x, n.z) || !H.passable(c.cell.x, c.cell.z, n.x, n.z)) {
          const p = this.findPath(c.cell.x, c.cell.z, a.spot.x, a.spot.z);
          if (!p) return this.cancel(c, 'El camino quedó bloqueado.');
          a.path = p;
          if (!p.length) return this.arrive(c);
        }
        const m = a.path.shift();
        c.face = CB.dirToRot(m.x - c.cell.x, m.z - c.cell.z);
        c.cell = { x: m.x, z: m.z };
      }
      if (!a.path.length) this.arrive(c);
    }

    finish(c, satisfied) {
      const a = c.action, A = CB.ACTIONS[a.id];
      if (a.id === 'talk' && !a.follower) {
        const t = this.char(a.targetId);
        if (t) {
          const d1 = 3 * (c.traits.includes('sociable') ? 1.5 : 1) * (t.needs.hygiene < 20 ? 0.5 : 1);
          const d2 = 3 * (t.traits.includes('sociable') ? 1.5 : 1) * (c.needs.hygiene < 20 ? 0.5 : 1);
          c.relationships[t.id] = CB.clamp((c.relationships[t.id] || 0) + d1, -100, 100);
          t.relationships[c.id] = CB.clamp((t.relationships[c.id] || 0) + d2, -100, 100);
          this.addMoodlet(t, A.moodlet);
          t.action = null; t.posture = 'stand'; t.nextEval = this.minute + 1;
          this.event('done', c.name + ' y ' + t.name + ' conversaron. Relación +' + d1.toFixed(1) + ' / +' + d2.toFixed(1) + '.', c, { action: 'talk', with: t.id });
        }
      } else if (!A.internal) {
        const gains = Object.entries(a.gains).filter(([, v]) => Math.abs(v) >= 1).map(([n, v]) => (v > 0 ? '+' : '') + Math.round(v) + ' ' + CB.NEEDS[n].label).join(', ');
        this.event('done', c.name + ' terminó: ' + A.label + (gains ? ' (' + gains + ')' : '') + '.', c, { action: a.id, objId: a.objId, source: a.source });
        if (satisfied) this.event('need', c.name + ': ' + Object.keys(A.effects).filter((n) => A.effects[n] > 0).map((n) => CB.NEEDS[n].label).join(' y ') + ' al máximo.', c);
      }
      if (A.moodlet) this.addMoodlet(c, A.moodlet);
      this.release(c);
      c.action = null; c.posture = 'stand';
      c.nextEval = this.minute + (a.id === 'wander' ? CB.CONFIG.autonomy.interval : 1);
    }

    cancel(c, reason, opts) {
      opts = opts || {};
      const a = c.action;
      if (!a) return;
      const A = CB.ACTIONS[a.id];
      if (a.id === 'talk') {
        const t = this.char(a.follower ? a.partnerId : a.targetId);
        if (t && t.action && t.action.id === 'talk' && (t.action.partnerId === c.id || t.action.targetId === c.id)) {
          t.action = null; t.posture = 'stand'; t.nextEval = this.minute + 1;
        }
      }
      this.release(c);
      c.action = null; c.posture = 'stand';
      c.nextEval = this.minute + 1;
      if (!opts.silent && !(A.internal && a.id === 'wander')) this.event(opts.kind || 'fail', c.name + ' deja «' + A.label + '»: ' + reason, c);
      if (a.source === 'order' && !opts.noMood) this.addMoodlet(c, { key: 'frustrated', label: 'Frustración', value: -4, hours: 1 });
    }

    addMoodlet(c, m) {
      if (!m) return;
      c.moodlets = c.moodlets.filter((x) => x.key !== m.key);
      c.moodlets.push({ key: m.key, label: m.label, value: m.value, until: this.minute + m.hours * 60 });
    }

    // ---------------- órdenes del jugador ----------------
    /** req: { category } | { actionId, objId } | { actionId: 'talk', targetId } */
    order(charId, req, opts) {
      const c = this.char(charId);
      if (!c) return fail('No hay personaje seleccionado.');
      if (opts && opts.queue && c.action && c.action.source === 'order' && !c.action.follower) {
        if (c.queue.length >= 3) return fail('La cola de ' + c.name + ' está llena (3 acciones).');
        c.queue.push(req);
        return ok({ queued: true, label: req.actionId ? CB.ACTIONS[req.actionId].label : CB.ORDER_CATEGORIES[req.category].label });
      }
      if (c.action && c.action.id === 'passout') return this.orderFail(c, c.name + ' está agotado y no responde.');
      let opt;
      if (req.category) {
        const cat = CB.ORDER_CATEGORIES[req.category];
        const ev = this.evaluate(c, cat.actions, true);
        if (!ev.opts.length) return this.orderFail(c, c.name + ' no puede «' + cat.label + '»: ' + (ev.fails[0] || 'no hay ningún objeto para eso en casa.'));
        opt = ev.opts[0];
      } else if (req.actionId === 'talk') {
        const t = this.char(req.targetId);
        const av = this.talkAvailability(c, t, true);
        if (!av.ok) return this.orderFail(c, av.reason);
        const plan = this.talkPlan(c, t);
        if (plan.fail) return this.orderFail(c, plan.fail);
        opt = { actionId: 'talk', targetId: t.id, plan };
      } else {
        const o = this.house.obj(req.objId);
        if (!o) return this.orderFail(c, 'El objeto ya no existe.');
        const r = this.checkRequirements(o, req.actionId);
        if (!r.ok) return this.orderFail(c, r.reason);
        const plan = this.bestSpot(c, o);
        if (plan.fail) return this.orderFail(c, plan.fail);
        opt = { actionId: req.actionId, objId: o.id, plan };
      }
      if (c.action) this.cancel(c, 'recibió una nueva orden.', { noMood: true, silent: true });
      this.begin(c, opt, 'order');
      return ok({ label: CB.ACTIONS[opt.actionId].label });
    }

    orderFail(c, reason) {
      this.event('fail', reason, c);
      this.addMoodlet(c, { key: 'frustrated', label: 'Frustración', value: -4, hours: 1 });
      return fail(reason);
    }

    /** Termina con éxito la acción actual (lo usa el sistema de progreso al ganar un evento). */
    complete(charId) {
      const c = this.char(charId);
      if (c && c.action && c.action.phase === 'do') this.finish(c, false);
    }

    cancelOrder(charId) {
      const c = this.char(charId);
      if (!c || !c.action) return fail('No está haciendo nada.');
      if (c.action.id === 'passout') return fail('No se puede despertar a la fuerza.');
      c.queue = [];
      this.cancel(c, 'cancelado por el jugador.', { noMood: true });
      c.nextEval = this.minute + CB.CONFIG.autonomy.interval;
      return ok();
    }

    // ---------------- paso de simulación (1 minuto de juego) ----------------
    step() {
      this.minute++;
      this.steps++;
      for (const c of this.chars) c.prevCell = { x: c.cell.x, z: c.cell.z };
      for (const c of this.chars) this.stepChar(c);
    }

    stepChar(c) {
      const W = CB.CONFIG.autonomy;
      for (const n of CB.NEED_KEYS) c.needs[n] -= CB.NEEDS[n].decay * this.decayMult(c, n);
      if (c.action) {
        if (c.action.phase === 'walk') this.advanceWalk(c);
        else if (c.action.phase === 'do') this.advanceDo(c);
        else if (c.action.phase === 'wait' && ++c.action.elapsed > 90) this.cancel(c, 'se cansó de esperar.');
      }
      for (const n of CB.NEED_KEYS) c.needs[n] = CB.clamp(c.needs[n], 0, 100);
      c.moodlets = c.moodlets.filter((m) => m.until > this.minute);
      this.checkDanger(c);
      if (!c.action && c.queue.length) this.order(c.id, c.queue.shift());
      if (!c.action && this.minute >= c.nextEval) this.autonomy(c);
    }

    checkDanger(c) {
      const a = c.action, W = CB.CONFIG.autonomy;
      const raises = (n) => a && (CB.ACTIONS[a.id].effects[n] || 0) > 0;
      if (c.needs.energy <= 0 && !raises('energy')) {
        if (a) this.cancel(c, 'agotamiento total.', { noMood: true });
        c.action = { id: 'passout', phase: 'do', elapsed: 0, source: 'auto', gains: {}, path: [] };
        c.posture = 'floor';
        this.event('fail', c.name + ' se quedó dormido en el suelo por agotamiento.', c);
        return;
      }
      if (!a || a.id === 'passout') return;
      const crit = CB.NEED_KEYS.filter((n) => c.needs[n] < W.critical);
      if (!crit.length || crit.some(raises)) return;
      const helpers = Object.keys(CB.ACTIONS).filter((id) => crit.some((n) => (CB.ACTIONS[id].effects[n] || 0) > 0) && !CB.ACTIONS[id].internal);
      if (!this.evaluate(c, helpers, true).opts.length) return; // nada en casa lo arreglaría: no tiene sentido interrumpir
      this.cancel(c, CB.NEEDS[crit[0]].label + ' en nivel crítico.', { noMood: true });
      c.nextEval = this.minute;
      this.autonomy(c);
    }

    autonomy(c) {
      const W = CB.CONFIG.autonomy;
      const ev = this.evaluate(c, null, false);
      c.lastEval = ev.opts.slice(0, 5).map((o) => ({ label: o.label, score: +o.score.toFixed(3) }));
      const best = ev.opts[0];
      if (best && best.score >= W.minScore) { this.begin(c, best, 'auto'); return; }
      c.nextEval = this.minute + W.interval;
      if (CB.rand(this.rng) < W.wanderChance) {
        const H = this.house, room = H.roomAt(c.cell.x, c.cell.z), cand = [];
        for (let dz = -3; dz <= 3; dz++)
          for (let dx = -3; dx <= 3; dx++) {
            const x = c.cell.x + dx, z = c.cell.z + dz;
            if ((dx || dz) && H.roomAt(x, z) === room && H.walkable(x, z)) cand.push({ x, z });
          }
        if (!cand.length) return;
        const target = cand[Math.floor(CB.rand(this.rng) * cand.length)];
        const path = this.findPath(c.cell.x, c.cell.z, target.x, target.z);
        if (path && path.length) this.begin(c, { actionId: 'wander', plan: { spotIndex: 0, spot: target, path } }, 'auto');
      }
    }

    // ---------------- cambios en el hogar (al salir del modo construir) ----------------
    onHouseChanged() {
      const H = this.house;
      for (const id of Object.keys(this.reservations)) if (!H.obj(id)) delete this.reservations[id];
      for (const c of this.chars) {
        if (!H.walkable(c.cell.x, c.cell.z)) {
          const n = this.nearestWalkable(c.cell);
          if (n) { c.cell = n; c.prevCell = Object.assign({}, n); this.event('info', c.name + ' se apartó: su sitio quedó ocupado.', c); }
        }
        const a = c.action;
        if (!a || a.follower || a.id === 'passout') continue;
        if (a.id === 'talk') {
          const t = this.char(a.targetId);
          const plan = t && this.talkPlan(c, t);
          if (a.phase === 'walk') { if (!plan || plan.fail) this.cancel(c, 'ya no hay ruta hasta ' + (t ? t.name : 'la otra persona') + '.'); else { a.path = plan.path; a.spot = plan.spot; } }
          continue;
        }
        if (a.id === 'wander') { this.cancel(c, '', { silent: true }); continue; }
        const o = H.obj(a.objId);
        if (!o) { this.cancel(c, 'el objeto fue vendido o eliminado.'); continue; }
        const spot = H.objSpots(o)[a.spotIndex];
        if (a.phase === 'do') {
          if (!spot || spot.x !== c.cell.x || spot.z !== c.cell.z) this.cancel(c, 'el objeto cambió de lugar.');
          continue;
        }
        // caminando: recalcular el destino y la ruta
        this.release(c);
        const plan = this.bestSpot(c, o);
        if (plan.fail) { c.action.objId = null; this.cancel(c, plan.fail); continue; }
        this.reserve(o.id, plan.spotIndex, c.id);
        Object.assign(a, { spotIndex: plan.spotIndex, spot: { x: plan.spot.x, z: plan.spot.z }, path: plan.path });
        if (!a.path.length) this.arrive(c);
      }
    }

    nearestWalkable(cell) {
      const H = this.house;
      for (let r = 1; r < Math.max(H.W, H.D); r++)
        for (let dz = -r; dz <= r; dz++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) + Math.abs(dz) !== r) continue;
            if (H.walkable(cell.x + dx, cell.z + dz)) return { x: cell.x + dx, z: cell.z + dz };
          }
      return null;
    }

    // ---------------- consultas para la interfaz ----------------
    mood(c) {
      let avg = 0;
      for (const n of CB.NEED_KEYS) avg += c.needs[n];
      avg /= CB.NEED_KEYS.length;
      const parts = [{ label: 'Necesidades', value: Math.round((avg - 50) * 0.9) }];
      for (const n of CB.NEED_KEYS) if (c.needs[n] < 15) parts.push({ label: CB.NEEDS[n].label + ' muy baja', value: -8 });
      for (const m of c.moodlets) parts.push({ label: m.label, value: m.value });
      const rel = Math.max(0, ...Object.values(c.relationships));
      if (rel >= 30) parts.push({ label: 'Buena amistad', value: Math.round(rel / 15) });
      const value = CB.clamp(parts.reduce((s, p) => s + p.value, 0), -100, 100);
      const [label, emoji] = value >= 35 ? ['Radiante', '🌟'] : value >= 12 ? ['Feliz', '😊'] : value >= -10 ? ['Normal', '😐'] : value >= -35 ? ['Bajón', '🙁'] : ['Fatal', '😫'];
      return { value, label, emoji, parts };
    }

    expected(c, actionId) {
      const A = CB.ACTIONS[actionId];
      const parts = [];
      let minutes = A.duration;
      for (const [n, rate] of Object.entries(A.effects)) {
        let total = rate * A.duration;
        if (A.endWhenFull && rate > 0 && c) {
          const net = rate - CB.NEEDS[n].decay * this.decayMult(c, n);
          const need = Math.max(0, 100 - c.needs[n]);
          minutes = Math.min(A.duration, Math.ceil(need / Math.max(net, 0.01)));
          total = Math.min(total, need);
        }
        if (Math.abs(total) >= 1) parts.push((total > 0 ? '+' : '') + Math.round(total) + ' ' + CB.NEEDS[n].label);
      }
      return { text: parts.join(' · '), minutes };
    }

    interactionsFor(objId, charId) {
      const o = this.house.obj(objId), c = this.char(charId);
      if (!o) return [];
      return this.house.def(o).actions.map((aid) => {
        const A = CB.ACTIONS[aid];
        let st = this.checkRequirements(o, aid);
        if (st.ok && c) { const p = this.bestSpot(c, o); if (p.fail) st = fail(p.fail); }
        const exp = this.expected(c, aid);
        return { actionId: aid, label: A.label, icon: A.icon, desc: A.desc, expected: exp.text, minutes: exp.minutes, ok: st.ok, reason: st.reason };
      });
    }

    describe(c) {
      const a = c.action, H = this.house;
      if (!a) return { text: 'Libre', detail: this.minute < c.nextEval ? 'Pensando qué hacer…' : 'Evaluando opciones', icon: '·' };
      const A = CB.ACTIONS[a.id];
      const target = a.objId && H.obj(a.objId) ? H.def(H.obj(a.objId)).name : a.targetId ? this.char(a.targetId).name : a.partnerId ? this.char(a.partnerId).name : '';
      const src = a.source === 'order' ? 'Orden' : 'Autónomo';
      if (a.follower && a.phase === 'wait') return { text: 'Esperando a ' + target, detail: 'Para conversar', icon: '💬', src };
      if (a.phase === 'walk') return { text: 'Va a: ' + A.label, detail: (target ? target + ' · ' : '') + 'celda ' + a.spot.x + ',' + a.spot.z + ' · ' + a.path.length + ' pasos', icon: A.icon, src };
      const dur = a.follower ? CB.ACTIONS.talk.duration : A.duration;
      return { text: A.label, detail: (target ? target + ' · ' : '') + a.elapsed + '/' + dur + ' min', icon: A.icon, src, progress: Math.min(1, a.elapsed / Math.max(1, dur)) };
    }
  }

  CB.CONFIG.autonomy.abandonPenalty = CB.CONFIG.autonomy.abandonPenalty || 0.25;
  CB.Simulation = Simulation;
  if (typeof module !== 'undefined') module.exports = CB;
})(typeof window !== 'undefined' ? window : globalThis);
