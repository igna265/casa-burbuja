/* Cámara orbital libre con amortiguación (estilo editor de arquitectura / MapControls):
   - arrastrar con un dedo o clic izquierdo: desplazar (lo decide main.js)
   - clic derecho/central arrastrando, o dos dedos girando: rotar 360° e inclinar
   - rueda o pellizco: zoom suave hacia el cursor
   Solo mueve la cámara; no conoce la casa ni la simulación. */
(function (G) {
  const CB = (G.CB = G.CB || {});
  const T = G.THREE;

  const ISO_ELEV = 0.62, TOP_ELEV = 1.52, MIN_ELEV = 0.12, MAX_ELEV = 1.53;

  class OrbitCam {
    constructor(camera) {
      this.camera = camera;
      this.target = new T.Vector3(0, 0, 0); // punto mirado (suavizado)
      this.targetT = new T.Vector3(0, 0, 0); // destino
      this.az = Math.PI / 4; this.azT = this.az;
      this.el = ISO_ELEV; this.elT = this.el;
      this.baseDist = 34;
      this.dist = this.baseDist; this.distT = this.dist;
      this.minDist = 4; this.maxDist = 95;
      this.bounds = { x: 30, z: 30 };
      this.top = false;
      this.portraitShift = 0;
    }
    // compatibilidad: zoom 1 = distancia base
    get zoom() { return this.baseDist / this.distT; }
    set zoom(z) { this.distT = CB.clamp(this.baseDist / z, this.minDist, this.maxDist); }

    rotate(dAz, dEl) {
      this.azT += dAz;
      this.elT = CB.clamp(this.elT + (dEl || 0), MIN_ELEV, MAX_ELEV);
      if (dEl) this.top = this.elT > 1.4;
    }
    /** Zoom suave. focus (Vector3 en el suelo) acerca hacia ese punto, como «zoom al cursor». */
    zoomBy(f, focus) {
      const before = this.distT;
      this.distT = CB.clamp(this.distT / f, this.minDist, this.maxDist);
      if (focus) {
        const k = 1 - this.distT / before;
        this.targetT.x += (focus.x - this.targetT.x) * k;
        this.targetT.z += (focus.z - this.targetT.z) * k;
        this.clampTarget();
      }
    }
    /** Desplaza en el plano del suelo según píxeles de pantalla. */
    pan(dxPx, dyPx, viewH) {
      const worldPerPx = (2 * this.dist * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, viewH);
      const right = new T.Vector3(Math.cos(this.az), 0, -Math.sin(this.az));
      const fwd = new T.Vector3(-Math.sin(this.az), 0, -Math.cos(this.az));
      const k = worldPerPx * (1 / Math.max(0.35, Math.sin(this.el)));
      this.targetT.addScaledVector(right, -dxPx * worldPerPx);
      this.targetT.addScaledVector(fwd, dyPx * k);
      this.clampTarget();
    }
    clampTarget() {
      this.targetT.x = CB.clamp(this.targetT.x, -this.bounds.x, this.bounds.x);
      this.targetT.z = CB.clamp(this.targetT.z, -this.bounds.z, this.bounds.z);
    }
    /** Vista isométrica clásica: ángulo de 45° más cercano e inclinación estándar. */
    iso() {
      const q = Math.round((this.azT - Math.PI / 4) / (Math.PI / 2));
      this.azT = Math.PI / 4 + q * (Math.PI / 2);
      this.elT = ISO_ELEV; this.top = false;
    }
    setTop(on) { this.top = on; this.elT = on ? TOP_ELEV : ISO_ELEV; }
    lookAt(v, snap) { this.targetT.set(v.x, 0, v.z); this.clampTarget(); if (snap) this.target.copy(this.targetT); }

    /** Avanza la amortiguación (independiente de los fps) y coloca la cámara. */
    update(dt, aspect, force) {
      const k = force ? 1 : 1 - Math.exp(-(dt || 0.016) * 10);
      this.az += (this.azT - this.az) * k;
      this.el += (this.elT - this.el) * k;
      this.dist += (this.distT - this.dist) * k;
      this.target.lerp(this.targetT, k);
      const c = this.camera, ce = Math.cos(this.el);
      c.position.set(this.target.x + Math.sin(this.az) * ce * this.dist, this.target.y + Math.sin(this.el) * this.dist, this.target.z + Math.cos(this.az) * ce * this.dist);
      c.up.set(0, 1, 0);
      c.lookAt(this.target);
      c.aspect = aspect;
      c.near = Math.max(0.1, this.dist * 0.02); c.far = 600;
      c.updateProjectionMatrix();
    }
    /** Dirección horizontal desde el objetivo hacia la cámara (para recortar paredes). */
    viewDir() { return new T.Vector3(Math.sin(this.az) * Math.cos(this.el), Math.sin(this.el), Math.cos(this.az) * Math.cos(this.el)); }
  }

  CB.OrbitCam = OrbitCam;
})(typeof window !== 'undefined' ? window : globalThis);
