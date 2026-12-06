/* Entorno 3D: cielo, terreno con colinas lejanas, lote con límites, calle y árboles instanciados.
   Solo presentación: no cambia las reglas. Coordenadas locales del hogar (1 unidad = 1 m),
   con el lote centrado en el origen (la cuadrícula va de −W/2 a +W/2). */
(function (G) {
  const CB = (G.CB = G.CB || {});
  const T = G.THREE;
  const M = CB.Models;

  // ruido de valor determinista (sin aleatoriedad entre recargas)
  const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  const smooth = (t) => t * t * (3 - 2 * t);
  function noise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), xf = smooth(x - xi), zf = smooth(z - zi);
    const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
    return a + (b - a) * xf + (c - a) * zf + (a - b - c + d) * xf * zf;
  }
  const fbm = (x, z) => noise(x, z) * 0.55 + noise(x * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, z * 4.3) * 0.15;

  // césped segado a rayas (dentro del lote), pintado una vez
  function mowTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 2; i++) { g.fillStyle = i ? '#78a845' : '#6c9c3d'; g.fillRect(0, i * 64, 128, 64); }
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) { g.fillStyle = ['#5f8f34', '#84b452', '#6a9a3b', '#8fbe5c', '#577f2e'][Math.floor(r() * 5)]; g.fillRect(r() * 128, r() * 128, 1.5, 2.5); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
    return t;
  }

  class Environment {
    constructor(view) {
      this.view = view;
      this.group = new T.Group();
      view.groups.lot.add(this.group);
      this.buildSky();
    }

    // ---------- cielo (degradado en esfera, en el mundo, no en el hogar) ----------
    buildSky() {
      this.skyMat = new T.ShaderMaterial({
        uniforms: { top: { value: new T.Color(0x6fa8e8) }, horizon: { value: new T.Color(0xdcefff) }, bottom: { value: new T.Color(0x6a8a4a) } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.6), 0.7)) : mix(horizon, bottom, min(1.0, -h * 6.0)); gl_FragColor = vec4(c, 1.0); }',
        side: T.BackSide, depthWrite: false, fog: false,
      });
      this.sky = new T.Mesh(new T.SphereGeometry(320, 24, 12), this.skyMat);
      this.sky.renderOrder = -10;
      this.sky.frustumCulled = false;
      this.view.scene.add(this.sky);
    }
    setSky(top, horizon) {
      this.skyMat.uniforms.top.value.copy(top);
      this.skyMat.uniforms.horizon.value.copy(horizon);
      this.skyMat.uniforms.bottom.value.copy(horizon).multiplyScalar(0.55);
    }
    setVisible(on) { this.sky.visible = on; this.group.visible = on; }

    /** Reconstruye todo para un lote de W×D celdas. */
    build(W, D) {
      const g = this.group;
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      g.clear();
      this.W = W; this.D = D;
      this.buildGround(W, D);
      this.buildLotBorder(W, D);
      this.buildStreet(W, D);
      this.buildTrees(W, D);
    }

    // ---------- terreno: llano en el lote y su entorno, colinas suaves a lo lejos ----------
    buildGround(W, D) {
      const size = 220, seg = 90;
      const geo = new T.PlaneGeometry(size, size, seg, seg);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
      const flatX = W / 2 + 10, flatZ = D / 2 + 10;
      const base = new T.Color(0x5d8a35), dry = new T.Color(0x8a9a48), deep = new T.Color(0x3f6e2a), tmp = new T.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        // distancia fuera de la zona llana (0 dentro)
        const dx = Math.max(0, Math.abs(x) - flatX), dz = Math.max(0, Math.abs(z) - flatZ);
        const out = Math.hypot(dx, dz);
        const hill = smooth(CB.clamp(out / 55, 0, 1)) * (fbm(x * 0.025, z * 0.025) * 9 + 0.5);
        pos.setY(i, out > 0 ? hill : 0);
        // variación de color de baja frecuencia: evita la repetición de la textura
        const n = fbm(x * 0.06 + 11, z * 0.06 - 7);
        tmp.copy(base).lerp(n > 0.55 ? dry : deep, Math.abs(n - 0.55) * 1.6);
        col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
      }
      geo.setAttribute('color', new T.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const tex = M.tex.grass().clone(); tex.needsUpdate = true; tex.repeat.set(size / 2.2, size / 2.2);
      const ground = new T.Mesh(geo, new T.MeshLambertMaterial({ color: 0xffffff, map: tex, vertexColors: true }));
      ground.receiveShadow = true;
      ground.position.y = -0.002;
      this.group.add(ground);
      // césped del lote, segado a rayas (una franja cada 2 m)
      const mt = mowTexture(); mt.repeat.set(1, D / 2);
      const lot = new T.Mesh(new T.PlaneGeometry(W, D), new T.MeshLambertMaterial({ color: 0xffffff, map: mt }));
      lot.rotation.x = -Math.PI / 2; lot.position.y = 0.003; lot.receiveShadow = true;
      this.group.add(lot);
    }

    // ---------- límites del lote: bordillo de piedra y mojones en las esquinas ----------
    buildLotBorder(W, D) {
      const stone = M.mat(0xcfc6b4), dark = M.mat(0x8f8676);
      const edge = (w, d, x, z) => { const m = M.box(this.group, w, 0.1, d, stone, x, 0.05, z); m.castShadow = false; };
      edge(W + 0.2, 0.18, 0, -D / 2); edge(W + 0.2, 0.18, 0, D / 2);
      edge(0.18, D + 0.2, -W / 2, 0); edge(0.18, D + 0.2, W / 2, 0);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        M.box(this.group, 0.3, 0.5, 0.3, dark, (x * W) / 2, 0.25, (z * D) / 2);
        M.box(this.group, 0.36, 0.06, 0.36, stone, (x * W) / 2, 0.52, (z * D) / 2);
      }
    }

    // ---------- calle al norte: asfalto, líneas, acera, bordillo y farolas ----------
    buildStreet(W, D) {
      const len = 220, zRoad = -D / 2 - 4.2, zWalk = -D / 2 - 1.3;
      const road = new T.Mesh(new T.PlaneGeometry(len, 4.6), M.mat(0x4f4d5c)); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.01, zRoad); road.receiveShadow = true; this.group.add(road);
      // líneas discontinuas instanciadas
      const n = Math.floor(len / 3), dash = new T.InstancedMesh(new T.PlaneGeometry(1.4, 0.14).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0xf4e27a }), n);
      const m4 = new T.Matrix4();
      for (let i = 0; i < n; i++) { m4.makeTranslation(-len / 2 + i * 3, 0.015, zRoad); dash.setMatrixAt(i, m4); }
      this.group.add(dash);
      const paveT = M.tex.pavement().clone(); paveT.needsUpdate = true; paveT.repeat.set(len / 1.2, 1);
      const walk = new T.Mesh(new T.PlaneGeometry(len, 2.2), M.mat(0xffffff, { map: paveT })); walk.rotation.x = -Math.PI / 2; walk.position.set(0, 0.06, zWalk); walk.receiveShadow = true; this.group.add(walk);
      M.box(this.group, len, 0.12, 0.2, M.mat(0xbdb5a5), 0, 0.06, zWalk - 1.15).castShadow = false;
      // farolas cada 12 m (con luz cálida de noche a través del material emisivo)
      this.lampHeads = [];
      for (let x = -48; x <= 48; x += 12) {
        M.cyl(this.group, 0.06, 0.09, 3.2, M.mat(0x2b2b35), x, 1.6, zWalk - 0.8, 8);
        M.box(this.group, 0.7, 0.06, 0.1, M.mat(0x2b2b35), x + 0.3, 3.2, zWalk - 0.8);
        const head = M.box(this.group, 0.34, 0.14, 0.24, new T.MeshLambertMaterial({ color: 0xfff1c4, emissive: 0x000000 }), x + 0.6, 3.12, zWalk - 0.8);
        this.lampHeads.push(head);
      }
      // buzón junto a la entrada
      M.box(this.group, 0.35, 0.3, 0.5, M.gloss(0x2fd3d9), -3, 1.0, -D / 2 - 0.45);
      M.cyl(this.group, 0.04, 0.04, 0.9, M.mat(0x8a5530), -3, 0.45, -D / 2 - 0.45, 6);
    }

    // ---------- árboles 3D instanciados (pinos y frondosos) fuera del lote ----------
    buildTrees(W, D) {
      const spots = [];
      const tries = 900, minX = W / 2 + 2.5, minZs = D / 2 + 2.5, zRoadMin = -D / 2 - 7.5, zRoadMax = -D / 2 + 0.5;
      for (let i = 0; i < tries && spots.length < 140; i++) {
        const x = (hash(i, 3.3) - 0.5) * 150, z = (hash(i, 9.1) - 0.5) * 150;
        if (Math.abs(x) < minX && Math.abs(z) < minZs) continue; // dentro del lote
        if (z > zRoadMin && z < zRoadMax) continue; // calle y acera
        if (z < zRoadMin && z > zRoadMin - 1.5) continue;
        const dens = fbm(x * 0.05, z * 0.05); // bosquecillos, no una lluvia uniforme
        if (dens < 0.45) continue;
        const dx = Math.max(0, Math.abs(x) - (W / 2 + 10)), dz = Math.max(0, Math.abs(z) - (D / 2 + 10));
        const out = Math.hypot(dx, dz);
        const y = out > 0 ? smooth(CB.clamp(out / 55, 0, 1)) * (fbm(x * 0.025, z * 0.025) * 9 + 0.5) : 0;
        spots.push({ x, z, y, s: 0.8 + hash(i, 1.7) * 0.7, pine: hash(i, 5.5) > 0.45, rot: hash(i, 2.2) * 6.28 });
      }
      const pines = spots.filter((s) => s.pine), leafy = spots.filter((s) => !s.pine);
      const inst = (geo, mat, list, place, colorVar) => {
        const im = new T.InstancedMesh(geo, mat, list.length);
        const m4 = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), p = new T.Vector3(), c = new T.Color();
        list.forEach((s, i) => {
          const [ox, oy, oz, sx, sy, sz] = place(s);
          p.set(s.x + ox * s.s, s.y + oy * s.s, s.z + oz * s.s);
          q.setFromAxisAngle(new T.Vector3(0, 1, 0), s.rot);
          sc.set(sx * s.s, sy * s.s, sz * s.s);
          m4.compose(p, q, sc); im.setMatrixAt(i, m4);
          if (colorVar) { c.setHex(colorVar).offsetHSL((hash(s.x, s.z) - 0.5) * 0.04, 0, (hash(s.z, s.x) - 0.5) * 0.12); im.setColorAt(i, c); }
        });
        im.castShadow = true; im.receiveShadow = true;
        this.group.add(im);
      };
      const trunk = M.mat(0x6b4426);
      inst(new T.CylinderGeometry(0.12, 0.18, 1.2, 6), trunk, spots, () => [0, 0.6, 0, 1, 1, 1]);
      const pineMat = new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
      for (const [h, r, y] of [[1.9, 1.15, 1.6], [1.6, 0.9, 2.5], [1.3, 0.62, 3.3]])
        inst(new T.ConeGeometry(r, h, 7), pineMat, pines, () => [0, y, 0, 1, 1, 1], 0x2f6b3a);
      const leafMat = new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
      for (const [r, ox, oy, oz] of [[1.25, 0, 2.3, 0], [0.9, 0.6, 2.9, 0.2], [0.85, -0.5, 2.7, -0.4]])
        inst(new T.IcosahedronGeometry(r, 0), leafMat, leafy, () => [ox, oy, oz, 1, 0.9, 1], 0x4f8f3a);
    }

    /** Hora del día: farolas encendidas de noche. */
    update(low) {
      for (const h of this.lampHeads || []) h.material.emissive.setRGB(0.9 * low, 0.75 * low, 0.4 * low);
    }
  }

  // árbol 3D individual (celdas bloqueadas dentro del lote)
  M.tree3d = function (seed) {
    const g = new T.Group(), s = 0.85 + hash(seed, 1) * 0.4, pine = hash(seed, 2) > 0.4;
    M.cyl(g, 0.1 * s, 0.16 * s, 1.1 * s, M.mat(0x6b4426), 0, 0.55 * s, 0, 6);
    if (pine) for (const [h, r, y] of [[1.8, 1.0, 1.5], [1.5, 0.8, 2.3], [1.2, 0.55, 3.0]]) { const c = new T.Mesh(new T.ConeGeometry(r * s, h * s, 7), new T.MeshLambertMaterial({ color: 0x2f6b3a, flatShading: true })); c.position.y = y * s; c.castShadow = c.receiveShadow = true; g.add(c); }
    else for (const [r, x, y, z] of [[1.1, 0, 2.1, 0], [0.8, 0.5, 2.6, 0.2], [0.75, -0.45, 2.4, -0.35]]) { const c = new T.Mesh(new T.IcosahedronGeometry(r * s, 0), new T.MeshLambertMaterial({ color: 0x4f8f3a, flatShading: true })); c.position.set(x * s, y * s, z * s); c.castShadow = c.receiveShadow = true; g.add(c); }
    return g;
  };

  CB.Environment = Environment;
})(typeof window !== 'undefined' ? window : globalThis);
