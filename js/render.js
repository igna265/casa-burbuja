/* Capa visual: representa el hogar y los personajes a partir de los datos. No decide reglas.
   Jerarquía: scene → houseRoot (transformación "AR": mover/girar/escalar) → todo lo demás en coordenadas locales.
   Conversión cuadrícula → local: lx = gx − W/2, lz = gz − D/2 (1 celda = 1 unidad). */
(function (G) {
  const CB = (G.CB = G.CB || {});
  const T = G.THREE;
  const M = CB.Models;
  const LOW_H = 0.32, THICK = 0.12;

  class View {
    constructor(container, house, sim) {
      this.container = container;
      this.house = house;
      this.sim = sim;
      this.W = house.W; this.D = house.D;
      this.renderer = new T.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(1);
      this.renderer.domElement.style.imageRendering = 'pixelated';
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      container.appendChild(this.renderer.domElement);
      this.scene = new T.Scene();
      this.scene.fog = new T.Fog(0x241a3a, 110, 260);
      this.scene.background = new T.Color(0x241a3a);
      this.camera = new T.PerspectiveCamera(32, 1, 0.1, 600);
      this.cam = new CB.OrbitCam(this.camera);
      this.wallMode = 'cut';
      this.ar = { x: 0, z: 0, rot: 0, scale: 1 };
      this.root = new T.Group();
      this.scene.add(this.root);
      this.groups = {};
      for (const k of ['lot', 'floors', 'walls', 'objects', 'chars', 'overlay', 'fx']) { this.groups[k] = new T.Group(); this.root.add(this.groups[k]); }
      this.objMeshes = new Map();
      this.charViews = new Map();
      this.doors = [];
      this.fx = [];
      this.time = 0;
      this.selectedObj = null; this.selectedChar = null; this.selectedRoom = null;
      this.buildMode = false;
      this.setupLights();
      this.env = new CB.Environment(this);
      this.styleMix = true;
      this.setQuality('mix');
      this.raycaster = new T.Raycaster();
      this.onResize();
      new ResizeObserver(() => this.onResize()).observe(container);
      this.buildLot();
      this.syncHouse(true);
      this.syncChars();
    }

    setupLights() {
      const hemi = (this.hemi = new T.HemisphereLight(0xfff4e0, 0x6f8f5a, 0.62));
      this.scene.add(hemi);
      const sun = (this.sun = new T.DirectionalLight(0xfff0d8, 0.78));
      sun.position.set(-9, 16, 7);
      sun.castShadow = true;
      const s = sun.shadow.camera; s.left = -24; s.right = 24; s.top = 24; s.bottom = -24; s.near = 1; s.far = 120;
      sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
      this.scene.add(sun); this.scene.add(sun.target);
      this.ambient = new T.AmbientLight(0xffe8ff, 0.18); this.scene.add(this.ambient);
      this.setupPost();
    }

    /** Post-proceso lo-fi: la escena se dibuja a baja resolución y se reescala con píxel nítido.
        Añade aberración cromática en los bordes, tramado ordenado 4×4, cuantización de color, líneas de barrido y viñeta. */
    setupPost() {
      this.rt = new T.WebGLRenderTarget(64, 64, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, samples: 4 });
      this.postScene = new T.Scene();
      this.postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const mat = new T.ShaderMaterial({
        uniforms: { tDiffuse: { value: this.rt.texture }, res: { value: new T.Vector2(64, 64) }, time: { value: 0 }, strength: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
          'uniform sampler2D tDiffuse; uniform vec2 res; uniform float time; uniform float strength; varying vec2 vUv;',
          'float b2(vec2 a){ a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }',
          'float b4(vec2 a){ return b2(0.5 * a) * 0.25 + b2(a); }',
          'void main(){',
          '  vec2 c = vUv - 0.5; float d = dot(c, c);',
          '  vec2 off = c * d * 0.035 * strength;',
          '  vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);',
          '  col = mix(col * vec3(1.03, 1.0, 0.97), col * vec3(1.05, 1.0, 0.93) + vec3(0.015, 0.0, 0.03), strength);',
          '  vec2 px = floor(vUv * res);',
          '  float levels = mix(256.0, 28.0, strength);',
          '  col = floor(col * levels + (b4(px) - 0.5) * strength + 0.5) / levels;',
          '  col *= 1.0 - strength * (0.05 - 0.05 * step(0.5, fract(px.y * 0.5)));',
          '  col *= 1.0 - smoothstep(0.25, 0.7, d) * 0.18;',
          '  col *= 1.0 - smoothstep(0.12, 0.55, d) * 0.55 * strength;',
          '  gl_FragColor = vec4(col, 1.0);',
          '}',
        ].join('\n'),
        depthTest: false, depthWrite: false,
      });
      this.post = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
      this.postScene.add(this.post);
    }

    /** Luz según la hora del reloj de juego: día cálido, atardecer naranja, noche violeta con lámparas encendidas. */
    updateDaylight() {
      const hour = (this.sim.minute % 1440) / 60;
      const a = ((hour - 6) / 12) * Math.PI;
      const day = CB.clamp(Math.sin(a), 0, 1);
      const low = 1 - day;
      const lerp = (c1, c2, t) => new T.Color(c1).lerp(new T.Color(c2), t);
      if (day > 0.001) {
        this.sun.color.copy(lerp(0xff8a4a, 0xfff0d8, Math.min(1, day * 1.8)));
        this.sun.intensity = 0.28 + 0.55 * day;
        this.sun.position.set(-Math.cos(a) * 40, 8 + Math.sin(a) * 38, 18);
      } else {
        this.sun.color.setHex(0x7d7fff); this.sun.intensity = 0.16; this.sun.position.set(18, 36, -18);
      }
      this.hemi.intensity = 0.26 + 0.36 * day;
      this.hemi.color.copy(lerp(0x6a55a8, 0xfff4e0, day));
      this.ambient.intensity = 0.12 + 0.08 * day;
      const bg = day > 0.001 ? lerp(0xff9a6a, 0x9cc9f0, Math.min(1, day * 1.6)) : lerp(0x1a1230, 0x241a3a, 0.5);
      if (!this.arMode) {
        this.scene.background.copy(bg); this.scene.fog.color.copy(bg);
        const top = day > 0.001 ? lerp(0x3d6fc4, 0x5a93dd, Math.min(1, day * 1.4)) : new T.Color(0x0d0a22);
        this.env.setSky(top, bg);
      }
      this.env.update(low);
      const lampI = 0.08 + 1.0 * low;
      for (const l of this.lamps || []) l.intensity = lampI;
      if (this.bulbMat) this.bulbMat.color.copy(lerp(0x8a6a40, 0xffc070, 0.4 + 0.6 * low));
      // Estilo mezcla: de día isométrico limpio de los 90; de noche entra el filtro lo-fi
      if (this.styleMix && !this.arMode) this.post.material.uniforms.strength.value = CB.clamp(0.08 + 0.92 * Math.pow(low, 1.5), 0, 1);
    }

    setQuality(q) {
      this.quality = q;
      if (this.post) { this.styleMix = q === 'mix'; if (!this.styleMix) this.post.material.uniforms.strength.value = q === 'high' ? 0 : 1; }
      const dpr = window.devicePixelRatio || 1;
      this.pixelScale = q === 'low' ? 2.8 : q === 'med' ? 2 : 1 / Math.min(dpr, 2);
      if (q === 'mix') this.pixelScale = 1.5;
      const f = q === 'high' ? T.LinearFilter : T.NearestFilter;
      if (this.rt) { this.rt.texture.minFilter = this.rt.texture.magFilter = f; this.rt.texture.needsUpdate = true; }
      this.renderer.domElement.style.imageRendering = q === 'high' ? 'auto' : 'pixelated';
      this.renderer.shadowMap.type = q === 'high' ? T.PCFSoftShadowMap : T.PCFShadowMap;
      this.renderer.shadowMap.enabled = q !== 'low';
      const size = q === 'high' ? 2048 : 1024;
      if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
      this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      this.onResize();
    }

    onResize() {
      const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
      const pw = Math.max(64, Math.round(w / (this.pixelScale || 2))), ph = Math.max(64, Math.round(h / (this.pixelScale || 2)));
      this.renderer.setSize(pw, ph, false);
      if (this.rt) { this.rt.setSize(pw, ph); this.post.material.uniforms.res.value.set(pw, ph); }
      this.aspect = w / h;
      this.updateCamera(true);
    }

    // ---------- coordenadas ----------
    g2l(gx, gz, y) { return new T.Vector3(gx - this.W / 2, y || 0, gz - this.D / 2); }

    // ---------- cámara ----------
    rotateCamera(dir) { this.cam.rotate(dir * (Math.PI / 4)); }
    orbit(dAz, dEl) { this.cam.rotate(dAz, dEl); }
    zoomBy(f, clientX, clientY) {
      let focus = null;
      if (clientX != null) { const p = this.pick(clientX, clientY); if (p.gx != null) focus = this.g2l(p.gx, p.gz); }
      this.cam.zoomBy(f, focus);
    }
    setTopView(on) { this.cam.setTop(on); }
    isoView() { this.cam.iso(); }
    pan(dxPx, dyPx) { this.cam.pan(dxPx, dyPx, this.container.clientHeight || 1); }
    updateCamera(force, dt) {
      this.cam.update(dt, this.aspect || 1, force);
      // en vertical, sube la casa por encima de la hoja inferior
      const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
      if (this.aspect < 0.8) this.camera.setViewOffset(w, h, 0, h * 0.14, w, h); else this.camera.clearViewOffset();
      // dirección horizontal de la cámara en coordenadas locales del hogar (para recortar paredes)
      const local = this.cam.viewDir().applyAxisAngle(new T.Vector3(0, 1, 0), -this.ar.rot);
      const sig = (local.x > 0 ? 'E' : 'W') + (local.z > 0 ? 'S' : 'N') + (this.cam.el > 1.2 ? 'T' : '');
      this.camLocal = local;
      if (sig !== this.camSig) { this.camSig = sig; if (!force) this.buildWalls(); }
    }

    setCrt(on) { this.styleMix = false; this.post.material.uniforms.strength.value = on ? 1 : 0; }
    setWallMode(m) { this.wallMode = m; this.buildWalls(); }

    /** Modo recortado: baja los tramos de pared que quedan entre la cámara y un personaje. */
    updateOccluders() {
      if (this.wallMode !== 'cut' || !this.camLocal) { if (this.occluders && this.occluders.size) { this.occluders = new Set(); this.buildWalls(); } return; }
      const l = this.camLocal, len = Math.hypot(l.x, l.z) || 1, dx = l.x / len, dz = l.z / len;
      const set = new Set();
      for (const c of this.sim.chars) {
        const px = c.cell.x + 0.5, pz = c.cell.z + 0.5;
        for (const w of this.house.walls.values()) {
          const cx = w.type === 'h' ? w.x + 0.5 : w.x, cz = w.type === 'h' ? w.z : w.z + 0.5;
          const ox = cx - px, oz = cz - pz;
          const along = ox * dx + oz * dz; // delante del personaje, hacia la cámara
          const side = Math.abs(ox * dz - oz * dx);
          if (along > 0 && along < 2.6 && side < 1.3) set.add(w.key);
        }
      }
      const sig = [...set].sort().join('|');
      if (sig !== this.occSig) { this.occSig = sig; this.occluders = set; this.buildWalls(); }
    }
    setAr(ar) {
      Object.assign(this.ar, ar);
      this.root.position.set(this.ar.x, 0, this.ar.z);
      this.root.rotation.y = this.ar.rot;
      this.root.scale.setScalar(this.ar.scale);
      this.camSig = null;
    }

    // ---------- terreno exterior ----------
    buildLot() {
      this.lotDynamic = new T.Group(); this.groups.lot.add(this.lotDynamic);
      this.fitLot();
    }
    /** Ajusta entorno, sombras y límites de cámara al tamaño del lote. */
    fitLot() {
      this.W = this.house.W; this.D = this.house.D;
      this.env.build(this.W, this.D);
      const e = Math.max(this.W, this.D) / 2 + 6, s = this.sun.shadow.camera;
      s.left = -e; s.right = e; s.top = e; s.bottom = -e; s.updateProjectionMatrix();
      this.cam.bounds = { x: this.W / 2 + 8, z: this.D / 2 + 8 };
    }

    buildLotDynamic() {
      const g = this.lotDynamic; g.clear();
      const H = this.house;
      for (const [x, z] of H.data.blocked) { const t = M.tree3d(x * 31 + z); t.position.copy(this.g2l(x + 0.5, z + 0.5)); g.add(t); }
      const bushes = [[1, 4, 0xff5fb8], [1, 8, null], [5, 12, 0xffe96b], [9, 11, 0xff5fb8], [12, 1, null], [15, 6, 0xb6f23d], [15, 2, 0xffffff], [8, 13, 0xffe96b], [3, 13, null]];
      for (const [x, z, f] of bushes) if (!H.roomAt(x, z) && !H.isBlockedCell(x, z)) { const b = M.bush(f); b.position.copy(this.g2l(x + 0.5, z + 0.5)); g.add(b); }
      // sendero desde cada puerta exterior hasta la acera
      const pave = M.mat(0xe6dcc8);
      for (const key of Object.keys(H.data.openings)) {
        const op = H.data.openings[key], w = H.walls.get(key);
        if (op.type !== 'door' || !w || (w.a && w.b)) continue;
        if (w.type === 'h' && !w.a) for (let z = w.z - 1; z >= -1; z--) { const p = new T.Mesh(new T.PlaneGeometry(0.8, 0.8), pave); p.rotation.x = -Math.PI / 2; p.position.copy(this.g2l(w.x + 0.5, z + 0.5, 0.012)); p.receiveShadow = true; g.add(p); }
      }
      // celdas bloqueadas visibles en construcción
      this.blockedMarks = new T.Group(); this.blockedMarks.visible = this.buildMode; g.add(this.blockedMarks);
      for (const [x, z] of H.data.blocked) { const m = new T.Mesh(new T.PlaneGeometry(0.96, 0.96), new T.MeshBasicMaterial({ color: 0xff3d6e, transparent: true, opacity: 0.35, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.copy(this.g2l(x + 0.5, z + 0.5, 0.03)); this.blockedMarks.add(m); }
    }

    // ---------- hogar ----------
    syncHouse(force) {
      if (!force && this.houseVersion === this.house.version) return;
      this.houseVersion = this.house.version;
      if (this.house.W !== this.W || this.house.D !== this.D) this.fitLot();
      this.buildFloors();
      this.buildWalls();
      this.buildObjects();
      this.buildLotDynamic();
      this.buildGrid();
    }

    buildFloors() {
      const g = this.groups.floors; g.clear();
      // una lámpara cálida por habitación (sin sombras, barata en móvil)
      this.lamps = [];
      for (const r of this.house.data.rooms.slice(0, 6)) {
        const l = new T.PointLight(0xffa860, 0.8, Math.max(r.w, r.d) + 3, 1.6);
        l.position.copy(this.g2l(r.x + r.w / 2, r.z + r.d / 2, 2.1));
        g.add(l); this.lamps.push(l);
      }
      for (const r of this.house.data.rooms) {
        const t = M.tex[r.floor]().clone(); t.needsUpdate = true; t.repeat.set(r.w, r.d);
        const slab = M.box(g, r.w + 0.04, 0.12, r.d + 0.04, M.mat(0xe8d2b0), 0, 0, 0);
        slab.position.copy(this.g2l(r.x + r.w / 2, r.z + r.d / 2, -0.05));
        const f = new T.Mesh(new T.PlaneGeometry(r.w, r.d), M.mat(0xffffff, { map: t }));
        f.rotation.x = -Math.PI / 2; f.position.copy(this.g2l(r.x + r.w / 2, r.z + r.d / 2, 0.012)); f.receiveShadow = true;
        f.userData.roomId = r.id;
        g.add(f);
      }
    }

    wallMat(roomId) {
      this._wm = this._wm || {};
      const key = roomId ? this.house.room(roomId).wall : 'ext';
      if (!this._wm[key]) this._wm[key] = M.mat(0xffffff, { map: key === 'ext' ? M.tex.stone() : M.tex.wall(key) });
      return this._wm[key];
    }

    isLowered(w) {
      if (this.wallMode === 'down' || (this.cam.el > 1.2 && this.wallMode !== 'up')) return true;
      if (this.wallMode === 'up') return false;
      if (this.occluders && this.occluders.has(w.key)) return true; // tapa a un personaje
      if (w.a && w.b) return false; // interiores altas
      const l = this.camLocal || new T.Vector3(1, 1, 1);
      // dirección hacia el exterior
      const out = w.type === 'h' ? [0, w.a ? 1 : -1] : [w.a ? 1 : -1, 0];
      return out[0] * l.x + out[1] * l.z > 0;
    }

    wallPiece(w, y0, y1, from, to) {
      const H = CB.CONFIG.wallHeight, h = y1 - y0, len = to - from;
      const along = w.type === 'h';
      const geo = along ? new T.BoxGeometry(len, h, THICK) : new T.BoxGeometry(THICK, h, len);
      const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) if (Math.abs(nor.getY(i)) < 0.5) uv.setY(i, (pos.getY(i) + h / 2 + y0) / H);
      const cap = this.capMat = this.capMat || M.mat(M.PALETTE.cap);
      const ma = this.wallMat(w.a), mb = this.wallMat(w.b);
      // orden de caras: +x, -x, +y, -y, +z, -z
      const mats = along ? [cap, cap, cap, cap, mb, ma] : [mb, ma, cap, cap, cap, cap];
      const m = new T.Mesh(geo, mats);
      m.castShadow = true; m.receiveShadow = true;
      const mid = (from + to) / 2;
      if (along) m.position.copy(this.g2l(w.x + mid, w.z, y0 + h / 2)); else m.position.copy(this.g2l(w.x, w.z + mid, y0 + h / 2));
      this.groups.walls.add(m);
      return m;
    }

    buildWalls() {
      const g = this.groups.walls; g.clear();
      this.doors = [];
      const H = this.house, WH = CB.CONFIG.wallHeight;
      const frame = M.gloss(0xffffff), chrome = M.chrome();
      for (const w of H.walls.values()) {
        const low = this.isLowered(w), top = low ? LOW_H : WH;
        const prev = w.type === 'h' ? 'h,' + (w.x - 1) + ',' + w.z : 'v,' + w.x + ',' + (w.z - 1);
        const next = w.type === 'h' ? 'h,' + (w.x + 1) + ',' + w.z : 'v,' + w.x + ',' + (w.z + 1);
        const from = H.walls.has(prev) ? 0 : -THICK / 2, to = H.walls.has(next) ? 1 : 1 + THICK / 2;
        const op = H.data.openings[w.key];
        if (!op) { this.wallPiece(w, 0, top, from, to); continue; }
        const along = w.type === 'h';
        const at = (o, y, z2) => (along ? this.g2l(w.x + 0.5 + o, w.z + (z2 || 0), y) : this.g2l(w.x + (z2 || 0), w.z + 0.5 + o, y));
        const piece = (geoW, geoH, geoD, mat, o, y) => { const m = M.box(g, along ? geoW : geoD, geoH, along ? geoD : geoW, mat, 0, 0, 0); m.position.copy(at(o, y)); return m; };
        if (op.type === 'door') {
          this.wallPiece(w, 0, top, from, 0.05); this.wallPiece(w, 0, top, 0.95, to);
          if (!low) {
            this.wallPiece(w, 2.05, WH, 0.05, 0.95);
            piece(0.06, 2.08, THICK + 0.06, frame, -0.42, 1.04); piece(0.06, 2.08, THICK + 0.06, frame, 0.42, 1.04); piece(0.9, 0.06, THICK + 0.06, frame, 0, 2.06);
          }
          // hoja de puerta con bisagra
          const pivot = new T.Group(); pivot.position.copy(at(-0.39, 0)); g.add(pivot);
          if (!along) pivot.rotation.y = -Math.PI / 2;
          const leafH = low ? LOW_H - 0.04 : 2.0;
          const leaf = M.box(pivot, 0.78, leafH, 0.05, M.gloss(0xff6fbd), 0.39, leafH / 2, 0);
          if (!low) { M.cyl(pivot, 0.12, 0.12, 0.06, M.glass(0xbff6ff, 0.7), 0.39, 1.5, 0, 14).rotation.x = Math.PI / 2; M.sph(pivot, 0.04, chrome, 0.68, 1.0, 0.04, 8, 6); }
          piece(0.84, 0.02, THICK + 0.1, M.mat(0x8a5530), 0, 0.012);
          const c = along ? { x: w.x + 0.5, z: w.z } : { x: w.x, z: w.z + 0.5 };
          this.doors.push({ pivot, c, open: 0, base: pivot.rotation.y });
        } else {
          const sill = low ? top : 0.9;
          this.wallPiece(w, 0, sill, from, to);
          if (!low) {
            this.wallPiece(w, 1.95, WH, from, to);
            this.wallPiece(w, 0.9, 1.95, from, 0.1); this.wallPiece(w, 0.9, 1.95, 0.9, to);
            piece(0.84, 0.05, THICK + 0.08, frame, 0, 0.92); piece(0.84, 0.05, THICK + 0.08, frame, 0, 1.93);
            piece(0.04, 1.04, THICK + 0.06, frame, 0, 1.42); piece(0.8, 0.03, THICK + 0.04, frame, 0, 1.42);
            const gl = piece(0.8, 1.0, 0.02, M.glass(0xbff6ff, 0.32), 0, 1.42); gl.castShadow = false;
            piece(0.9, 0.04, THICK + 0.2, M.gloss(M.PALETTE.turquoise), 0, 0.88);
          } else {
            piece(0.8, 0.03, THICK + 0.06, M.glass(0x9fe9ff, 0.8), 0, top + 0.02);
          }
        }
      }
      this.decorateWalls();
    }

    /** Guirnaldas de luces y pósters en las paredes altas (solo presentación, no afecta a las reglas). */
    decorateWalls() {
      const g = this.groups.walls, H = this.house;
      this.bulbMat = this.bulbMat || new T.MeshBasicMaterial({ color: 0xffc070 });
      const bulbGeo = this._bulbGeo = this._bulbGeo || new T.SphereGeometry(0.045, 6, 4);
      const wire = this._wire = this._wire || new T.LineBasicMaterial({ color: 0x1a1414 });
      for (const r of H.data.rooms) {
        // pared norte (z = r.z) y oeste (x = r.x) de cada habitación
        const runs = [];
        let run = [];
        for (let x = r.x; x < r.x + r.w; x++) { const w = H.walls.get('h,' + x + ',' + r.z); if (w && !this.isLowered(w)) run.push(w); else if (run.length) { runs.push(run); run = []; } }
        if (run.length) runs.push(run); run = [];
        for (let z = r.z; z < r.z + r.d; z++) { const w = H.walls.get('v,' + r.x + ',' + z); if (w && !this.isLowered(w)) run.push(w); else if (run.length) { runs.push(run); run = []; } }
        if (run.length) runs.push(run);
        for (const rw of runs) {
          const h = rw[0].type === 'h';
          const a0 = h ? rw[0].x : rw[0].z, a1 = a0 + rw.length;
          const pts = [];
          for (let t = a0; t <= a1 + 0.001; t += 0.25) {
            const sag = Math.sin(((t - a0) % 1) * Math.PI) * 0.09;
            pts.push(h ? this.g2l(t, r.z + 0.08, 2.22 - sag) : this.g2l(r.x + 0.08, t, 2.22 - sag));
          }
          g.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), wire));
          pts.forEach((p, i) => { if (i % 2 === 1) { const b = new T.Mesh(bulbGeo, this.bulbMat); b.position.copy(p).y -= 0.04; g.add(b); } });
        }
      }
      // pósters: elegidos de forma determinista por segmento y lado
      const hash = (s) => { let x = 7; for (const ch of s) x = (x * 31 + ch.charCodeAt(0)) % 9973; return x; };
      for (const w of H.walls.values()) {
        if (H.data.openings[w.key] || this.isLowered(w)) continue;
        for (const side of ['a', 'b']) {
          if (!w[side]) continue;
          const hv = hash(w.key + side);
          if (hv % 5 !== 0) continue;
          const sgn = side === 'b' ? 1 : -1;
          const m = new T.Mesh(new T.PlaneGeometry(0.5, 0.66), M.mat(0xffffff, { map: M.tex.poster(hv % 4) }));
          if (w.type === 'h') { m.position.copy(this.g2l(w.x + 0.5, w.z + sgn * 0.066, 1.55)); m.rotation.y = sgn > 0 ? 0 : Math.PI; }
          else { m.position.copy(this.g2l(w.x + sgn * 0.066, w.z + 0.5, 1.55)); m.rotation.y = sgn > 0 ? Math.PI / 2 : -Math.PI / 2; }
          m.rotation.z = ((hv % 7) - 3) * 0.015;
          g.add(m);
        }
      }
    }

    buildObjects() {
      const g = this.groups.objects; g.clear();
      this.objMeshes.clear();
      for (const o of this.house.data.objects) {
        const def = this.house.def(o);
        const m = M.furniture(o.defId);
        const c = this.house.center(def, o.x, o.z, o.rot);
        m.position.copy(this.g2l(c.x, c.z));
        m.rotation.y = (o.rot * Math.PI) / 2;
        m.traverse((x) => (x.userData.objId = o.id));
        m.visible = o.id !== this.hiddenObj;
        g.add(m);
        this.objMeshes.set(o.id, m);
      }
      this.applySelection();
    }

    buildGrid() {
      if (this.grid) this.groups.overlay.remove(this.grid);
      const pts = [], W = this.W, D = this.D;
      for (let x = 0; x <= W; x++) pts.push(this.g2l(x, 0, 0.025), this.g2l(x, D, 0.025));
      for (let z = 0; z <= D; z++) pts.push(this.g2l(0, z, 0.025), this.g2l(W, z, 0.025));
      this.grid = new T.LineSegments(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
      this.grid.visible = this.buildMode;
      this.groups.overlay.add(this.grid);
    }

    setBuildMode(on) {
      this.buildMode = on;
      if (this.grid) this.grid.visible = on;
      if (this.blockedMarks) this.blockedMarks.visible = on;
      this.clearPreview();
    }

    // ---------- selección y previsualizaciones ----------
    setSelection(objId) { this.selectedObj = objId; this.applySelection(); }
    applySelection() {
      for (const [id, m] of this.objMeshes) {
        const sel = id === this.selectedObj;
        m.traverse((x) => { if (x.isMesh && x.material && x.material.emissive && !x.name) { x.userData.baseEm = x.userData.baseEm == null ? x.material.emissive.getHex() : x.userData.baseEm; x.material.emissive.setHex(sel ? 0x1f5560 : x.userData.baseEm); } });
      }
      if (this.selPlate) { this.groups.overlay.remove(this.selPlate); this.selPlate = null; }
      const o = this.selectedObj && this.house.obj(this.selectedObj);
      if (o) this.selPlate = this.cellsMesh(this.house.footprint(this.house.def(o), o.x, o.z, o.rot), 0x36e0e8, 0.45);
      if (this.selPlate) this.groups.overlay.add(this.selPlate);
    }
    setRoomSelection(roomId) {
      if (this.roomPlate) { this.groups.overlay.remove(this.roomPlate); this.roomPlate = null; }
      const r = roomId && this.house.room(roomId);
      if (!r) return;
      this.roomPlate = this.rectMesh(r.x, r.z, r.w, r.d, 0xffe96b, 0.3);
      this.groups.overlay.add(this.roomPlate);
    }

    cellsMesh(cells, color, opacity, y) {
      const g = new T.Group();
      const mat = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      for (const c of cells) { const m = new T.Mesh(new T.PlaneGeometry(0.94, 0.94), mat); m.rotation.x = -Math.PI / 2; m.position.copy(this.g2l(c.x + 0.5, c.z + 0.5, y || 0.035)); g.add(m); }
      return g;
    }
    rectMesh(x, z, w, d, color, opacity) {
      const g = new T.Group();
      const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.copy(this.g2l(x + w / 2, z + d / 2, 0.04)); g.add(m);
      const edge = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, 0.6, d)), new T.LineBasicMaterial({ color }));
      edge.position.copy(this.g2l(x + w / 2, z + d / 2, 0.3)); g.add(edge);
      return g;
    }

    clearPreview() {
      if (this.preview) { this.groups.overlay.remove(this.preview); this.preview = null; }
    }

    /** Fantasma de colocación: modelo transparente + celdas (verde/rojo) + puntos de uso. */
    showGhost(defId, x, z, rot, result) {
      this.clearPreview();
      const g = (this.preview = new T.Group());
      const def = CB.CATALOG_BY_ID[defId];
      const color = result.ok ? 0x5dffa8 : 0xff4f7a;
      const model = M.furniture(defId);
      model.traverse((m) => { if (m.isMesh) { m.material = new T.MeshLambertMaterial({ color, transparent: true, opacity: 0.55, emissive: color, emissiveIntensity: 0.25, depthWrite: false }); m.castShadow = false; } });
      const c = this.house.center(def, x, z, rot);
      model.position.copy(this.g2l(c.x, c.z, 0.02));
      model.rotation.y = (rot * Math.PI) / 2;
      g.add(model);
      g.add(this.cellsMesh(result.cells || [], color, 0.45));
      const valid = new Set((result.validSpots || []).map((s) => s.x + ',' + s.z));
      for (const s of result.spots || []) {
        if (!this.house.inBounds(s.x, s.z)) continue;
        const d = new T.Mesh(new T.RingGeometry(0.12, 0.2, 14), new T.MeshBasicMaterial({ color: valid.has(s.x + ',' + s.z) ? 0x36e0e8 : 0x777777, transparent: true, opacity: 0.9, depthWrite: false }));
        d.rotation.x = -Math.PI / 2; d.position.copy(this.g2l(s.x + 0.5, s.z + 0.5, 0.05)); g.add(d);
      }
      this.groups.overlay.add(g);
    }

    showRoomPreview(x, z, w, d, okv) {
      this.clearPreview();
      this.preview = this.rectMesh(x, z, w, d, okv ? 0x5dffa8 : 0xff4f7a, 0.35);
      this.groups.overlay.add(this.preview);
    }

    showEdge(wall, okv) {
      this.clearPreview();
      if (!wall) return;
      const along = wall.type === 'h';
      const m = new T.Mesh(new T.BoxGeometry(along ? 1 : 0.2, 2.3, along ? 0.2 : 1), new T.MeshBasicMaterial({ color: okv ? 0x5dffa8 : 0xff4f7a, transparent: true, opacity: 0.45, depthWrite: false }));
      m.position.copy(along ? this.g2l(wall.x + 0.5, wall.z, 1.15) : this.g2l(wall.x, wall.z + 0.5, 1.15));
      this.preview = new T.Group(); this.preview.add(m);
      this.groups.overlay.add(this.preview);
    }

    hideObject(id) { this.hiddenObj = id; for (const [oid, m] of this.objMeshes) m.visible = oid !== id; }

    // ---------- personajes ----------
    syncChars() {
      for (const c of this.sim.chars) {
        if (this.charViews.has(c.id)) continue;
        const parts = M.character(c.look);
        parts.root.traverse((x) => (x.userData.charId = c.id));
        const bubble = new T.Sprite(new T.SpriteMaterial({ map: M.bubbleTexture('·'), depthTest: false, transparent: true }));
        bubble.scale.set(0.55, 0.55, 1); bubble.position.y = 2.15; bubble.renderOrder = 10; parts.root.add(bubble);
        const ring = new T.Mesh(new T.RingGeometry(0.32, 0.42, 24), new T.MeshBasicMaterial({ color: 0x36e0e8, transparent: true, opacity: 0.9, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; parts.root.add(ring);
        this.groups.chars.add(parts.root);
        const pos = this.g2l(c.cell.x + 0.5, c.cell.z + 0.5);
        parts.root.position.copy(pos);
        this.charViews.set(c.id, { parts, bubble, ring, pos: pos.clone(), yaw: (c.face * Math.PI) / 2, icon: null });
      }
      for (const [id, v] of this.charViews) if (!this.sim.char(id)) { this.groups.chars.remove(v.parts.root); this.charViews.delete(id); }
    }

    resetChars() { for (const v of this.charViews.values()) this.groups.chars.remove(v.parts.root); this.charViews.clear(); this.syncChars(); }

    setSelectedChar(id) { this.selectedChar = id; }

    /** Posición visual derivada de la lógica: celda (interpolada al caminar) o asiento si está usando un objeto. */
    desiredPose(c, alpha) {
      const a = c.action;
      const posture = c.posture;
      if (a && a.phase === 'do' && a.seat && (posture === 'sit' || posture === 'lie' || posture === 'inside')) {
        const o = this.house.obj(a.objId);
        const y = posture === 'inside' ? 0.1 : (o && this.house.def(o).seatY) || 0;
        return { pos: this.g2l(a.seat.x, a.seat.z, 0), y, posture };
      }
      if (posture === 'floor') return { pos: this.g2l(c.cell.x + 0.5, c.cell.z + 0.5), y: 0.05, posture: 'lie' };
      const p = this.g2l(c.prevCell.x + 0.5, c.prevCell.z + 0.5).lerp(this.g2l(c.cell.x + 0.5, c.cell.z + 0.5), alpha);
      return { pos: p, y: 0, posture: 'stand', walking: a && a.phase === 'walk' && (c.prevCell.x !== c.cell.x || c.prevCell.z !== c.cell.z) };
    }

    animateChar(c, v, dt) {
      const P = v.parts, t = this.time + (c.id === 'c2' ? 1.7 : 0);
      const pose = this.desiredPose(c, this.alpha);
      const k = 1 - Math.exp(-dt * 16);
      v.pos.lerp(pose.pos, pose.walking ? 1 : k);
      P.root.position.copy(v.pos);
      let yawT = (c.face * Math.PI) / 2;
      let d = yawT - v.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      v.yaw += d * Math.min(1, dt * 12);
      P.root.rotation.y = v.yaw;
      // reset
      const reset = (g, x, y, z) => g.rotation.set(x || 0, y || 0, z || 0);
      reset(P.legL); reset(P.legR); reset(P.armL, 0, 0, 0.08); reset(P.armR, 0, 0, -0.08); reset(P.head); reset(P.body);
      P.body.position.set(0, 0, 0); P.mouth.scale.set(1, 1, 1); P.prop.visible = false; P.blob.visible = true;
      const a = c.action, anim = a && a.phase === 'do' ? CB.ACTIONS[a.id].anim : null;
      if (pose.posture === 'sit') {
        P.body.position.y = pose.y - 0.8; P.legL.rotation.x = P.legR.rotation.x = -Math.PI / 2;
        P.armL.rotation.x = P.armR.rotation.x = -0.4; P.blob.visible = false;
      } else if (pose.posture === 'lie') {
        P.body.rotation.x = -Math.PI / 2; P.body.position.set(0, pose.y + 0.16, 0.86);
        P.armL.rotation.z = 0.25; P.armR.rotation.z = -0.25; P.blob.visible = false;
        P.torso.scale.set(1, 1 + Math.sin(t * 2) * 0.03, 1);
      } else if (pose.walking) {
        const s = Math.sin(t * 11);
        P.legL.rotation.x = s * 0.6; P.legR.rotation.x = -s * 0.6; P.armL.rotation.x = -s * 0.5; P.armR.rotation.x = s * 0.5;
        P.body.position.y = Math.abs(Math.cos(t * 11)) * 0.05;
      } else {
        P.body.position.y = Math.sin(t * 2) * 0.008;
        P.head.rotation.y = Math.sin(t * 0.7) * 0.25;
      }
      switch (anim) {
        case 'talk': P.armR.rotation.x = -0.7 + Math.sin(t * 5) * 0.4; P.armL.rotation.z = 0.3 + Math.sin(t * 3) * 0.2; P.head.rotation.x = Math.sin(t * 4) * 0.12; P.mouth.scale.y = 1 + Math.abs(Math.sin(t * 14)) * 2.5; break;
        case 'cook': P.armL.rotation.x = P.armR.rotation.x = -1.15 + Math.sin(t * 6) * 0.15; P.armR.rotation.y = Math.sin(t * 6) * 0.3; P.head.rotation.x = 0.35; break;
        case 'eat': P.armR.rotation.x = -1.9 + Math.abs(Math.sin(t * 4)) * 0.7; P.mouth.scale.y = 1 + Math.abs(Math.sin(t * 8)) * 1.5; break;
        case 'shower': P.armL.rotation.z = 2.6 + Math.sin(t * 8) * 0.3; P.armR.rotation.z = -2.6 - Math.sin(t * 8 + 1) * 0.3; P.head.rotation.x = -0.2; break;
        case 'wash': P.armL.rotation.x = P.armR.rotation.x = -1.0 + Math.sin(t * 9) * 0.2; P.head.rotation.x = 0.35; break;
        case 'play': P.armL.rotation.x = P.armR.rotation.x = -1.2 + Math.sin(t * 18) * 0.08; P.body.position.y += Math.abs(Math.sin(t * 5)) * 0.04; break;
        case 'dance': P.body.position.y += Math.abs(Math.sin(t * 6)) * 0.12; P.armL.rotation.z = 1.2 + Math.sin(t * 6) * 0.9; P.armR.rotation.z = -1.2 + Math.sin(t * 6) * 0.9; P.body.rotation.y = Math.sin(t * 3) * 0.5; P.legL.rotation.x = Math.sin(t * 6) * 0.3; break;
        case 'read': P.armR.rotation.x = -1.2; P.armL.rotation.x = -1.1; P.prop.visible = true; P.head.rotation.x = 0.4; break;
        case 'type': P.armL.rotation.x = P.armR.rotation.x = -1.3 + Math.sin(t * 22) * 0.05; P.armR.rotation.y = Math.sin(t * 17) * 0.1; P.head.rotation.x = 0.1; break;
        case 'cards': P.armL.rotation.x = P.armR.rotation.x = -1.0; P.armR.rotation.y = Math.sin(t * 2) * 0.4; P.head.rotation.x = 0.45; break;
        case 'watch': if (pose.posture !== 'sit') P.body.position.y += Math.max(0, Math.sin(t * 1.3)) * 0.03; if (Math.sin(t * 0.9) > 0.85) { P.mouth.scale.y = 3; P.armR.rotation.x = -0.5; } break;
      }
      if (c.action && c.action.id === 'talk' && c.action.phase === 'wait') { P.armR.rotation.z = -2.4 + Math.sin(t * 7) * 0.3; }
      // burbuja de estado
      const desc = a ? CB.ACTIONS[a.id] : null;
      const icon = !a ? null : a.id === 'wander' ? null : a.follower && a.phase === 'wait' ? '💬' : desc.icon;
      const ring = a && a.source === 'order' ? '#ff4fa8' : '#5ff6ff';
      if (icon + ring !== v.icon) { v.icon = icon + ring; if (icon) { v.bubble.material.map = M.bubbleTexture(icon, ring); v.bubble.material.needsUpdate = true; } }
      v.bubble.visible = !!icon;
      v.bubble.position.y = (pose.posture === 'lie' ? 1.0 : pose.posture === 'sit' ? 1.75 : 2.1) + Math.sin(t * 2.5) * 0.05;
      v.ring.visible = this.selectedChar === c.id;
      v.ring.material.opacity = 0.6 + Math.sin(this.time * 5) * 0.3;
      v.ring.position.y = 0.03 + (pose.posture === 'stand' ? 0 : pose.y * 0);
    }

    burst(charId, color) {
      const v = this.charViews.get(charId);
      if (!v) return;
      for (let i = 0; i < 7; i++) {
        const s = new T.Sprite(new T.SpriteMaterial({ map: M.starTexture(), color: color || 0xffe96b, transparent: true, depthTest: false }));
        s.scale.set(0.25, 0.25, 1);
        s.position.copy(v.pos).add(new T.Vector3(0, 1.6, 0));
        s.userData = { vx: Math.cos(i) * 0.9, vy: 1.6 + (i % 3) * 0.4, vz: Math.sin(i * 1.3) * 0.9, life: 1 };
        this.groups.fx.add(s); this.fx.push(s);
      }
    }

    // ---------- bucle visual ----------
    update(dt, alpha) {
      this.time += dt;
      this.alpha = alpha;
      this.syncHouse(false);
      if (!this.arMode) { this.updateCamera(false, dt); this.updateOccluders(); }
      for (const c of this.sim.chars) { const v = this.charViews.get(c.id); if (v) this.animateChar(c, v, dt); }
      // puertas que se abren al acercarse alguien
      for (const d of this.doors) {
        const near = this.sim.chars.some((c) => Math.hypot(c.cell.x + 0.5 - d.c.x, c.cell.z + 0.5 - d.c.z) < 1.3);
        d.open += ((near ? 1.35 : 0) - d.open) * Math.min(1, dt * 6);
        d.pivot.rotation.y = d.base - d.open;
      }
      // objetos vivos: pantallas, lava, agua, olla
      const users = (id) => this.sim.usersOf(id).some((cid) => { const c = this.sim.char(cid); return c && c.action && c.action.phase === 'do'; });
      for (const [id, m] of this.objMeshes) {
        const inUse = users(id);
        m.traverse((x) => {
          if (x.name === 'screen') x.material.emissive.setHex(inUse ? (Math.sin(this.time * 9) > 0 ? 0x5577ff : 0x7755dd) : 0x1a1a33);
          else if (x.name === 'blob') x.position.y = 0.72 + ((x.userData.i * 0.13 + this.time * 0.08) % 0.3);
          else if (x.name === 'water') x.material.opacity = inUse ? 0.3 + Math.sin(this.time * 20) * 0.05 : 0;
          else if (x.name === 'pot') x.position.y = 0.99 + (inUse ? Math.abs(Math.sin(this.time * 12)) * 0.02 : 0);
          else if (x.name === 'speaker') x.scale.setScalar(inUse ? 1 + Math.abs(Math.sin(this.time * 12)) * 0.25 : 1);
        });
      }
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const s = this.fx[i], u = s.userData;
        u.life -= dt * 1.1; u.vy -= dt * 2.5;
        s.position.x += u.vx * dt; s.position.y += u.vy * dt; s.position.z += u.vz * dt;
        s.material.opacity = Math.max(0, u.life);
        if (u.life <= 0) { this.groups.fx.remove(s); this.fx.splice(i, 1); }
      }
      this.updateDaylight(dt);
      if (this.arMode) {
        // AR: sin post-proceso; con WebXR el renderizador usa la cámara del dispositivo
        if (this.arMode === 'cam') { this.scene.background = null; }
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.scene, this.arMode === 'cam' ? this.arCamera : this.camera);
        return;
      }
      this.renderer.setRenderTarget(this.rt);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.post.material.uniforms.time.value = this.time;
      this.renderer.render(this.postScene, this.postCam);
    }

    // ---------- selección por puntero ----------
    pick(clientX, clientY) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const ndc = new T.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const res = {};
      const hitC = this.raycaster.intersectObjects(this.groups.chars.children, true).find((h) => h.object.userData.charId && h.object.visible && !h.object.isSprite);
      if (hitC) res.charId = hitC.object.userData.charId;
      const hitO = this.raycaster.intersectObjects(this.groups.objects.children, true).find((h) => h.object.userData.objId);
      if (hitO) res.objId = hitO.object.userData.objId;
      // suelo: rayo transformado a coordenadas locales del hogar
      const inv = new T.Matrix4().copy(this.root.matrixWorld).invert();
      const ray = this.raycaster.ray.clone().applyMatrix4(inv);
      const p = new T.Vector3();
      if (ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p)) {
        res.gx = p.x + this.W / 2; res.gz = p.z + this.D / 2;
        res.cell = { x: Math.floor(res.gx), z: Math.floor(res.gz) };
      }
      return res;
    }

    /** Selección con un rayo en coordenadas del mundo (toques en AR). */
    pickRay(origin, dir) {
      this.raycaster.set(origin, dir);
      const res = {};
      const hitC = this.raycaster.intersectObjects(this.groups.chars.children, true).find((h) => h.object.userData.charId && !h.object.isSprite);
      if (hitC) res.charId = hitC.object.userData.charId;
      const hitO = this.raycaster.intersectObjects(this.groups.objects.children, true).find((h) => h.object.userData.objId);
      if (hitO) res.objId = hitO.object.userData.objId;
      return res;
    }

    screenOf(gx, gz, y) {
      const p = this.g2l(gx, gz, y == null ? 1.2 : y).applyMatrix4(this.root.matrixWorld).project(this.camera);
      const rect = this.renderer.domElement.getBoundingClientRect();
      return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
    }

    // ---------- miniaturas del catálogo ----------
    static thumbnails(ids) {
      const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.setSize(96, 96, false);
      const sc = new T.Scene();
      sc.add(new T.HemisphereLight(0xffffff, 0x8888aa, 0.8));
      const dl = new T.DirectionalLight(0xffffff, 0.6); dl.position.set(-3, 5, 4); sc.add(dl);
      const out = {};
      for (const id of ids) {
        const m = M.furniture(id);
        sc.add(m);
        const b = new T.Box3().setFromObject(m), size = b.getSize(new T.Vector3()), ctr = b.getCenter(new T.Vector3());
        const s = Math.max(size.x, size.y, size.z) * 0.72;
        const cam = new T.OrthographicCamera(-s, s, s, -s, 0.1, 50);
        cam.position.copy(ctr).add(new T.Vector3(4, 3.2, 5)); cam.lookAt(ctr);
        r.render(sc, cam);
        out[id] = r.domElement.toDataURL();
        sc.remove(m);
      }
      r.dispose();
      return out;
    }
  }

  CB.View = View;
})(typeof window !== 'undefined' ? window : globalThis);
