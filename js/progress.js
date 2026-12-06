/* Sistema de progreso (bucle de juego móvil): experiencia y nivel del hogar, desbloqueos,
   eventos cronometrados con acciones que gastan energía, misiones y niveles de amistad.
   Escucha sucesos estructurados de la simulación y de la construcción; no dibuja nada. */
(function (G) {
  const CB = (G.CB = G.CB || {});
  const ok = (x) => Object.assign({ ok: true }, x || {});
  const fail = (reason) => ({ ok: false, reason });

  class Progress {
    constructor(house, sim, data) {
      this.house = house; this.sim = sim;
      const d = data ? CB.deepClone(data) : {};
      this.xp = d.xp || 0;
      this.quests = d.quests || {}; // id -> cuenta
      this.done = d.done || [];
      this.events = d.events || {}; // charId -> { type, points, cd, won }
      this.events$ = new CB.Emitter();
      this.house.level = this.level();
      sim.events.on('event', (e) => this.onSimEvent(e));
    }
    toData() { return CB.deepClone({ xp: this.xp, quests: this.quests, done: this.done, events: this.events }); }

    // ---------- nivel ----------
    level() { let l = 1; CB.LEVELS.forEach((x, i) => { if (this.xp >= x) l = i + 1; }); return l; }
    levelProgress() {
      const l = this.level(), cur = CB.LEVELS[l - 1], next = CB.LEVELS[l];
      return next == null ? { level: l, frac: 1, toNext: 0 } : { level: l, frac: (this.xp - cur) / (next - cur), toNext: next - this.xp };
    }
    addXP(n) {
      const before = this.level();
      this.xp += n;
      const after = this.level();
      this.house.level = after;
      if (after > before) {
        const unlocked = CB.CATALOG.filter((d) => (d.level || 1) > before && (d.level || 1) <= after).map((d) => d.name);
        this.events$.emit('levelup', { level: after, unlocked });
      }
    }
    reward(r, why) {
      if (r.money) this.house.funds += r.money;
      if (r.xp) this.addXP(r.xp);
      this.events$.emit('reward', { why, money: r.money || 0, xp: r.xp || 0 });
    }

    // ---------- misiones ----------
    activeQuests() { return CB.QUESTS.filter((q) => !this.done.includes(q.id)).slice(0, 3); }
    bump(match) {
      for (const q of this.activeQuests()) {
        const m = q.match;
        const hit = Object.keys(m).every((k) => (k === 'relTier' ? match.rel >= m.relTier : match[k] === m[k]));
        if (!hit) continue;
        this.quests[q.id] = (this.quests[q.id] || 0) + 1;
        if (this.quests[q.id] >= q.count) {
          this.done.push(q.id);
          this.events$.emit('quest', q);
          this.reward(q.reward, 'Misión: ' + q.text);
        }
      }
    }
    onBuild(kind, data) {
      if (kind === 'buy') this.bump({ buy: true, defId: data.defId });
      if (kind === 'opening') this.bump({ opening: true });
      if (kind === 'room') this.bump({ room: true });
      this.addXP(kind === 'room' ? 10 : 3);
    }
    onSimEvent(e) {
      if (e.kind !== 'done' || !e.data) return;
      const d = e.data;
      if (CB.ACTIONS[d.action] && CB.ACTIONS[d.action].event) return; // los eventos dan su propia recompensa
      this.addXP(d.action === 'talk' ? CB.XP.talk : CB.XP.action + (d.source === 'order' ? CB.XP.order : 0));
      this.bump({ action: d.action });
      if (d.action === 'talk') {
        const c = this.sim.char(e.who);
        this.bump({ rel: Math.max(...Object.values(c.relationships)) });
      }
    }
    relTier(v) { return CB.REL_TIERS.find(([min]) => v >= min)[1]; }

    // ---------- eventos cronometrados ----------
    eventOf(c) {
      const a = c && c.action;
      return a && a.phase === 'do' && CB.ACTIONS[a.id].event ? CB.ACTIONS[a.id].event : null;
    }
    /** Llamar tras cada paso de simulación: abre y cierra eventos según la acción de cada personaje. */
    update() {
      for (const c of this.sim.chars) {
        const type = this.eventOf(c), st = this.events[c.id];
        if (type && !st) this.events[c.id] = { type, points: 0, cd: {}, won: false };
        else if (!type && st) {
          delete this.events[c.id];
          if (!st.won) {
            const E = CB.EVENTS[st.type], frac = Math.min(1, st.points / E.goal);
            const r = { money: Math.round(E.reward.money * E.partial * frac), xp: Math.round(E.reward.xp * E.partial * frac) };
            this.events$.emit('eventEnd', { char: c, win: false, event: E, points: st.points });
            if (r.money || r.xp) this.reward(r, E.name + ' (parcial)');
          }
        }
      }
    }
    eventState(charId) {
      const st = this.events[charId];
      if (!st) return null;
      const c = this.sim.char(charId), A = CB.ACTIONS[c.action.id], E = CB.EVENTS[st.type];
      return { type: st.type, event: E, points: st.points, left: A.duration - c.action.elapsed, total: A.duration, cd: st.cd };
    }
    eventAction(charId, actId) {
      const st = this.events[charId];
      if (!st) return fail('No hay ningún evento en marcha.');
      const c = this.sim.char(charId), E = CB.EVENTS[st.type], act = E.actions.find((a) => a.id === actId);
      if ((st.cd[actId] || 0) > this.sim.minute) return fail(act.label + ': disponible en ' + (st.cd[actId] - this.sim.minute) + ' min.');
      if (act.energy > 0 && c.needs.energy < act.energy) return fail(c.name + ' no tiene energía suficiente (necesita ' + act.energy + ').');
      c.needs.energy = CB.clamp(c.needs.energy - act.energy, 0, 100);
      for (const [n, v] of Object.entries(act.needs || {})) c.needs[n] = CB.clamp(c.needs[n] + v, 0, 100);
      if (act.cooldown) st.cd[actId] = this.sim.minute + act.cooldown;
      st.points += act.points;
      if (st.points >= E.goal) {
        st.won = true;
        this.events$.emit('eventEnd', { char: c, win: true, event: E, points: st.points });
        this.reward(E.reward, E.name);
        this.bump({ eventWin: st.type });
        this.sim.complete(charId);
        this.update();
      }
      return ok({ points: st.points, gained: act.points });
    }
  }

  CB.Progress = Progress;
  if (typeof module !== 'undefined') module.exports = CB;
})(typeof window !== 'undefined' ? window : globalThis);
