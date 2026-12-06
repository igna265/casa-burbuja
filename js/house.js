/* Sistema de construcción: habitaciones, paredes, aberturas, objetos, dinero y validaciones.
   No conoce a los personajes ni a la presentación. Trabaja solo en coordenadas de cuadrícula. */
(function (G) {
  const CB = (G.CB = G.CB || {});

  const ok = (extra) => Object.assign({ ok: true }, extra || {});
  const fail = (reason, extra) => Object.assign({ ok: false, reason }, extra || {});

  class House {
    constructor(data, funds) {
      this.data = CB.deepClone(data);
      if (!this.data.lot) this.data.lot = { w: CB.CONFIG.grid.w, d: CB.CONFIG.grid.d };
      this.W = this.data.lot.w;
      this.D = this.data.lot.d;
      this.funds = funds;
      this.sessionBought = new Set();
      this.level = Infinity; // nivel del hogar (lo fija el sistema de progreso) // objetos comprados en la sesión de construcción actual
      this.version = 0; // aumenta con cada cambio: la simulación y la vista lo usan para resincronizar
      this.rebuild();
    }

    toData() { return CB.deepClone(this.data); }

    // ---------- cachés derivadas ----------
    rebuild() {
      const { W, D } = this;
      this.cellRoom = new Array(W * D).fill(null);
      for (const r of this.data.rooms) {
        for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) this.cellRoom[z * W + x] = r.id;
      }
      this.blockedSet = new Set(this.data.blocked.map(([x, z]) => x + ',' + z));
      // ocupación por capa
      this.occ = new Map(); // "x,z" -> id de objeto que bloquea
      this.floorOcc = new Map();
      for (const o of this.data.objects) {
        const def = CB.CATALOG_BY_ID[o.defId];
        const map = def.layer === 'floor' ? this.floorOcc : this.occ;
        for (const c of this.footprint(def, o.x, o.z, o.rot)) map.set(c.x + ',' + c.z, o.id);
      }
      this.walls = this.computeWalls();
      this.version++;
    }

    computeWalls() {
      const { W, D } = this;
      const walls = new Map();
      for (let z = 0; z <= D; z++)
        for (let x = 0; x < W; x++) {
          const a = this.roomAt(x, z - 1), b = this.roomAt(x, z);
          if (a !== b) walls.set('h,' + x + ',' + z, { key: 'h,' + x + ',' + z, type: 'h', x, z, a, b });
        }
      for (let z = 0; z < D; z++)
        for (let x = 0; x <= W; x++) {
          const a = this.roomAt(x - 1, z), b = this.roomAt(x, z);
          if (a !== b) walls.set('v,' + x + ',' + z, { key: 'v,' + x + ',' + z, type: 'v', x, z, a, b });
        }
      return walls;
    }

    // ---------- consultas básicas ----------
    inBounds(x, z) { return x >= 0 && z >= 0 && x < this.W && z < this.D; }
    roomAt(x, z) { return this.inBounds(x, z) ? this.cellRoom[z * this.W + x] : null; }
    room(id) { return this.data.rooms.find((r) => r.id === id) || null; }
    obj(id) { return this.data.objects.find((o) => o.id === id) || null; }
    def(o) { return CB.CATALOG_BY_ID[o.defId]; }
    isBlockedCell(x, z) { return this.blockedSet.has(x + ',' + z); }
    edgeBetween(ax, az, bx, bz) { return ax === bx ? 'h,' + ax + ',' + Math.max(az, bz) : 'v,' + Math.max(ax, bx) + ',' + az; }
    opening(key) { return this.data.openings[key] || null; }
    hasWall(key) { return this.walls.has(key); }
    newId(prefix) { return prefix + this.data.nextId++; }

    /** ¿Se puede pasar de una celda a la vecina? Misma habitación: sí. Distinta: solo por una puerta. */
    passable(ax, az, bx, bz) {
      const ra = this.roomAt(ax, az), rb = this.roomAt(bx, bz);
      if (!ra || !rb) return false; // el exterior no es navegable en el prototipo
      if (ra === rb) return true;
      const op = this.opening(this.edgeBetween(ax, az, bx, bz));
      return !!op && op.type === 'door';
    }

    walkable(x, z, ignoreObjId) {
      if (!this.roomAt(x, z)) return false;
      const o = this.occ.get(x + ',' + z);
      return !o || o === ignoreObjId;
    }

    // ---------- objetos ----------
    footprint(def, x, z, rot) {
      const odd = rot % 2 === 1;
      const fw = odd ? def.size[1] : def.size[0];
      const fd = odd ? def.size[0] : def.size[1];
      const cells = [];
      for (let j = 0; j < fd; j++) for (let i = 0; i < fw; i++) cells.push({ x: x + i, z: z + j });
      return cells;
    }

    /** Centro del objeto en coordenadas de cuadrícula (flotantes). */
    center(def, x, z, rot) {
      const odd = rot % 2 === 1;
      return { x: x + (odd ? def.size[1] : def.size[0]) / 2, z: z + (odd ? def.size[0] : def.size[1]) / 2 };
    }

    /** Puntos de uso: celda donde se para el personaje (x,z), punto del asiento (sx,sz) y orientaciones. */
    spotsFor(def, x, z, rot) {
      const cells = this.footprint(def, x, z, rot);
      const inFp = new Set(cells.map((c) => c.x + ',' + c.z));
      const spots = [];
      if (def.spots === 'front') {
        const [fx, fz] = CB.FRONT[rot];
        const depth = rot % 2 === 1 ? def.size[0] : def.size[1];
        for (const c of cells) {
          if (inFp.has(c.x + fx + ',' + (c.z + fz))) continue; // no es la fila delantera
          const bx = c.x - fx * (depth - 1), bz = c.z - fz * (depth - 1);
          spots.push({ x: c.x + fx, z: c.z + fz, from: c, sx: (c.x + bx) / 2 + 0.5, sz: (c.z + bz) / 2 + 0.5, face: (rot + 2) % 4, seatFace: rot });
        }
        if (def.seat === 'spot') {
          // asiento delante del objeto (silla de escritorio), centrado lateralmente y mirando al objeto
          const ctr = this.center(def, x, z, rot);
          for (const s of spots) {
            const lat = fx === 0 ? { sx: ctr.x, sz: s.z + 0.5 - fz * 0.3 } : { sx: s.x + 0.5 - fx * 0.3, sz: ctr.z };
            Object.assign(s, lat, { seatFace: (rot + 2) % 4 });
          }
        }
      } else if (def.spots === 'around') {
        for (const c of cells)
          for (let r = 0; r < 4; r++) {
            const [dx, dz] = CB.FRONT[r];
            const nx = c.x + dx, nz = c.z + dz;
            if (inFp.has(nx + ',' + nz)) continue;
            spots.push({ x: nx, z: nz, from: c, sx: c.x + 0.5, sz: c.z + 0.5, face: (r + 2) % 4, seatFace: rot });
          }
      } else if (def.spots === 'on') {
        for (const c of cells) spots.push({ x: c.x, z: c.z, from: c, sx: c.x + 0.5, sz: c.z + 0.5, face: rot, seatFace: rot, on: true });
      }
      spots.sort((a, b) => a.z - b.z || a.x - b.x);
      return spots;
    }

    objSpots(o) { return this.spotsFor(this.def(o), o.x, o.z, o.rot); }

    /** Un punto de uso es válido si es suelo de una habitación, libre, y no hay pared entre él y el objeto. */
    spotValid(spot, ignoreObjId, extraBlocked) {
      if (!this.roomAt(spot.x, spot.z)) return false;
      if (extraBlocked && extraBlocked.has(spot.x + ',' + spot.z)) return false;
      if (spot.on) return this.walkable(spot.x, spot.z);
      if (!this.walkable(spot.x, spot.z, ignoreObjId)) return false;
      return this.roomAt(spot.from.x, spot.from.z) === this.roomAt(spot.x, spot.z) || this.passable(spot.from.x, spot.from.z, spot.x, spot.z);
    }

    doorCells() {
      const s = new Set();
      for (const [key, op] of Object.entries(this.data.openings)) {
        if (op.type !== 'door') continue;
        const [t, xs, zs] = key.split(','); const x = +xs, z = +zs;
        if (t === 'h') { s.add(x + ',' + (z - 1)); s.add(x + ',' + z); } else { s.add(x - 1 + ',' + z); s.add(x + ',' + z); }
      }
      return s;
    }

    /** Validación completa de colocación. ignoreId = objeto que se está moviendo. */
    canPlace(defId, x, z, rot, ignoreId) {
      const def = CB.CATALOG_BY_ID[defId];
      if (!def) return fail('Objeto desconocido.');
      const cells = this.footprint(def, x, z, rot);
      const spots = this.spotsFor(def, x, z, rot);
      const base = { cells, spots };
      let roomId;
      for (const c of cells) {
        if (!this.inBounds(c.x, c.z)) return fail('Fuera del terreno.', base);
        const r = this.roomAt(c.x, c.z);
        if (!r) return fail('Debe ir dentro de una habitación.', base);
        if (roomId && r !== roomId) return fail('Atravesaría una pared.', base);
        roomId = r;
        const key = c.x + ',' + c.z;
        if (def.layer === 'floor') {
          const f = this.floorOcc.get(key);
          if (f && f !== ignoreId) return fail('Ya hay una alfombra aquí.', base);
        } else {
          const o = this.occ.get(key);
          if (o && o !== ignoreId) return fail('Se superpone con ' + this.def(this.obj(o)).name + '.', base);
        }
      }
      if (def.layer !== 'floor') {
        const doors = this.doorCells();
        if (cells.some((c) => doors.has(c.x + ',' + c.z))) return fail('Bloquearía el paso de una puerta.', base);
      }
      // Debe quedar al menos un punto de uso accesible
      const fpSet = def.layer === 'floor' ? null : new Set(cells.map((c) => c.x + ',' + c.z));
      const validSpots = spots.filter((s) => this.spotValid(s, ignoreId, s.on ? null : fpSet));
      if (!validSpots.length) return fail('Nadie podría usarlo: necesita espacio libre delante.', base);
      // No debe dejar sin acceso a otros objetos
      if (fpSet) {
        for (const o of this.data.objects) {
          if (o.id === ignoreId) continue;
          const spotsO = this.objSpots(o);
          const any = spotsO.some((s) => this.spotValid(s, ignoreId, fpSet));
          if (!any) return fail('Dejaría sin acceso a ' + this.def(o).name + '.', base);
        }
      }
      return ok(Object.assign(base, { roomId, validSpots }));
    }

    buy(defId, x, z, rot) {
      const def = CB.CATALOG_BY_ID[defId];
      if ((def.level || 1) > this.level) return fail('Se desbloquea en el nivel ' + def.level + '.');
      if (this.funds < def.cost) return fail('Fondos insuficientes: cuesta ' + CB.fmtMoney(def.cost) + '.');
      const v = this.canPlace(defId, x, z, rot);
      if (!v.ok) return v;
      const o = { id: this.newId('f'), defId, x, z, rot };
      this.data.objects.push(o);
      this.funds -= def.cost;
      this.sessionBought.add(o.id);
      this.rebuild();
      return ok({ obj: o, cost: def.cost });
    }

    move(id, x, z, rot) {
      const o = this.obj(id);
      if (!o) return fail('El objeto ya no existe.');
      const v = this.canPlace(o.defId, x, z, rot, id);
      if (!v.ok) return v;
      Object.assign(o, { x, z, rot });
      this.rebuild();
      return ok({ obj: o });
    }

    sellValue(id) {
      const o = this.obj(id);
      if (!o) return 0;
      const def = this.def(o);
      return this.sessionBought.has(id) ? def.cost : Math.floor(def.cost * CB.CONFIG.sellRate);
    }

    /** Vender devuelve dinero (70 % o 100 % si se compró en esta sesión). Eliminar lo descarta sin reembolso. */
    remove(id, sell) {
      const o = this.obj(id);
      if (!o) return fail('El objeto ya no existe.');
      const refund = sell ? this.sellValue(id) : 0;
      this.data.objects = this.data.objects.filter((x) => x.id !== id);
      this.sessionBought.delete(id);
      this.funds += refund;
      this.rebuild();
      return ok({ refund, def: this.def(o) });
    }

    // ---------- lote ----------
    /** Amplía el lote hacia el este (dw) o el sur (dd): las celdas existentes no cambian de coordenadas. */
    lotExpandCost(dw, dd) { return ((this.W + dw) * (this.D + dd) - this.W * this.D) * CB.CONFIG.lotCostPerCell; }
    expandLot(dw, dd) {
      const max = CB.CONFIG.lotMax;
      if (this.W + dw > max.w || this.D + dd > max.d) return fail('El lote ya tiene el tamaño máximo (' + max.w + '×' + max.d + ' m).');
      const cost = this.lotExpandCost(dw, dd);
      if (cost > this.funds) return fail('Fondos insuficientes: cuesta ' + CB.fmtMoney(cost) + '.');
      this.data.lot = { w: this.W + dw, d: this.D + dd };
      this.W = this.data.lot.w; this.D = this.data.lot.d;
      this.funds -= cost;
      this.rebuild();
      return ok({ cost, w: this.W, d: this.D });
    }

    // ---------- habitaciones ----------
    rectProblem(x, z, w, d, ignoreRoomId) {
      const { minW, minD } = CB.CONFIG.room;
      if (w < minW || d < minD) return 'Mínimo ' + minW + '×' + minD + ' celdas.';
      for (let j = z; j < z + d; j++)
        for (let i = x; i < x + w; i++) {
          if (!this.inBounds(i, j)) return 'Fuera del terreno.';
          if (this.isBlockedCell(i, j)) return 'Hay una celda bloqueada (árbol).';
          const r = this.roomAt(i, j);
          if (r && r !== ignoreRoomId) return 'Se superpone con ' + this.room(r).name + '.';
        }
      return null;
    }

    roomCost(w, d) { return w * d * CB.CONFIG.room.costPerCell; }

    canCreateRoom(x, z, w, d) {
      const p = this.rectProblem(x, z, w, d);
      if (p) return fail(p);
      const cost = this.roomCost(w, d);
      if (cost > this.funds) return fail('Fondos insuficientes: cuesta ' + CB.fmtMoney(cost) + '.', { cost });
      return ok({ cost });
    }

    createRoom(x, z, w, d) {
      const v = this.canCreateRoom(x, z, w, d);
      if (!v.ok) return v;
      const n = this.data.rooms.length;
      const room = { id: this.newId('r'), name: 'Habitación ' + (n + 1), x, z, w, d, floor: CB.FLOORS[n % CB.FLOORS.length], wall: CB.WALLS[n % CB.WALLS.length] };
      this.data.rooms.push(room);
      this.funds -= v.cost;
      this.rebuild();
      this.pruneOpenings();
      return ok({ room, cost: v.cost });
    }

    /** Elimina aberturas cuyo segmento ya no es pared (se mueven/eliminan junto con la pared). */
    pruneOpenings() {
      let refund = 0, removed = 0;
      for (const key of Object.keys(this.data.openings)) {
        if (!this.walls.has(key)) {
          const op = this.data.openings[key];
          refund += Math.floor(CB.CONFIG[op.type].cost * CB.CONFIG.sellRate);
          delete this.data.openings[key];
          removed++;
        }
      }
      if (removed) { this.funds += refund; this.rebuild(); }
      return { removed, refund };
    }

    objectsInRoom(roomId) {
      return this.data.objects.filter((o) => this.roomAt(o.x, o.z) === roomId);
    }

    /** Ampliar o achicar un lado: side = 'n'|'s'|'e'|'w', delta = +1 / -1. Transaccional: revierte si algo queda inválido. */
    resizeRoom(id, side, delta) {
      const r = this.room(id);
      if (!r) return fail('La habitación no existe.');
      const n = { x: r.x, z: r.z, w: r.w, d: r.d };
      if (side === 'n') { n.z -= delta; n.d += delta; }
      if (side === 's') { n.d += delta; }
      if (side === 'w') { n.x -= delta; n.w += delta; }
      if (side === 'e') { n.w += delta; }
      const p = this.rectProblem(n.x, n.z, n.w, n.d, id);
      if (p) return fail(p);
      const inside = this.objectsInRoom(id);
      for (const o of inside)
        for (const c of this.footprint(this.def(o), o.x, o.z, o.rot))
          if (c.x < n.x || c.z < n.z || c.x >= n.x + n.w || c.z >= n.z + n.d) return fail('Quedaría fuera: ' + this.def(o).name + '. Muévelo antes.');
      const diff = n.w * n.d - r.w * r.d;
      const cost = diff > 0 ? diff * CB.CONFIG.room.costPerCell : -Math.floor(-diff * CB.CONFIG.room.costPerCell * CB.CONFIG.sellRate);
      if (cost > this.funds) return fail('Fondos insuficientes: cuesta ' + CB.fmtMoney(cost) + '.');
      return this.transaction(() => {
        Object.assign(r, n);
        this.funds -= cost;
        this.rebuild();
        this.pruneOpenings();
        const bad = this.validateObjects();
        if (bad) return fail(bad);
        return ok({ cost });
      });
    }

    deleteRoom(id) {
      const r = this.room(id);
      if (!r) return fail('La habitación no existe.');
      return this.transaction(() => {
        let refund = 0;
        for (const o of this.objectsInRoom(id)) refund += this.remove(o.id, true).refund;
        this.data.rooms = this.data.rooms.filter((x) => x.id !== id);
        const roomRefund = Math.floor(this.roomCost(r.w, r.d) * CB.CONFIG.sellRate);
        this.funds += roomRefund;
        this.rebuild();
        const pr = this.pruneOpenings();
        const bad = this.validateObjects();
        if (bad) return fail(bad);
        return ok({ refund: refund + roomRefund + pr.refund });
      });
    }

    setRoomStyle(id, key) {
      const r = this.room(id);
      if (!r) return fail('La habitación no existe.');
      const list = key === 'floor' ? CB.FLOORS : CB.WALLS;
      r[key] = list[(list.indexOf(r[key]) + 1) % list.length];
      this.rebuild();
      return ok({ value: r[key] });
    }

    validateObjects() {
      for (const o of this.data.objects) {
        const v = this.canPlace(o.defId, o.x, o.z, o.rot, o.id);
        if (!v.ok) return this.def(o).name + ': ' + v.reason;
      }
      return null;
    }

    transaction(fn) {
      const snap = CB.deepClone(this.data), funds = this.funds;
      const res = fn();
      if (!res.ok) { this.data = snap; this.funds = funds; this.rebuild(); }
      return res;
    }

    // ---------- puertas y ventanas ----------
    canPlaceOpening(key, type) {
      const wall = this.walls.get(key);
      if (!wall) return fail('Solo se puede colocar sobre una pared.');
      if (this.data.openings[key]) return fail('Ese tramo de pared ya tiene una ' + (this.data.openings[key].type === 'door' ? 'puerta' : 'ventana') + '.');
      const cost = CB.CONFIG[type].cost;
      if (cost > this.funds) return fail('Fondos insuficientes.');
      if (type === 'door') {
        const [t, xs, zs] = key.split(','); const x = +xs, z = +zs;
        const cells = t === 'h' ? [[x, z - 1], [x, z]] : [[x - 1, z], [x, z]];
        for (const [cx, cz] of cells) {
          const o = this.occ.get(cx + ',' + cz);
          if (o) return fail('Hay un objeto bloqueando: ' + this.def(this.obj(o)).name + '.');
        }
        // puertas contiguas en el mismo eje: incompatibles (sin pared entre marcos)
        const nb = t === 'h' ? ['h,' + (x - 1) + ',' + z, 'h,' + (x + 1) + ',' + z] : ['v,' + x + ',' + (z - 1), 'v,' + x + ',' + (z + 1)];
        if (nb.some((k) => this.data.openings[k] && this.data.openings[k].type === 'door')) return fail('Demasiado cerca de otra puerta.');
      }
      return ok({ cost, wall });
    }

    placeOpening(key, type) {
      const v = this.canPlaceOpening(key, type);
      if (!v.ok) return v;
      this.data.openings[key] = { id: this.newId('o'), type };
      this.funds -= v.cost;
      this.rebuild();
      return ok({ cost: v.cost });
    }

    removeOpening(key) {
      const op = this.data.openings[key];
      if (!op) return fail('No hay abertura ahí.');
      delete this.data.openings[key];
      const refund = Math.floor(CB.CONFIG[op.type].cost * CB.CONFIG.sellRate);
      this.funds += refund;
      this.rebuild();
      return ok({ refund, type: op.type });
    }

    /** Segmento de pared más cercano a un punto (coordenadas de cuadrícula flotantes). */
    nearestWall(gx, gz, maxDist) {
      let best = null, bd = maxDist == null ? 0.45 : maxDist;
      for (const w of this.walls.values()) {
        const cx = w.type === 'h' ? w.x + 0.5 : w.x;
        const cz = w.type === 'h' ? w.z : w.z + 0.5;
        const d = w.type === 'h' ? Math.max(Math.abs(gx - cx) - 0.5, 0) + Math.abs(gz - cz) : Math.abs(gx - cx) + Math.max(Math.abs(gz - cz) - 0.5, 0);
        if (d < bd) { bd = d; best = w; }
      }
      return best;
    }
  }

  /* ---------- guardado versionado ----------
     v1: sin lote (cuadrícula fija 18×14) → v2: house.lot. Cada migración sube una versión. */
  CB.SAVE_VERSION = 2;
  const MIGRATIONS = {
    1: (s) => { s.house.lot = { w: CB.CONFIG.grid.w, d: CB.CONFIG.grid.d }; s.version = 2; return s; },
  };
  CB.migrateSave = function (save) {
    const s = CB.deepClone(save);
    if (!s || !s.house || !s.sim || typeof s.version !== 'number') throw new Error('archivo no válido');
    if (s.version > CB.SAVE_VERSION) throw new Error('la partida es de una versión más nueva del juego');
    while (s.version < CB.SAVE_VERSION) { const m = MIGRATIONS[s.version]; if (!m) throw new Error('versión ' + s.version + ' sin migración'); m(s); }
    return s;
  };

  CB.House = House;
  if (typeof module !== 'undefined') module.exports = CB;
})(typeof window !== 'undefined' ? window : globalThis);
