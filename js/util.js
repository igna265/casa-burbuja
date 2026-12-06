/* Utilidades compartidas: sin DOM, usables en navegador y en Node (pruebas). */
(function (G) {
  const CB = (G.CB = G.CB || {});

  CB.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // Direcciones por rotación (0..3). La rotación 0 mira a +z (sur, hacia la cámara inicial).
  CB.FRONT = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ];
  CB.dirToRot = (dx, dz) => (dz > 0 ? 0 : dx > 0 ? 1 : dz < 0 ? 2 : 3);

  // PRNG determinista (mulberry32). El estado vive en un objeto serializable.
  CB.rand = function (st) {
    let t = (st.seed = (st.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  CB.fmtClock = (minute) => {
    const day = Math.floor(minute / 1440) + 1;
    const m = minute % 1440;
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return { day, text: String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0'), hour: h };
  };

  CB.fmtMoney = (n) => '✦ ' + Math.round(n).toLocaleString('es-ES');

  CB.deepClone = (o) => JSON.parse(JSON.stringify(o));

  class Emitter {
    constructor() { this._h = {}; }
    on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
    emit(ev, data) { (this._h[ev] || []).forEach((fn) => fn(data)); }
  }
  CB.Emitter = Emitter;

  if (typeof module !== 'undefined') module.exports = CB;
})(typeof window !== 'undefined' ? window : globalThis);
