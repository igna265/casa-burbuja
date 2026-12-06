/* Controlador del juego: modos, herramientas, entrada, interfaz y guardado.
   Llama a House (reglas de construcción) y Simulation (reglas de vida); la vista solo dibuja. */
(function () {
  const CB = window.CB;
  const $ = (s) => document.querySelector(s);
  const SAVE_KEY = 'casaBurbuja.save.v1';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtMin = (m) => (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : '') : m + ' min').trim();

  class Game {
    constructor() {
      this.mode = 'live';
      this.speed = 1;
      this.acc = 0;
      this.tool = 'select';
      this.placing = null; // { defId, rot }
      this.moving = null; // { id, rot }
      this.hover = null;
      this.selObj = null; this.selRoom = null; this.selOpening = null; this.pendingRoom = null;
      this.selChar = 'c1';
      this.cat = 'Todo';
      this.wallMode = 'cut';
      this.confirmDelete = null;
      this.setup(CB.START.funds, CB.START.house, CB.START.sim, CB.START.progress);
      this.view = new CB.View($('#stage'), this.house, this.sim);
      this.view.setSelectedChar(this.selChar);
      this.frameHouse();
      if (window.innerWidth < 600) this.view.cam.zoom = 0.9;
      try { this.thumbs = CB.View.thumbnails(CB.CATALOG.map((d) => d.id)); } catch (e) { this.thumbs = {}; }
      this.bindUI();
      this.bindPointer();
      this.bindKeys();
      this.renderCatalog();
      this.setSpeed(1);
      document.querySelector('[data-mode="live"]').classList.add('active');
      this.renderLog();
      this.lastFunds = this.house.funds;
      this.refresh();
      this.ar = new CB.ARMode(this);
      CB.Models.loadPack('assets/models/', (n) => { this.view.syncHouse(true); try { this.thumbs = CB.View.thumbnails(CB.CATALOG.map((d) => d.id)); } catch (_) {} this.renderCatalog(); this.toast(n + ' modelos GLB cargados.', 'done'); });
      let last = performance.now(), uiT = 0;
      const frame = (t, xrFrame) => {
        if (this.ar.mode) { this.ar.onFrame(xrFrame); this.ar.tick(); }
        const dt = Math.min(0.1, (t - last) / 1000); last = t;
        if (this.mode === 'live') {
          this.acc += dt * CB.CONFIG.speeds[this.speed];
          let n = 0;
          while (this.acc >= 1 && n < 60) { this.sim.step(); this.progress.update(); this.acc -= 1; n++; }
          if (n === 60) this.acc = 0;
        }
        this.view.update(dt, Math.min(1, this.acc));
        uiT += dt;
        if (uiT > 0.15) { uiT = 0; this.refresh(); }
      };
      this.view.renderer.setAnimationLoop(frame); // también sirve para WebXR
      this.toast('¡Bienvenido a Casa Burbuja! Selecciona a Lía o a Teo y dales una orden.', 'money');
    }

    /** Centra la cámara en las habitaciones construidas. */
    frameHouse() {
      const R = this.house.data.rooms;
      if (!R.length) return this.view.cam.lookAt(this.view.g2l(this.house.W / 2, this.house.D / 2), true);
      const x0 = Math.min(...R.map((r) => r.x)), x1 = Math.max(...R.map((r) => r.x + r.w)), z0 = Math.min(...R.map((r) => r.z)), z1 = Math.max(...R.map((r) => r.z + r.d));
      this.view.cam.lookAt(this.view.g2l((x0 + x1) / 2, (z0 + z1) / 2), true);
    }

    setup(funds, houseData, simData, progressData) {
      this.house = new CB.House(houseData, funds);
      this.sim = new CB.Simulation(this.house, simData);
      this.sim.events.on('event', (e) => this.onSimEvent(e));
      this.progress = new CB.Progress(this.house, this.sim, progressData);
      const P = this.progress.events$;
      P.on('levelup', (e) => { this.toast('¡NIVEL ' + e.level + '! ' + (e.unlocked.length ? 'Desbloqueado: ' + e.unlocked.join(', ') : ''), 'done'); this.renderCatalog && this.renderCatalog(); });
      P.on('reward', (e) => this.toast(e.why + ': +' + CB.fmtMoney(e.money) + ' · +' + e.xp + ' XP', 'money'));
      P.on('quest', (q) => this.toast('Misión completada: ' + q.text, 'done'));
      P.on('eventEnd', (e) => this.toast(e.win ? e.char.name + ' ganó «' + e.event.name + '» (' + e.points + ' pts)' : e.char.name + ': «' + e.event.name + '» terminó con ' + e.points + '/' + e.event.goal + ' pts', e.win ? 'done' : 'fail'));
      if (this.renderQuests) this.renderQuests();
      if (this.view) {
        this.view.house = this.house; this.view.sim = this.sim;
        this.view.syncHouse(true); this.view.resetChars(); this.view.setSelectedChar(this.selChar);
        this.renderLog();
      }
    }

    // ---------------- eventos de simulación ----------------
    onSimEvent(e) {
      this.logDirty = true;
      const mine = e.who === this.selChar;
      if (e.kind === 'fail') this.toast(e.text, 'fail');
      else if (e.kind === 'done' || e.kind === 'need') {
        if (this.view) this.view.burst(e.who, e.kind === 'need' ? 0x7dfff0 : 0xffe96b);
        if (mine || e.kind === 'done') this.toast('✓ ' + e.text, 'done');
      } else if (e.kind === 'start' && mine) this.toast(e.text);
    }

    toast(text, kind) {
      const box = $('#toasts');
      const el = document.createElement('div');
      el.className = 'toast ' + (kind || '');
      el.textContent = text;
      box.appendChild(el);
      while (box.children.length > 4) box.removeChild(box.firstChild);
      setTimeout(() => el.remove(), 3300);
    }

    // ---------------- modos ----------------
    setMode(mode) {
      if (mode === this.mode) return;
      if (mode === 'build') {
        this.mode = 'build';
        document.body.classList.add('build');
        this.house.sessionBought.clear();
        this.prevWall = this.wallMode;
        this.setWalls('down');
        this.view.setBuildMode(true);
        this.closePopup();
        this.setTool('select');
        this.toast('Modo Construir: el tiempo se detiene.', 'money');
      } else {
        this.cancelTool();
        this.mode = 'live';
        document.body.classList.remove('build');
        this.view.setBuildMode(false);
        this.view.setSelection(null); this.view.setRoomSelection(null);
        this.selObj = this.selRoom = this.selOpening = this.pendingRoom = null;
        this.house.sessionBought.clear();
        this.sim.onHouseChanged();
        this.setWalls(this.prevWall || 'cut');
        this.save(true);
        this.toast('Cambios guardados. La vida continúa.', 'done');
      }
      $('#livePanel').hidden = this.mode !== 'live';
      $('#buildPanel').hidden = this.mode !== 'build';
      document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === this.mode));
      $('#stepBtn').disabled = this.mode === 'build';
      this.refresh();
    }

    setSpeed(s) {
      this.speed = s;
      document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', +b.dataset.speed === s));
    }

    setWalls(m) {
      this.wallMode = m;
      this.view.setWallMode(m);
      $('#wallsBtn').textContent = 'MUROS: ' + { cut: 'CORTE', up: 'ALTOS', down: 'BAJOS' }[m];
    }

    // ---------------- herramientas de construcción ----------------
    setTool(tool) {
      this.cancelTool();
      this.tool = tool;
      document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
      this.renderSelbox();
    }

    cancelTool() {
      if (this.moving) { this.view.hideObject(null); this.toast('Movimiento cancelado: vuelve a su sitio.'); }
      this.placing = null; this.moving = null; this.pendingRoom = null; this.roomDrag = null;
      this.view.clearPreview();
      document.querySelectorAll('.item').forEach((i) => i.classList.remove('sel'));
    }

    startPlacing(defId) {
      if (this.mode !== 'build') this.setMode('build');
      this.cancelTool();
      this.tool = 'place';
      document.querySelectorAll('[data-tool]').forEach((b) => b.classList.remove('active'));
      this.placing = { defId, rot: 0 };
      this.selObj = null; this.view.setSelection(null);
      document.querySelectorAll('.item').forEach((i) => i.classList.toggle('sel', i.dataset.id === defId));
      this.renderSelbox();
      if (this.hover) this.updateHover(this.hover);
    }

    startMoving(id) {
      const o = this.house.obj(id);
      if (!o) return;
      this.cancelTool();
      this.tool = 'move';
      this.moving = { id, rot: o.rot };
      this.view.hideObject(id);
      this.view.setSelection(null);
      this.renderSelbox();
      if (this.hover) this.updateHover(this.hover);
    }

    anchorFor(defId, rot, cell) {
      const def = CB.CATALOG_BY_ID[defId];
      const fw = rot % 2 ? def.size[1] : def.size[0], fd = rot % 2 ? def.size[0] : def.size[1];
      return { x: cell.x - Math.floor((fw - 1) / 2), z: cell.z - Math.floor((fd - 1) / 2) };
    }

    rotate() {
      if (this.placing) { this.placing.rot = (this.placing.rot + 1) % 4; if (this.hover) this.updateHover(this.hover); return; }
      if (this.moving) { this.moving.rot = (this.moving.rot + 1) % 4; if (this.hover) this.updateHover(this.hover); return; }
      if (this.selObj) {
        const o = this.house.obj(this.selObj);
        const r = this.house.move(o.id, o.x, o.z, (o.rot + 1) % 4);
        if (!r.ok) this.toast('No se puede girar aquí: ' + r.reason, 'fail');
        this.view.setSelection(this.selObj);
        this.renderSelbox();
      }
    }

    updateHover(p) {
      this.hover = p;
      if (this.mode !== 'build' || !p.cell) return;
      if (this.placing || this.moving) {
        const defId = this.placing ? this.placing.defId : this.house.obj(this.moving.id).defId;
        const rot = this.placing ? this.placing.rot : this.moving.rot;
        const a = this.anchorFor(defId, rot, p.cell);
        const res = this.house.canPlace(defId, a.x, a.z, rot, this.moving ? this.moving.id : undefined);
        if (this.placing && res.ok && this.house.funds < CB.CATALOG_BY_ID[defId].cost) { res.ok = false; res.reason = 'Fondos insuficientes.'; }
        this.ghost = { defId, x: a.x, z: a.z, rot, res };
        this.view.showGhost(defId, a.x, a.z, rot, res);
        this.setSelHint(res.ok ? '✔ Ubicación válida — toca otra vez o ✓ para ' + (this.placing ? 'comprar' : 'soltar') + '. Arrastra para mover; ↻ gira.' : '✘ ' + res.reason);
      } else if (this.tool === 'door' || this.tool === 'window') {
        const w = this.house.nearestWall(p.gx, p.gz);
        this.edgeKey = w ? w.key : '';
        if (!w) { this.view.clearPreview(); this.setSelHint('Acerca el cursor a un tramo de pared.'); return; }
        const existing = this.house.opening(w.key);
        const res = existing ? { ok: true } : this.house.canPlaceOpening(w.key, this.tool);
        this.view.showEdge(w, res.ok);
        this.setSelHint(existing ? 'Clic para quitar esta ' + (existing.type === 'door' ? 'puerta' : 'ventana') + '.' : res.ok ? '✔ Clic para colocar ' + (this.tool === 'door' ? 'puerta' : 'ventana') + ' (' + CB.fmtMoney(CB.CONFIG[this.tool].cost) + ').' : '✘ ' + res.reason);
      } else if (this.tool === 'room' && !this.roomDrag && !this.pendingRoom) {
        this.setSelHint('Arrastra sobre el terreno para dibujar una habitación (mín. ' + CB.CONFIG.room.minW + '×' + CB.CONFIG.room.minD + ', ' + CB.fmtMoney(CB.CONFIG.room.costPerCell) + ' por celda).');
      }
    }

    setSelHint(t) { const h = $('#selHint'); if (h) h.textContent = t; }

    clickBuild(p) {
      if (this.placing) {
        if (!this.ghost) return;
        const g = this.ghost;
        const r = this.house.buy(g.defId, g.x, g.z, g.rot);
        if (r.ok) { this.toast('Comprado: ' + CB.CATALOG_BY_ID[g.defId].name + ' (−' + CB.fmtMoney(r.cost) + ')', 'money'); this.progress.onBuild('buy', { defId: g.defId }); }
        else this.toast(r.reason, 'fail');
        this.updateHover(p);
        return;
      }
      if (this.moving) {
        if (!this.ghost) return;
        const g = this.ghost;
        const r = this.house.move(this.moving.id, g.x, g.z, g.rot);
        if (!r.ok) { this.toast(r.reason, 'fail'); return; }
        const id = this.moving.id;
        this.moving = null; this.view.hideObject(null); this.view.clearPreview();
        this.tool = 'select'; this.selObj = id; this.view.setSelection(id);
        this.toast('Objeto colocado. Conserva sus datos y valor.', 'done');
        this.renderSelbox();
        return;
      }
      if (this.tool === 'door' || this.tool === 'window') {
        const w = this.house.nearestWall(p.gx, p.gz);
        if (!w) return;
        if (this.house.opening(w.key)) {
          const r = this.house.removeOpening(w.key);
          this.toast((r.type === 'door' ? 'Puerta' : 'Ventana') + ' quitada (+' + CB.fmtMoney(r.refund) + ')', 'money');
        } else {
          const r = this.house.placeOpening(w.key, this.tool);
          if (r.ok) { this.toast((this.tool === 'door' ? 'Puerta' : 'Ventana') + ' colocada (−' + CB.fmtMoney(r.cost) + ')', 'money'); this.progress.onBuild('opening'); }
          else this.toast(r.reason, 'fail');
        }
        this.updateHover(p);
        return;
      }
      if (this.tool === 'select' || this.tool === 'room') {
        this.confirmDelete = null;
        if (p.objId && this.tool === 'select') {
          this.selObj = p.objId; this.selRoom = null;
        } else if (p.cell && this.house.roomAt(p.cell.x, p.cell.z)) {
          this.selRoom = this.house.roomAt(p.cell.x, p.cell.z); this.selObj = null;
        } else { this.selObj = null; this.selRoom = null; }
        this.view.setSelection(this.selObj);
        this.view.setRoomSelection(this.selRoom);
        this.renderSelbox();
      }
    }

    // ---------------- entrada ----------------
    // ---------------- entrada (ratón y táctil) ----------------
    // Un dedo: tocar = seleccionar; arrastrar = mover cámara (o el fantasma al colocar, o dibujar habitación).
    // Dos dedos: pellizcar = zoom, desplazar = mover cámara. En táctil, colocar se confirma tocando dos veces el mismo sitio o con ✓.
    bindPointer() {
      const el = $('#stage');
      const pts = new Map();
      let down = null, pinch = null;
      const ghostKey = () => (this.ghost && (this.placing || this.moving) ? this.ghost.x + ',' + this.ghost.z + ',' + this.ghost.rot : this.edgeKey || '');
      const dragsGhost = () => this.mode === 'build' && (this.placing || this.moving);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('pointerdown', (e) => {
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 2) {
          const [p1, p2] = [...pts.values()];
          pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2, ang: Math.atan2(p2.y - p1.y, p2.x - p1.x) };
          if (this.roomDrag) { this.roomDrag = null; this.view.clearPreview(); }
          down = null;
          return;
        }
        if (pts.size > 2) return;
        const p = this.view.pick(e.clientX, e.clientY);
        down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, drag: false, button: e.button, touch: e.pointerType !== 'mouse', key: ghostKey(), p };
        if (this.mode === 'build' && this.tool === 'room' && e.button === 0 && p.cell) { this.pendingRoom = null; this.roomDrag = { start: p.cell, end: p.cell }; this.updateRoomDrag(); }
      });
      el.addEventListener('pointermove', (e) => {
        if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && pts.size >= 2) {
          const [p1, p2] = [...pts.values()];
          const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2, ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
          if (pinch.d > 10) this.view.zoomBy(d / pinch.d, mx, my);
          let da = ang - pinch.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
          this.view.orbit(-da, (my - pinch.my) * 0.006);
          pinch = { d, mx, my, ang };
          this.closePopup();
          return;
        }
        if (down) {
          if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.drag = true;
          if (this.roomDrag) {
            const p = this.view.pick(e.clientX, e.clientY);
            if (p.cell) { this.roomDrag.end = p.cell; this.updateRoomDrag(); }
          } else if (down.drag && dragsGhost() && down.button === 0) {
            this.updateHover(this.view.pick(e.clientX, e.clientY)); // arrastrar el fantasma con el dedo
          } else if (down.drag && (down.button === 2 || down.button === 1)) {
            this.view.orbit(-(e.clientX - down.lx) * 0.008, (e.clientY - down.ly) * 0.006);
            this.closePopup();
          } else if (down.drag) {
            this.view.pan(e.clientX - down.lx, e.clientY - down.ly);
            this.closePopup();
          }
          down.lx = e.clientX; down.ly = e.clientY;
        } else if (this.mode === 'build' && e.pointerType === 'mouse') {
          this.updateHover(this.view.pick(e.clientX, e.clientY));
        }
      });
      const end = (e) => {
        pts.delete(e.pointerId);
        if (pinch) { if (pts.size < 2) pinch = null; down = null; return; }
        if (!down) return;
        const d = down; down = null;
        if (this.roomDrag) { this.finishRoomDrag(); return; }
        if (d.drag) { if (dragsGhost()) this.renderSelbox(), this.updateHover(this.hover || d.p); return; }
        if (d.button === 2) { if (this.mode === 'build') this.cancelTool(), this.renderSelbox(); else this.closePopup(); return; }
        const p = this.view.pick(e.clientX, e.clientY);
        if (this.mode !== 'build') { this.clickLive(p, e.clientX, e.clientY); return; }
        const previewTool = this.placing || this.moving || this.tool === 'door' || this.tool === 'window';
        if (d.touch && previewTool) {
          // primer toque: previsualiza; segundo toque en el mismo sitio: confirma
          this.updateHover(p);
          if (ghostKey() === d.key && d.key) this.clickBuild(p);
          return;
        }
        this.updateHover(p);
        this.clickBuild(p);
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); pinch = null; down = null; });
      el.addEventListener('wheel', (e) => { e.preventDefault(); this.view.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
      el.addEventListener('auxclick', (e) => e.preventDefault());
    }

    updateRoomDrag() {
      const r = this.roomRect();
      const v = this.house.canCreateRoom(r.x, r.z, r.w, r.d);
      this.view.showRoomPreview(r.x, r.z, r.w, r.d, v.ok);
      this.setSelHint(r.w + '×' + r.d + ' celdas · ' + CB.fmtMoney(this.house.roomCost(r.w, r.d)) + (v.ok ? ' — suelta para revisar.' : ' — ✘ ' + v.reason));
    }
    roomRect() {
      const a = this.roomDrag.start, b = this.roomDrag.end;
      return { x: Math.min(a.x, b.x), z: Math.min(a.z, b.z), w: Math.abs(a.x - b.x) + 1, d: Math.abs(a.z - b.z) + 1 };
    }
    finishRoomDrag() {
      const r = this.roomRect();
      this.roomDrag = null;
      const v = this.house.canCreateRoom(r.x, r.z, r.w, r.d);
      if (!v.ok) {
        this.view.clearPreview();
        if (r.w * r.d > 1) this.toast(v.reason, 'fail');
        else { const id = this.house.roomAt(r.x, r.z); this.selRoom = id; this.view.setRoomSelection(id); }
        this.renderSelbox();
        return;
      }
      this.pendingRoom = r;
      this.renderSelbox();
    }

    clickLive(p, sx, sy) {
      if (p.charId) {
        this.selectChar(p.charId);
        this.closePopup();
        return;
      }
      if (p.objId) { this.openPopup(p.objId, sx, sy); return; }
      this.closePopup();
    }

    selectChar(id) {
      this.selChar = id;
      this.view.setSelectedChar(id);
      this.refresh(true);
    }

    bindKeys() {
      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT') return;
        const k = e.key.toLowerCase();
        if (k === ' ') { e.preventDefault(); this.setSpeed(this.speed === 0 ? this.prevSpeed || 1 : (this.prevSpeed = this.speed, 0)); }
        else if (k === '1' || k === '2' || k === '3') this.setSpeed(+k);
        else if (k === 'r') this.rotate();
        else if (k === 'q') this.view.rotateCamera(-1);
        else if (k === 'e') this.view.rotateCamera(1);
        else if (k === 'w' || k === 'arrowup') this.view.pan(0, 60);
        else if (k === 's' || k === 'arrowdown') this.view.pan(0, -60);
        else if (k === 'a' || k === 'arrowleft') this.view.pan(60, 0);
        else if (k === 'd' || k === 'arrowright') this.view.pan(-60, 0);
        else if (k === 'z' || k === 'pageup') this.view.orbit(0, 0.12);
        else if (k === 'x' || k === 'pagedown') this.view.orbit(0, -0.12);
        else if (k === '+' || k === '=') this.view.zoomBy(1.2);
        else if (k === '-') this.view.zoomBy(1 / 1.2);
        else if (k === 'i') this.view.isoView();
        else if (k === 'o') { const on = !this.view.cam.top; this.view.setTopView(on); }
        else if (k === 'b') this.setMode(this.mode === 'build' ? 'live' : 'build');
        else if (k === 'escape') { this.closePopup(); if (this.mode === 'build') { this.cancelTool(); this.selObj = null; this.view.setSelection(null); this.renderSelbox(); } }
        else if ((k === 'delete' || k === 'backspace') && this.selObj && this.mode === 'build') this.sell(this.selObj);
      });
    }

    // ---------------- interfaz ----------------
    bindUI() {
      document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => this.setSpeed(+b.dataset.speed)));
      $('#stepBtn').addEventListener('click', (e) => {
        if (this.mode !== 'live') return;
        this.setSpeed(0);
        for (let i = 0; i < (e.shiftKey ? 10 : 1); i++) { this.sim.step(); this.progress.update(); }
        this.refresh(true);
      });
      document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => this.setMode(b.dataset.mode)));
      document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => this.setTool(b.dataset.tool)));
      $('#rotL').onclick = () => this.view.rotateCamera(-1);
      $('#rotR').onclick = () => this.view.rotateCamera(1);
      $('#zoomIn').onclick = () => this.view.zoomBy(1.2);
      $('#zoomOut').onclick = () => this.view.zoomBy(1 / 1.2);
      $('#wallsBtn').onclick = () => this.setWalls({ cut: 'up', up: 'down', down: 'cut' }[this.wallMode]);
      const tUI = () => document.body.classList.toggle('ui-hidden'); $('#uiToggle').onclick = tUI; window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'h' && e.target.tagName !== 'INPUT') tUI(); });
      if (window.innerWidth < 600) $('#livePanel').classList.add('min');
      $('#isoBtn').onclick = () => this.view.isoView();
      $('#topBtn').onclick = () => { const on = !this.view.cam.top; this.view.setTopView(on); $('#topBtn').textContent = on ? '3D' : '⬒'; };
      $('#settingsClose').onclick = () => { $('#settings').hidden = true; };
      $('#sheetToggle').onclick = () => $('#livePanel').classList.toggle('min');
      $('#crtToggle').onchange = (e) => this.view.setCrt(e.target.checked);
      document.addEventListener('gesturestart', (e) => e.preventDefault());
      document.addEventListener('dblclick', (e) => e.preventDefault());
      $('#saveBtn').onclick = () => this.save();
      $('#loadBtn').onclick = () => this.loadSaved();
      $('#settingsBtn').onclick = () => { $('#settings').hidden = !$('#settings').hidden; };
      $('#arBtn').onclick = () => this.ar.openMenu();
      $('#arClose').onclick = () => { $('#arSheet').hidden = true; };
      $('#arExit').onclick = () => this.ar.exit();
      $('#arRotL').onclick = () => this.ar.rotate(-1);
      $('#arRotR').onclick = () => this.ar.rotate(1);
      $('#arBig').onclick = () => this.ar.scale(1.2);
      $('#arSmall').onclick = () => this.ar.scale(1 / 1.2);
      $('#arPlace').onclick = () => this.ar.replace();
      $('#questBtn').onclick = () => { $('#quests').hidden = !$('#quests').hidden; this.renderQuests(); };
      $('#questClose').onclick = () => { $('#quests').hidden = true; };
      $('#logToggle').onclick = () => { const c = $('#logPanel').classList.toggle('collapsed'); $('#logToggle').textContent = c ? '▾' : '▴'; };
      document.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { this.view.setQuality(b.dataset.q); document.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('active', x === b)); }));
      document.querySelector('[data-q="mix"]').classList.add('active');
      $('#debugToggle').onchange = (e) => { $('#debug').hidden = !e.target.checked; };
      const ar = () => this.view.setAr({ x: +$('#arX').value, z: +$('#arZ').value, rot: (+$('#arRot').value * Math.PI) / 180, scale: +$('#arScale').value });
      ['#arX', '#arZ', '#arRot', '#arScale'].forEach((s) => $(s).addEventListener('input', ar));
      $('#arReset').onclick = () => { $('#arX').value = 0; $('#arZ').value = 0; $('#arRot').value = 0; $('#arScale').value = 1; ar(); };
      const W = CB.CONFIG.autonomy;
      const bindW = (sel, key) => { $(sel).value = W[key]; $(sel).addEventListener('input', (e) => { W[key] = +e.target.value; }); };
      bindW('#wDist', 'distanceWeight'); bindW('#wUrg', 'urgentMult'); bindW('#wMin', 'minScore');
      $('#exportBtn').onclick = () => this.exportJSON();
      $('#importBtn').onclick = () => $('#importFile').click();
      $('#importFile').onchange = (e) => this.importJSON(e.target.files[0]);
      $('#resetBtn').onclick = () => { this.setup(CB.START.funds, CB.START.house, CB.START.sim, CB.START.progress); this.toast('Nueva partida.', 'money'); this.refresh(true); };
      document.addEventListener('pointerdown', (e) => { if (!$('#popup').hidden && !$('#popup').contains(e.target) && !$('#stage').contains(e.target)) this.closePopup(); });
    }

    renderCatalog() {
      const cats = ['Todo', ...new Set(CB.CATALOG.map((d) => d.category))];
      $('#cats').innerHTML = cats.map((c) => '<button data-cat="' + c + '" class="' + (c === this.cat ? 'on' : '') + '">' + c + '</button>').join('');
      $('#cats').querySelectorAll('button').forEach((b) => (b.onclick = () => { this.cat = b.dataset.cat; this.renderCatalog(); }));
      const items = CB.CATALOG.filter((d) => this.cat === 'Todo' || d.category === this.cat);
      $('#catalog').innerHTML = items.map((d) =>
        '<div class="item" data-id="' + d.id + '" title="' + esc(d.name + ' · ' + d.size.join('×') + ' celdas · ' + d.actions.map((a) => CB.ACTIONS[a].label).join(', ')) + '">' +
        (this.thumbs[d.id] ? '<img alt="" src="' + this.thumbs[d.id] + '">' : '<div style="font-size:40px;height:72px">' + d.icon + '</div>') +
        '<div class="nm">' + esc(d.name) + '</div><div class="pr">' + CB.fmtMoney(d.cost) + '</div></div>').join('');
      $('#catalog').querySelectorAll('.item').forEach((el) => {
        const d = CB.CATALOG_BY_ID[el.dataset.id], locked = (d.level || 1) > this.progress.level();
        if (locked) { el.classList.add('locked'); el.querySelector('.pr').textContent = '🔒 NV ' + d.level; }
        el.onclick = () => (locked ? this.toast(d.name + ' se desbloquea en el nivel ' + d.level + '.', 'fail') : this.startPlacing(el.dataset.id));
      });
    }

    renderSelbox() {
      const box = $('#selbox');
      const hint = '<div id="selHint" class="hint" style="width:100%;margin:0"></div>';
      if (this.placing) {
        const d = CB.CATALOG_BY_ID[this.placing.defId];
        box.innerHTML = '<span>' + d.icon + ' <b>' + esc(d.name) + '</b> · ' + CB.fmtMoney(d.cost) + ' · ' + d.size.join('×') + ' · ' + (d.layer === 'floor' ? 'decorativo (se puede superponer)' : 'ocupa espacio') + '<br><small>Interacciones: ' + d.actions.map((a) => CB.ACTIONS[a].icon + ' ' + CB.ACTIONS[a].label).join(', ') + '</small></span>' +
          '<span class="acts"><button class="gloss lime" data-a="confirm">✓ Colocar</button><button class="gloss chrome" data-a="rot">↻ Girar</button><button class="gloss pink" data-a="cancel">✕</button></span>' + hint;
      } else if (this.moving) {
        const o = this.house.obj(this.moving.id);
        box.innerHTML = '<span>Moviendo <b>' + esc(this.house.def(o).name) + '</b></span><span class="acts"><button class="gloss lime" data-a="confirm">✓ Soltar</button><button class="gloss chrome" data-a="rot">↻ Girar</button><button class="gloss pink" data-a="cancel">✕</button></span>' + hint;
      } else if (this.pendingRoom) {
        const r = this.pendingRoom;
        box.innerHTML = '<span>Nueva habitación <b>' + r.w + '×' + r.d + '</b> en (' + r.x + ',' + r.z + ') · ' + CB.fmtMoney(this.house.roomCost(r.w, r.d)) + '<br><small>Las paredes se generan solas; las compartidas no se duplican. Añade una puerta para poder entrar.</small></span>' +
          '<span class="acts"><button class="gloss lime" data-a="roomOk">✔ Confirmar</button><button class="gloss pink" data-a="cancel">✕ Cancelar</button></span>';
      } else if (this.selObj && this.house.obj(this.selObj)) {
        const o = this.house.obj(this.selObj), d = this.house.def(o);
        const users = this.sim.usersOf(o.id).map((id) => this.sim.char(id).name);
        box.innerHTML = '<span>' + d.icon + ' <b>' + esc(d.name) + '</b> · celda ' + o.x + ',' + o.z + ' · giro ' + o.rot * 90 + '°' + (users.length ? ' · en uso por ' + users.join(', ') : '') +
          '<br><small>Interacciones: ' + d.actions.map((a) => CB.ACTIONS[a].icon + ' ' + CB.ACTIONS[a].label).join(', ') + '</small></span>' +
          '<span class="acts"><button class="gloss chrome" data-a="move">✥ Mover</button><button class="gloss chrome" data-a="rot">↻ Girar</button>' +
          '<button class="gloss lime" data-a="sell">Vender +' + CB.fmtMoney(this.house.sellValue(o.id)) + '</button>' +
          '<button class="gloss pink" data-a="del">' + (this.confirmDelete === o.id ? '¿Seguro? Sin reembolso' : '🗑 Eliminar') + '</button></span>';
      } else if (this.selRoom && this.house.room(this.selRoom)) {
        const r = this.house.room(this.selRoom);
        const side = (s, lbl) => '<button class="gloss chrome" data-a="rs" data-s="' + s + '" data-d="1">' + lbl + '+</button><button class="gloss chrome" data-a="rs" data-s="' + s + '" data-d="-1">' + lbl + '−</button>';
        box.innerHTML = '<span>⬛ <b>' + esc(r.name) + '</b> · ' + r.w + '×' + r.d + ' · suelo ' + CB.FLOOR_LABELS[r.floor] + ' · pared ' + CB.WALL_LABELS[r.wall] + '</span>' +
          '<span class="acts"><button class="gloss violet" data-a="floor">Suelo</button><button class="gloss violet" data-a="wall">Pared</button>' + side('n', 'N') + side('s', 'S') + side('w', 'O') + side('e', 'E') +
          '<button class="gloss pink" data-a="delRoom">' + (this.confirmDelete === r.id ? '¿Seguro? Vende sus objetos' : '🗑 Borrar') + '</button></span>';
      } else {
        if (this.tool === 'lot') {
          const H = this.house, max = CB.CONFIG.lotMax;
          box.innerHTML = '<span>📐 <b>Lote ' + H.W + ' × ' + H.D + ' m</b> (' + H.W * H.D + ' m²) · máximo ' + max.w + ' × ' + max.d + '<br><small>Se amplía hacia el este y el sur; lo construido no se mueve.</small></span>' +
            '<span class="acts"><button class="gloss lime" data-a="lotW"' + (H.W + 4 > max.w ? ' disabled' : '') + '>+4 m ancho · ' + CB.fmtMoney(H.lotExpandCost(4, 0)) + '</button>' +
            '<button class="gloss lime" data-a="lotD"' + (H.D + 4 > max.d ? ' disabled' : '') + '>+4 m fondo · ' + CB.fmtMoney(H.lotExpandCost(0, 4)) + '</button></span>';
          box.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => this.selAction(b.dataset.a, b.dataset)));
          return;
        }
        const tips = { select: 'Toca un objeto o una habitación para editarlos. Arrastra para mover la cámara; pellizca para el zoom.', room: 'Arrastra sobre la cuadrícula para dibujar una habitación.', door: 'Toca junto a una pared: verde = válido. Toca otra vez o ✓ para colocar o quitar.', window: 'Toca junto a una pared: verde = válido. Toca otra vez o ✓ para colocar o quitar.' };
        box.innerHTML = '<span>' + (tips[this.tool] || 'Elige un objeto del catálogo.') + '</span>' + ((this.tool === 'door' || this.tool === 'window') ? '<span class="acts"><button class="gloss lime" data-a="confirm">✓ Aplicar</button></span>' : '') + hint;
      }
      box.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => this.selAction(b.dataset.a, b.dataset)));
    }

    selAction(a, ds) {
      const H = this.house;
      if (a === 'lotW' || a === 'lotD') {
        const r = this.house.expandLot(a === 'lotW' ? 4 : 0, a === 'lotD' ? 4 : 0);
        if (r.ok) this.toast('Lote ampliado a ' + r.w + ' × ' + r.d + ' m (−' + CB.fmtMoney(r.cost) + ')', 'money'); else this.toast(r.reason, 'fail');
        this.renderSelbox();
        return;
      }
      if (a === 'confirm') { if (this.hover) this.clickBuild(this.hover); else this.toast('Toca primero el lugar en la casa.', 'fail'); }
      else if (a === 'rot') this.rotate();
      else if (a === 'cancel') { this.cancelTool(); this.view.clearPreview(); this.renderSelbox(); }
      else if (a === 'move') this.startMoving(this.selObj);
      else if (a === 'sell') this.sell(this.selObj);
      else if (a === 'del') {
        if (this.confirmDelete !== this.selObj) { this.confirmDelete = this.selObj; this.renderSelbox(); return; }
        const r = H.remove(this.selObj, false);
        this.toast(r.def.name + ' eliminado (sin reembolso).', 'money');
        this.selObj = null; this.confirmDelete = null; this.view.setSelection(null); this.renderSelbox();
      } else if (a === 'roomOk') {
        const r = this.pendingRoom;
        const res = H.createRoom(r.x, r.z, r.w, r.d);
        if (res.ok) { this.progress.onBuild('room'); this.toast(res.room.name + ' creada (−' + CB.fmtMoney(res.cost) + '). Recuerda poner una puerta.', 'money'); this.selRoom = res.room.id; this.view.setRoomSelection(res.room.id); }
        else this.toast(res.reason, 'fail');
        this.pendingRoom = null; this.view.clearPreview(); this.renderSelbox();
      } else if (a === 'floor' || a === 'wall') { H.setRoomStyle(this.selRoom, a); this.view._wm = {}; this.renderSelbox(); }
      else if (a === 'rs') {
        const r = H.resizeRoom(this.selRoom, ds.s, +ds.d);
        if (!r.ok) this.toast(r.reason, 'fail');
        else this.toast((r.cost >= 0 ? '−' : '+') + CB.fmtMoney(Math.abs(r.cost)), 'money');
        this.view.setRoomSelection(this.selRoom); this.renderSelbox();
      } else if (a === 'delRoom') {
        if (this.confirmDelete !== this.selRoom) { this.confirmDelete = this.selRoom; this.renderSelbox(); return; }
        const r = H.deleteRoom(this.selRoom);
        if (r.ok) this.toast('Habitación borrada (+' + CB.fmtMoney(r.refund) + ').', 'money'); else this.toast(r.reason, 'fail');
        this.selRoom = null; this.confirmDelete = null; this.view.setRoomSelection(null); this.renderSelbox();
      }
    }

    sell(id) {
      const r = this.house.remove(id, true);
      if (r.ok) this.toast('Vendido: ' + r.def.name + ' (+' + CB.fmtMoney(r.refund) + ')', 'money');
      this.selObj = null; this.view.setSelection(null); this.renderSelbox();
    }

    // ---------- menú de interacciones (modo vivir) ----------
    openPopup(objId, sx, sy) {
      const o = this.house.obj(objId), d = this.house.def(o);
      const c = this.sim.char(this.selChar);
      const list = this.sim.interactionsFor(objId, this.selChar);
      const pop = $('#popup');
      pop.innerHTML = '<h5>' + d.icon + ' ' + esc(d.name) + '</h5>' +
        list.map((it) => '<button class="gloss ' + (it.ok ? '' : 'chrome') + ' opt" data-act="' + it.actionId + '" ' + (it.ok ? '' : 'disabled') + '>' + it.icon + ' ' + esc(it.label) +
          '<small>' + (it.ok ? esc((it.expected || 'Sin efecto en necesidades') + ' · ~' + fmtMin(it.minutes)) : '✘ ' + esc(it.reason)) + '</small></button>').join('') +
        '<div class="note">Orden para <b>' + esc(c.name) + '</b>. ' + esc(list[0] ? CB.ACTIONS[list[0].actionId].desc : '') + '</div>';
      pop.hidden = false;
      const r = pop.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, sx + 12)) + 'px';
      pop.style.top = Math.max(70, Math.min(window.innerHeight - r.height - 8, sy - 20)) + 'px';
      pop.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
        const res = this.sim.order(this.selChar, { actionId: b.dataset.act, objId }, { queue: true });
        if (res.ok) this.toast(c.name + (res.queued ? ' (en cola): ' : ': ') + res.label.toLowerCase() + ' → ' + d.name);
        else if (res.reason) this.toast(res.reason, 'fail');
        this.closePopup();
        this.refresh(true);
      }));
    }
    closePopup() { $('#popup').hidden = true; }

    // ---------- refresco periódico ----------
    refresh(force) {
      const clock = CB.fmtClock(this.sim.minute);
      $('#day').textContent = 'DÍA ' + clock.day;
      $('#time').textContent = clock.text;
      const f = this.house.funds;
      if (f !== this.lastFunds) {
        const el = $('#funds');
        el.classList.remove('flash-up', 'flash-down'); void el.offsetWidth;
        el.classList.add(f > this.lastFunds ? 'flash-up' : 'flash-down');
        this.lastFunds = f;
      }
      const lp = this.progress.levelProgress();
      $('#funds').innerHTML = CB.fmtMoney(f) + '<small class="lvl">NV ' + lp.level + ' <i><b style="width:' + (lp.frac * 100).toFixed(0) + '%"></b></i></small>';
      if (lp.level !== this.shownLevel) { this.shownLevel = lp.level; this.renderCatalog(); }
      if (!$('#quests').hidden) this.renderQuests();
      if (this.logDirty) { this.logDirty = false; this.renderLog(); }
      if (this.mode === 'live') this.renderLive();
      else if (this.selObj && force) this.renderSelbox();
      if (!$('#debug').hidden) this.renderDebug();
    }

    renderLive() {
      const S = this.sim;
      $('#charTabs').innerHTML = S.chars.map((c) => {
        const d = S.describe(c);
        return '<div class="char-tab ' + (c.id === this.selChar ? 'sel' : '') + '" data-c="' + c.id + '"><span class="avatar" style="background:linear-gradient(180deg,' + c.look.hair + ',' + c.look.top + ')">' + c.name[0] + '</span><span>' + esc(c.name) + ' ' + S.mood(c).emoji + '<small>' + esc(d.icon + ' ' + d.text) + '</small></span></div>';
      }).join('');
      $('#charTabs').querySelectorAll('[data-c]').forEach((el) => (el.onclick = () => this.selectChar(el.dataset.c)));
      const c = S.char(this.selChar);
      if (!c) return;
      $('#needs').innerHTML = CB.NEED_KEYS.map((n) => {
        const N = CB.NEEDS[n], v = c.needs[n];
        const col = v < 25 ? '#ff4f7a' : v < 50 ? '#ffb13d' : N.color;
        return '<div class="need ' + (v < N.threshold ? 'low' : '') + '" title="' + esc(N.label + ': baja ' + (N.decay * 60).toFixed(1) + '/h. Umbral autónomo ' + N.threshold + '. ' + N.low) + '"><span>' + N.icon + '</span><span>' + N.label + '</span><div class="bar"><div class="fill" style="width:' + v.toFixed(1) + '%;--c:' + col + '"></div></div><span class="num">' + Math.round(v) + '</span></div>';
      }).join('');
      const m = S.mood(c);
      $('#mood').innerHTML = 'Ánimo: <b>' + m.emoji + ' ' + m.label + '</b> (' + (m.value > 0 ? '+' : '') + m.value + ')<div class="chips">' +
        m.parts.map((p) => '<span class="chip ' + (p.value >= 0 ? 'pos' : 'neg') + '">' + esc(p.label) + ' ' + (p.value > 0 ? '+' : '') + p.value + '</span>').join('') + '</div>';
      const d = S.describe(c);
      const rel = Object.entries(c.relationships).map(([id, v]) => '❤ ' + S.char(id).name + ' ' + Math.round(v) + ' · ' + this.progress.relTier(v)).join(' · ');
      const ev = this.progress.eventState(c.id);
      const queue = c.queue.length ? '<div class="queue">EN COLA: ' + c.queue.map((q) => q.actionId ? CB.ACTIONS[q.actionId].icon : CB.ORDER_CATEGORIES[q.category].icon).join(' ') + '</div>' : '';
      if (ev) {
        $('#status').innerHTML = '<div class="doing">' + CB.ACTIONS[c.action.id].icon + ' ' + esc(ev.event.name) + '<span class="src order">EVENTO</span></div>' +
          '<div>⏱ ' + ev.left + ' min · ' + ev.points + '/' + ev.event.goal + ' pts · ⚡ ' + Math.round(c.needs.energy) + '</div>' +
          '<div class="progress ev"><div style="width:' + Math.min(100, (ev.points / ev.event.goal) * 100).toFixed(0) + '%"></div></div>' +
          '<div class="evacts">' + ev.event.actions.map((a) => { const cd = (ev.cd[a.id] || 0) - S.minute; return '<button class="gloss ' + (a.energy < 0 ? 'lime' : 'pink') + '" data-ev="' + a.id + '"' + (cd > 0 ? ' disabled' : '') + '>' + a.icon + ' ' + esc(a.label) + '<small>' + (a.points ? '+' + a.points + ' pts · ' : '') + (a.energy > 0 ? '−' + a.energy : '+' + -a.energy) + ' ⚡' + (cd > 0 ? ' · ' + cd + ' min' : '') + '</small></button>'; }).join('') + '</div>' + queue;
        $('#status').querySelectorAll('[data-ev]').forEach((b) => (b.onclick = () => { const r = this.progress.eventAction(c.id, b.dataset.ev); if (!r.ok) this.toast(r.reason, 'fail'); else this.view.burst(c.id, 0xff4fa8); this.refresh(); }));
        $('#traits').innerHTML = '';
        if (!this.ordersBuilt || this.ordersFor !== c.id) this.ordersBuilt = false;
        return;
      }
      $('#status').innerHTML = '<div class="doing">' + d.icon + ' ' + esc(d.text) + (d.src ? '<span class="src ' + (d.src === 'Orden' ? 'order' : '') + '">' + d.src + '</span>' : '') + '</div><div>' + esc(d.detail) + '</div>' +
        (d.progress != null ? '<div class="progress"><div style="width:' + (d.progress * 100).toFixed(0) + '%"></div></div>' : '') +
        queue + '<div style="margin-top:5px;color:var(--dim)">' + esc(rel) + ' · celda ' + c.cell.x + ',' + c.cell.z + '</div><div style="color:var(--dim)">🎒 ' + esc(c.inventory.join(', ')) + '</div>';
      $('#traits').innerHTML = c.traits.map((t) => '<span class="chip" title="' + esc(CB.TRAITS[t].desc) + '">' + CB.TRAITS[t].icon + ' ' + CB.TRAITS[t].label + '</span>').join('');
      if (!this.ordersBuilt || this.ordersFor !== c.id) {
        this.ordersBuilt = true; this.ordersFor = c.id;
        $('#orders').innerHTML = Object.entries(CB.ORDER_CATEGORIES).map(([k, v], i) => '<button class="gloss ' + ['violet', 'pink', '', 'lime', 'violet'][i] + '" data-o="' + k + '">' + v.icon + ' ' + v.label + '</button>').join('') + '<button class="gloss chrome" data-o="cancel">✕ Cancelar acción</button>';
        $('#orders').querySelectorAll('[data-o]').forEach((b) => {
          b.onclick = () => this.orderCategory(b.dataset.o);
          b.onpointerenter = () => this.explainOrder(b.dataset.o);
        });
      }
    }

    explainOrder(cat) {
      const c = this.sim.char(this.selChar);
      if (cat === 'cancel') { $('#orderHint').textContent = 'Detiene la acción actual; ' + c.name + ' volverá a decidir por su cuenta en unos minutos.'; return; }
      const ev = this.sim.evaluate(c, CB.ORDER_CATEGORIES[cat].actions, true);
      const best = ev.opts[0];
      if (!best) { $('#orderHint').textContent = '✘ ' + (ev.fails[0] || 'No hay nada en casa para eso.'); return; }
      const exp = this.sim.expected(c, best.actionId);
      $('#orderHint').textContent = '→ ' + best.label + ': ' + (exp.text || 'sin efecto') + ' · ~' + fmtMin(exp.minutes) + ' · a ' + best.dist + ' pasos.';
    }

    orderCategory(cat) {
      const c = this.sim.char(this.selChar);
      if (cat === 'cancel') {
        const r = this.sim.cancelOrder(this.selChar);
        if (!r.ok) this.toast(r.reason, 'fail');
      } else {
        const r = this.sim.order(this.selChar, { category: cat }, { queue: true });
        if (r.ok) this.toast(c.name + (r.queued ? ' (en cola): ' : ': ') + r.label.toLowerCase() + '.');
      }
      this.explainOrder(cat);
      this.refresh();
    }

    renderQuests() {
      if (!$('#questList')) return;
      $('#questList').innerHTML = this.progress.activeQuests().map((q) => {
        const n = Math.min(q.count, this.progress.quests[q.id] || 0);
        return '<li><b>' + esc(q.text) + '</b><span>' + n + '/' + q.count + '</span><small>+' + CB.fmtMoney(q.reward.money) + ' · +' + q.reward.xp + ' XP</small></li>';
      }).join('') || '<li>¡Todas las misiones completadas!</li>';
      $('#questDone').textContent = this.progress.done.length + ' / ' + CB.QUESTS.length + ' completadas';
    }

    renderLog() {
      $('#log').innerHTML = this.sim.log.slice(-40).reverse().map((e) => '<li class="' + e.kind + '"><time>' + CB.fmtClock(e.t).text + '</time>' + esc(e.text) + '</li>').join('');
    }

    renderDebug() {
      const S = this.sim, W = CB.CONFIG.autonomy;
      let h = '<b>Reloj</b> min ' + S.minute + ' · pasos ' + S.steps + ' · velocidad ' + CB.CONFIG.speeds[this.speed] + ' min/s · semilla ' + S.rng.seed + '<br>';
      h += '<b>Pesos</b> dist ' + W.distanceWeight + ' · urg ×' + W.urgentMult + ' · calma ×' + W.calmMult + ' · mín ' + W.minScore + ' · compromiso ' + W.commitMinutes + ' min<br>';
      for (const c of S.chars) {
        const a = c.action;
        h += '<br><b>' + c.name + '</b> celda ' + c.cell.x + ',' + c.cell.z + ' · postura ' + c.posture + ' · próxima evaluación ' + c.nextEval + '<br>';
        h += CB.NEED_KEYS.map((n) => n + ' ' + c.needs[n].toFixed(2) + ' (u ' + S.urgency(c, n).toFixed(3) + ')').join('<br>') + '<br>';
        h += 'acción: ' + (a ? esc(JSON.stringify({ id: a.id, fase: a.phase, t: a.elapsed, origen: a.source, obj: a.objId, punto: a.spotIndex, ruta: a.path ? a.path.length : 0 })) : '—') + '<br>';
        h += 'última evaluación:<br>' + (c.lastEval.length ? c.lastEval.map((o) => '&nbsp; ' + o.score.toFixed(3) + ' ' + esc(o.label)).join('<br>') : '&nbsp; —') + '<br>';
      }
      h += '<br><b>Reservas</b> ' + esc(JSON.stringify(S.reservations));
      $('#debug').innerHTML = h;
    }

    // ---------------- guardado ----------------
    snapshot() {
      return { version: CB.SAVE_VERSION, savedAt: new Date().toISOString(), funds: this.house.funds, house: this.house.toData(), sim: this.sim.toData(), progress: this.progress.toData() };
    }
    save(silent) {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.snapshot()));
        if (!silent) this.toast('Partida guardada en este navegador.', 'done');
      } catch (e) { this.toast('No se pudo guardar: ' + e.message, 'fail'); }
    }
    applySave(s) {
      s = CB.migrateSave(s);
      if (this.mode === 'build') this.setMode('live');
      this.closePopup();
      this.setup(s.funds, s.house, s.sim, s.progress);
      this.lastFunds = this.house.funds;
      this.refresh(true);
    }
    loadSaved() {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) { this.toast('Aún no hay partida guardada.', 'fail'); return; }
      try { this.applySave(JSON.parse(raw)); this.toast('Partida cargada: el hogar se reconstruyó desde los datos.', 'done'); }
      catch (e) { this.toast('No se pudo cargar: ' + e.message, 'fail'); }
    }
    exportJSON() {
      const blob = new Blob([JSON.stringify(this.snapshot(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'casa-burbuja-partida.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    importJSON(file) {
      if (!file) return;
      file.text().then((t) => { this.applySave(JSON.parse(t)); this.toast('Partida importada.', 'done'); }).catch((e) => this.toast('No se pudo importar: ' + e.message, 'fail'));
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    if (!window.THREE) { document.body.innerHTML = '<p style="padding:20px">No se encontró vendor/three.min.js.</p>'; return; }
    window.game = new Game();
  });
})();
