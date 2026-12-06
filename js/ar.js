/* Modo AR. Solo transforma y presenta el hogar completo; la cuadrícula lógica no cambia.
   Tres vías, según el dispositivo:
   1) WebXR 'immersive-ar' con hit-test: detecta superficies, coloca el hogar y se juega en AR (Android/Chrome y navegadores compatibles).
   2) AR Quick Look (iPhone/iPad, Safari): exporta el hogar actual a USDZ; ARKit detecta la superficie y permite mover, girar y escalar.
   3) AR de cámara: el juego en vivo sobre la cámara trasera, orientado con el giroscopio (sin detección de superficies).
   Si nada está disponible (o la página está en un marco que bloquea cámara y sensores), el modo de construcción sigue funcionando. */
(function (G) {
  const CB = (G.CB = G.CB || {});
  const T = G.THREE;
  const $ = (s) => document.querySelector(s);
  const AR_SCALE = 0.06; // 18 m de terreno → ~1 m sobre la mesa

  class ARMode {
    constructor(game) {
      this.game = game;
      this.view = game.view;
      this.mode = null;
      this.reticle = null;
      this.lastPose = null;
    }

    async capabilities() {
      const cap = { xr: false, quicklook: false, camera: false, framed: window.self !== window.top };
      try { cap.xr = !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar'))); } catch (_) {}
      try { cap.quicklook = document.createElement('a').relList.supports('ar'); } catch (_) {}
      cap.camera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext;
      return cap;
    }

    async openMenu() {
      const cap = await this.capabilities();
      this.cap = cap;
      const box = $('#arSheet');
      const row = (id, title, desc, okv, why) => '<button class="gloss ' + (okv ? 'pink' : 'chrome') + ' opt" data-ar="' + id + '"' + (okv ? '' : ' disabled') + '>' + title + '<small>' + (okv ? desc : '✘ ' + why) + '</small></button>';
      box.querySelector('.ar-opts').innerHTML =
        row('xr', '◎ AR con superficies (WebXR)', 'Detecta el suelo o la mesa, coloca la casa y juega en vivo.', cap.xr, 'Este navegador no ofrece WebXR AR (Safari en iPhone no lo incluye).') +
        row('ql', '▣ Ver mi casa en la mesa (iPhone)', 'Exporta tu hogar a USDZ y ARKit lo coloca sobre una superficie real. Instantánea estática.', cap.quicklook, 'Solo en Safari de iPhone/iPad.') +
        row('cam', '◉ AR de cámara (en vivo)', 'El juego sobre la cámara trasera, orientado con el giroscopio. Sin detección de superficies.', cap.camera, cap.framed ? 'Este marco bloquea la cámara: abre la versión alojada (HTTPS).' : 'Necesita cámara y HTTPS.');
      box.querySelector('.ar-note').textContent = cap.framed ? 'Estás dentro de un marco (p. ej. el enlace de claude.ai): cámara y sensores están bloqueados. Para AR, abre el juego desde su propia dirección HTTPS.' : '';
      box.hidden = false;
      box.querySelectorAll('[data-ar]').forEach((b) => (b.onclick = () => this.start(b.dataset.ar)));
      if (cap.quicklook) this.prepareUSDZ();
    }

    start(kind) {
      $('#arSheet').hidden = true;
      if (kind === 'xr') return this.startXR().catch((e) => this.fail(e));
      if (kind === 'ql') return this.openQuickLook().catch((e) => this.fail(e));
      if (kind === 'cam') return this.startCamera().catch((e) => this.fail(e));
    }
    fail(e) { console.warn(e); this.game.toast('AR no disponible: ' + (e && e.message ? e.message : e), 'fail'); this.exit(); }

    // ---------- entrar y salir ----------
    enter(mode) {
      this.mode = mode;
      const v = this.view;
      this.saved = { wall: this.game.wallMode, bg: v.scene.background, fog: v.scene.fog, root: { p: v.root.position.clone(), r: v.root.rotation.y, s: v.root.scale.x } };
      v.scene.background = null; v.scene.fog = null;
      v.groups.lot.visible = false;
      v.env.setVisible(false);
      v.arMode = mode;
      this.game.setWalls('down');
      document.body.classList.add('ar');
      $('#arHud').hidden = false;
      $('#arMsg').textContent = mode === 'xr' ? 'Mueve el móvil despacio hasta ver el anillo y toca para colocar la casa.' : 'Apunta a una mesa o al suelo y pulsa «Fijar aquí».';
    }
    exit() {
      const v = this.view;
      if (this.session) { const s = this.session; this.session = null; s.end().catch(() => {}); }
      if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; $('#arVideo').hidden = true; }
      if (this.onOrient) { window.removeEventListener('deviceorientation', this.onOrient); this.onOrient = null; }
      if (this.reticle) { v.scene.remove(this.reticle); this.reticle = null; }
      if (this.saved) {
        v.scene.background = this.saved.bg; v.scene.fog = this.saved.fog;
        v.root.position.copy(this.saved.root.p); v.root.rotation.y = this.saved.root.r; v.root.scale.setScalar(this.saved.root.s);
        this.game.setWalls(this.saved.wall);
        this.saved = null;
      }
      v.groups.lot.visible = true; v.root.visible = true;
      v.env.setVisible(true);
      v.arMode = null;
      this.view.renderer.xr.enabled = false;
      this.mode = null;
      document.body.classList.remove('ar');
      $('#arHud').hidden = true;
      v.onResize();
    }

    // ---------- 1) WebXR con detección de superficies ----------
    async startXR() {
      const r = this.view.renderer;
      const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'local-floor'], domOverlay: { root: $('#app') } });
      this.session = session;
      r.xr.enabled = true;
      r.xr.setReferenceSpaceType('local');
      await r.xr.setSession(session);
      this.enter('xr');
      this.placed = false;
      this.view.root.visible = false;
      this.view.root.scale.setScalar(AR_SCALE);
      this.refSpace = r.xr.getReferenceSpace();
      const viewer = await session.requestReferenceSpace('viewer');
      this.hitSource = await session.requestHitTestSource({ space: viewer });
      this.reticle = new T.Mesh(new T.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x5ff6ff }));
      this.reticle.matrixAutoUpdate = false; this.reticle.visible = false;
      this.view.scene.add(this.reticle);
      session.addEventListener('select', (e) => this.onSelect(e));
      session.addEventListener('end', () => { if (this.mode === 'xr') { this.session = null; this.exit(); } });
    }

    /** Llamado cada fotograma por el bucle principal. */
    onFrame(frame) {
      if (this.mode !== 'xr' || !frame || !this.hitSource) return;
      const pose = frame.getViewerPose(this.refSpace);
      if (!pose) { $('#arMsg').textContent = '⚠ Seguimiento perdido: la casa sigue en su última posición. Mueve el móvil despacio.'; return; }
      const hits = frame.getHitTestResults(this.hitSource);
      if (hits.length) {
        const p = hits[0].getPose(this.refSpace);
        this.reticle.visible = !this.placed;
        this.reticle.matrix.fromArray(p.transform.matrix);
        this.lastHit = p.transform;
        if (!this.placed) $('#arMsg').textContent = 'Superficie detectada: toca para colocar la casa.';
      } else {
        this.reticle.visible = false;
        if (!this.placed) $('#arMsg').textContent = 'Buscando una superficie… mueve el móvil despacio.';
      }
    }

    onSelect(e) {
      const v = this.view;
      if (!this.placed) {
        if (!this.lastHit) return;
        const m = new T.Matrix4().fromArray(this.lastHit.matrix);
        const pos = new T.Vector3().setFromMatrixPosition(m);
        v.root.position.copy(pos);
        v.root.visible = true;
        this.placed = true;
        this.reticle.visible = false;
        $('#arMsg').textContent = 'Casa colocada. Toca personajes y objetos para jugar; usa los botones para girar, escalar o recolocar.';
        return;
      }
      // tocar en AR: rayo desde la entrada táctil hacia la escena
      const pose = e.frame.getPose(e.inputSource.targetRaySpace, this.refSpace);
      if (!pose) return;
      const m = new T.Matrix4().fromArray(pose.transform.matrix);
      const origin = new T.Vector3().setFromMatrixPosition(m);
      const dir = new T.Vector3(0, 0, -1).transformDirection(m);
      const hit = v.pickRay(origin, dir);
      this.game.clickLive(hit, window.innerWidth / 2, window.innerHeight / 2);
    }

    // ---------- 2) AR Quick Look (iPhone) ----------
    exportScene() {
      const src = this.view.root, out = new T.Group();
      const conv = (m) => {
        if (Array.isArray(m)) m = m[4] || m[0];
        const isChrome = m.isMeshPhongMaterial && m.envMap;
        return new T.MeshStandardMaterial({ color: m.color ? m.color.clone() : new T.Color(0xffffff), map: m.map || null, roughness: isChrome ? 0.25 : 0.85, metalness: isChrome ? 0.7 : 0, transparent: !!m.transparent, opacity: m.opacity == null ? 1 : m.opacity, emissive: m.emissive ? m.emissive.clone() : new T.Color(0) });
      };
      for (const key of ['floors', 'walls', 'objects', 'chars']) {
        const g = this.view.groups[key].clone(true);
        g.traverse((o) => {
          if (o.isSprite || o.isLight || o.isLine || o.isLineSegments) o.visible = false;
          else if (o.isMesh && !Array.isArray(o.material) && o.material.isMeshBasicMaterial) o.visible = false; // bombillas y sombras redondas
          else if (o.isMesh && o.geometry.boundingSphere === null && (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere.radius < 0.04)) o.visible = false; // detalles diminutos
          if (o.isMesh && o.visible) o.material = conv(o.material);
        });
        out.add(g);
      }
      out.scale.setScalar(AR_SCALE);
      out.updateMatrixWorld(true);
      const wrap = new T.Scene(); wrap.add(out);
      // quitar lo invisible (el exportador no lo filtra)
      const dead = []; wrap.traverse((o) => { if (!o.visible) dead.push(o); }); dead.forEach((o) => o.parent && o.parent.remove(o));
      void src;
      return wrap;
    }
    async prepareUSDZ() {
      this.usdzUrl = null;
      const btn = document.querySelector('[data-ar="ql"]');
      if (btn) { btn.disabled = true; btn.querySelector('small').textContent = 'Preparando el modelo de tu casa…'; }
      const exp = new T.USDZExporter();
      const buf = await exp.parse(this.exportScene());
      this.usdzUrl = URL.createObjectURL(new Blob([buf], { type: 'model/vnd.usdz+zip' }));
      if (btn) { btn.disabled = false; btn.querySelector('small').textContent = 'Listo: ARKit detecta la superficie; puedes mover, girar y escalar la casa.'; }
    }
    async openQuickLook() {
      if (!this.usdzUrl) await this.prepareUSDZ();
      const a = document.createElement('a');
      a.rel = 'ar'; a.href = this.usdzUrl;
      a.appendChild(document.createElement('img'));
      document.body.appendChild(a); a.click(); a.remove();
      this.game.toast('Abriendo AR Quick Look. Vuelve aquí para seguir jugando.', 'done');
    }

    // ---------- 3) AR de cámara (sin detección de superficies) ----------
    async startCamera() {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const p = await DeviceOrientationEvent.requestPermission(); // iOS: pedir permiso al tocar
        if (p !== 'granted') throw new Error('permiso de movimiento denegado');
      }
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const vid = $('#arVideo'); vid.srcObject = this.stream; vid.hidden = false; await vid.play();
      this.enter('cam');
      const v = this.view;
      v.arCamera = new T.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.01, 50);
      v.root.scale.setScalar(AR_SCALE);
      this.yawOffset = 0;
      this.orient = { a: 0, b: 90, g: 0, s: window.orientation || 0 };
      this.onOrient = (e) => { if (e.alpha != null) this.orient = { a: e.alpha, b: e.beta, g: e.gamma, s: window.orientation || 0 }; };
      window.addEventListener('deviceorientation', this.onOrient);
      this.anchorHere();
    }
    /** Coloca la casa a 1,2 m delante de donde mira el móvil, 0,6 m por debajo de los ojos. */
    anchorHere() {
      const v = this.view;
      this.updateCamOrientation();
      const fwd = new T.Vector3(0, 0, -1).applyQuaternion(v.arCamera.quaternion); fwd.y = 0; fwd.normalize();
      v.root.position.copy(fwd.multiplyScalar(1.2)).add(new T.Vector3(0, -0.6, 0));
      v.root.rotation.y = Math.atan2(fwd.x, fwd.z) + Math.PI;
      v.root.visible = true;
      this.lastPose = v.root.position.clone();
    }
    updateCamOrientation() {
      const v = this.view, o = this.orient, d = T.MathUtils.DEG2RAD;
      const q = new T.Quaternion().setFromEuler(new T.Euler(o.b * d, o.a * d, -o.g * d, 'YXZ'));
      q.multiply(new T.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5))); // la cámara mira por detrás del dispositivo
      q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -o.s * d));
      v.arCamera.quaternion.copy(q);
      v.arCamera.aspect = window.innerWidth / window.innerHeight; v.arCamera.updateProjectionMatrix();
    }
    tick() { if (this.mode === 'cam') this.updateCamOrientation(); }

    // ---------- controles comunes ----------
    rotate(dir) { this.view.root.rotation.y += dir * (Math.PI / 12); }
    scale(f) { const s = CB.clamp(this.view.root.scale.x * f, 0.02, 0.25); this.view.root.scale.setScalar(s); }
    replace() {
      if (this.mode === 'xr') { this.placed = false; this.view.root.visible = false; $('#arMsg').textContent = 'Toca una superficie para recolocar la casa.'; }
      else if (this.mode === 'cam') this.anchorHere();
    }
  }

  CB.ARMode = ARMode;
})(typeof window !== 'undefined' ? window : globalThis);
