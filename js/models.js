/* Modelos procedurales originales (placeholders) y texturas pequeñas pintadas en canvas.
   Para reemplazarlos por modelos reales: ver README, sección "Reemplazar arte". */
(function (G) {
  const CB = (G.CB = G.CB || {});
  const T = G.THREE;
  const M = (CB.Models = {});

  // ---------- paleta (ver guía visual) ----------
  const P = (M.PALETTE = {
    turquoise: 0x2fd3d9, pink: 0xff5fb8, lime: 0xb6f23d, violet: 0x8a5cff, chrome: 0xd9dee9,
    cream: 0xfff3d6, wood: 0xc98a4f, woodDark: 0x8a5530, ink: 0x2b2140, white: 0xfdfbf6, cap: 0x4a2e2a,
  });

  // ---------- texturas ----------
  const cache = {};
  function canvasTex(key, w, h, draw) {
    if (cache[key]) return cache[key];
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 2;
    return (cache[key] = t);
  }
  function noise(g, w, h, n, colors, size) {
    let s = 1234567;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(r() * colors.length)]; g.fillRect(r() * w, r() * h, size, size); }
  }

  M.tex = {
    wood: () => canvasTex('wood', 64, 64, (g, w, h) => {
      const cols = ['#c98a4f', '#bf7f45', '#d39a5c', '#b8773f'];
      for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.fillRect(0, i * 16, w, 16); }
      noise(g, w, h, 160, ['rgba(90,50,20,.18)', 'rgba(255,230,190,.15)'], 2);
      g.fillStyle = 'rgba(70,35,15,.55)';
      for (let i = 0; i < 4; i++) { g.fillRect(0, i * 16, w, 1); g.fillRect(((i * 37) % 60) + 2, i * 16, 1, 16); }
    }),
    checker: () => canvasTex('checker', 64, 64, (g) => {
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = (x + y) % 2 ? '#2f7f86' : '#f3ecd6'; g.fillRect(x * 32, y * 32, 32, 32); }
      noise(g, 64, 64, 90, ['rgba(255,255,255,.12)', 'rgba(0,0,0,.08)'], 2);
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.strokeRect(0.5, 0.5, 63, 63);
    }),
    carpet: () => canvasTex('carpet', 64, 64, (g) => {
      g.fillStyle = '#b79cf0'; g.fillRect(0, 0, 64, 64);
      noise(g, 64, 64, 700, ['#a88be6', '#c6aef7', '#9f84de', '#d2bdfb'], 2);
    }),
    tile: () => canvasTex('tile', 64, 64, (g) => {
      g.fillStyle = '#8fe3d8'; g.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 3 ? '#f7fbfa' : '#e1f6f3'; g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14); }
    }),
    grass: () => canvasTex('grass', 64, 64, (g) => {
      g.fillStyle = '#5f8a34'; g.fillRect(0, 0, 64, 64);
      noise(g, 64, 64, 900, ['#557d2e', '#6a963b', '#4f7429', '#78a345', '#5a8431'], 2);
    }),
    pavement: () => canvasTex('pave', 64, 64, (g) => {
      g.fillStyle = '#e6dcc8'; g.fillRect(0, 0, 64, 64);
      noise(g, 64, 64, 200, ['#d8cdb7', '#efe7d6'], 2);
      g.fillStyle = '#c7bba3'; g.fillRect(0, 0, 64, 2); g.fillRect(0, 0, 2, 64);
    }),
    // Fachada de piedra (bloques irregulares cálidos), tile de 1 m × altura de pared
    stone: () => canvasTex('stone', 64, 128, (g, w, h) => {
      g.fillStyle = '#8f8a80'; g.fillRect(0, 0, w, h);
      let s = 99; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let y = 0; y < h; y += 12) {
        let x = -((y / 12) % 2) * 9;
        while (x < w) {
          const bw = 12 + Math.floor(r() * 12), c = 110 + Math.floor(r() * 50);
          g.fillStyle = 'rgb(' + c + ',' + (c - 6) + ',' + (c - 16) + ')';
          g.fillRect(x + 1, y + 1, bw - 2, 10);
          g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 1, y + 1, bw - 2, 1);
          x += bw;
        }
      }
      noise(g, w, h, 500, ['rgba(0,0,0,.12)', 'rgba(255,255,255,.08)'], 1);
      g.fillStyle = '#6e6a62'; g.fillRect(0, h - 8, w, 8); // zócalo
    }),
    pine: () => canvasTex('pine', 64, 128, (g) => {
      g.fillStyle = '#5a3a22'; g.fillRect(29, 100, 6, 26);
      for (let i = 0; i < 6; i++) {
        const y = 14 + i * 15, wdt = 10 + i * 4.5;
        g.fillStyle = ['#1f4d2b', '#245a31', '#2b6a38'][i % 3];
        g.beginPath(); g.moveTo(32, y - 12); g.lineTo(32 - wdt, y + 14); g.lineTo(32 + wdt, y + 14); g.fill();
        g.fillStyle = 'rgba(160,220,140,.25)'; g.beginPath(); g.moveTo(32, y - 12); g.lineTo(32 - wdt * 0.5, y + 10); g.lineTo(32, y + 8); g.fill();
      }
      noise(g, 64, 128, 300, ['rgba(0,0,0,.18)', 'rgba(120,200,110,.15)'], 1);
    }),
    siding: () => canvasTex('siding', 32, 64, (g, w, h) => {
      g.fillStyle = '#fff3d6'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) { g.fillStyle = '#e8d6b2'; g.fillRect(0, y + 6, w, 2); g.fillStyle = '#fffaf0'; g.fillRect(0, y, w, 1); }
    }),
    wall: (style) => canvasTex('wall_' + style, 32, 96, (g, w, h) => {
      const S = {
        mint: ['#bff0cf', '#a6e3bb', 'stripe'], pink: ['#ffc2e2', '#ff9fd0', 'dots'], lilac: ['#d6c6ff', '#bba6f7', 'stars'],
        butter: ['#fff0a8', '#ffe073', 'check'], aqua: ['#bdf4f6', '#8fe7ec', 'tiles'],
      }[style];
      g.fillStyle = S[0]; g.fillRect(0, 0, w, h);
      g.fillStyle = S[1];
      if (S[2] === 'stripe') for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h);
      if (S[2] === 'dots') for (let y = 4; y < h; y += 10) for (let x = (y % 20 ? 4 : 9); x < w; x += 10) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
      if (S[2] === 'stars') { g.font = '9px sans-serif'; for (let y = 10; y < h * 0.7; y += 14) g.fillText('✦', (y * 7) % 22, y); }
      if (S[2] === 'check') for (let y = 0; y < 8; y += 4) for (let x = 0; x < w; x += 4) if ((x + y) % 8 === 0) g.fillRect(x, y, 4, 4);
      if (S[2] === 'tiles') { g.fillStyle = 'rgba(255,255,255,.7)'; for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) g.fillRect(x + 1, y + 1, 6, 6); }
      // zócalo (tercio inferior) con listones
      const zb = Math.floor(h * 0.68);
      g.fillStyle = '#fffaf0'; g.fillRect(0, zb, w, h - zb);
      g.fillStyle = 'rgba(0,0,0,.10)'; for (let x = 0; x < w; x += 6) g.fillRect(x, zb + 3, 1, h - zb - 4);
      g.fillStyle = '#e3d5bd'; g.fillRect(0, zb, w, 3); g.fillRect(0, h - 3, w, 3);
    }),
    rug: () => canvasTex('rug', 96, 64, (g, w, h) => {
      g.fillStyle = '#7b4fe0'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#9d78ff'; g.fillRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#2fd3d9'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
      g.font = 'bold 12px sans-serif'; g.fillStyle = '#ffe96b';
      for (let i = 0; i < 9; i++) g.fillText('★', 10 + ((i * 29) % (w - 20)), 16 + ((i * 17) % (h - 20)));
      g.fillStyle = '#ff8fd0'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(14 + ((i * 41) % (w - 20)), 12 + ((i * 23) % (h - 18)), 3, 0, 7); g.fill(); }
    }),
    // Manta crema con gatos negros y bandas de rombos naranjas (dibujo original)
    blanket: () => canvasTex('blanket2', 128, 128, (g) => {
      g.fillStyle = '#f4e6c8'; g.fillRect(0, 0, 128, 128);
      const cat = (x, y, s, flip) => {
        g.save(); g.translate(x, y); g.scale(flip ? -s : s, s); g.fillStyle = '#1d1716';
        g.beginPath(); g.ellipse(0, 0, 9, 4.5, 0, 0, 7); g.fill(); // cuerpo
        g.beginPath(); g.arc(9, -4, 3.6, 0, 7); g.fill(); // cabeza
        g.beginPath(); g.moveTo(7, -7); g.lineTo(8, -11); g.lineTo(10, -7); g.moveTo(10, -7); g.lineTo(12, -10.5); g.lineTo(12.5, -6); g.fill(); // orejas
        g.fillRect(-7, 2, 2, 6); g.fillRect(-2, 2, 2, 6); g.fillRect(3, 2, 2, 6); g.fillRect(6, 2, 2, 6); // patas
        g.lineWidth = 2; g.strokeStyle = '#1d1716'; g.beginPath(); g.moveTo(-9, -1); g.quadraticCurveTo(-15, -12, -10, -14); g.stroke(); // cola
        g.restore();
      };
      for (let row = 0; row < 4; row++) {
        const y = row * 32;
        g.fillStyle = '#e0772a'; for (let x = 0; x < 128; x += 8) { g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x + 4, y); g.lineTo(x + 8, y + 4); g.lineTo(x + 4, y + 8); g.fill(); }
        g.fillStyle = '#b8401f'; for (let x = 4; x < 128; x += 16) g.fillRect(x - 1, y + 3, 2, 2);
        for (let i = 0; i < 3; i++) cat(18 + i * 44 + (row % 2) * 20, y + 22, 1, (i + row) % 2);
        g.fillStyle = '#e88a2e'; g.beginPath(); g.arc(((row * 37) % 110) + 8, y + 26, 3.5, 0, 7); g.fill();
      }
      noise(g, 128, 128, 300, ['rgba(80,40,10,.10)', 'rgba(255,255,255,.12)'], 1);
    }),
    denim: () => canvasTex('denim', 64, 64, (g) => {
      g.fillStyle = '#6a88ad'; g.fillRect(0, 0, 64, 64);
      noise(g, 64, 64, 1400, ['#5d7aa0', '#7c99bd', '#8aa6c6', '#506d93', '#9db4cf'], 1);
      g.fillStyle = 'rgba(220,230,245,.18)'; for (let i = 0; i < 6; i++) g.fillRect(8 + i * 9, 20 + (i % 3) * 8, 3, 18); // desgaste
      g.fillStyle = 'rgba(30,40,70,.25)'; for (let y = 0; y < 64; y += 2) g.fillRect(0, y, 64, 1);
    }),
    cargo: () => canvasTex('cargo', 64, 64, (g) => {
      g.fillStyle = '#26232c'; g.fillRect(0, 0, 64, 64);
      noise(g, 64, 64, 700, ['#2f2b36', '#1e1c23', '#38333f'], 1);
      g.fillStyle = '#3c3745'; g.fillRect(36, 26, 18, 14); g.fillStyle = '#5ff6ff'; g.fillRect(36, 26, 18, 1);
    }),
    leather: () => canvasTex('leather', 64, 64, (g) => {
      g.fillStyle = '#25252b'; g.fillRect(0, 0, 64, 64);
      noise(g, 64, 64, 900, ['#2e2e35', '#1b1b20', '#3a3a44'], 2);
      g.strokeStyle = 'rgba(180,185,200,.35)'; g.lineWidth = 1;
      for (let i = 0; i < 14; i++) { g.beginPath(); const x = (i * 23) % 64, y = (i * 17) % 64; g.moveTo(x, y); g.quadraticCurveTo(x + 6, y + 3, x + 12, y - 2); g.stroke(); }
    }),
    puffer: () => canvasTex('puffer', 32, 32, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 32); gr.addColorStop(0, '#f4f6ff'); gr.addColorStop(0.5, '#b9c2dc'); gr.addColorStop(1, '#e3e8f7');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
      g.fillStyle = 'rgba(160,120,255,.25)'; g.fillRect(0, 10, 32, 4);
    }),
    tee: (kind) => canvasTex('tee_' + kind, 64, 64, (g) => {
      g.fillStyle = kind === 'star' ? '#1b1b22' : '#3a3a40'; g.fillRect(0, 0, 64, 64);
      noise(g, 64, 64, 300, ['rgba(255,255,255,.05)', 'rgba(0,0,0,.15)'], 1);
      // estampado en el frente (u≈0.25 en un cilindro → x≈16)
      if (kind === 'star') { g.fillStyle = '#5ff6ff'; g.font = 'bold 16px monospace'; g.fillText('✦', 9, 30); g.fillStyle = '#ff4fa8'; g.fillRect(6, 34, 20, 2); }
      else { g.fillStyle = '#e8e8e8'; g.fillRect(6, 14, 22, 24); g.fillStyle = '#3a3a40'; g.fillRect(9, 20, 6, 8); g.fillRect(18, 18, 7, 12); g.fillRect(10, 31, 14, 3); g.fillStyle = '#e8e8e8'; g.font = 'bold 6px monospace'; g.fillText('NOISE', 7, 12); }
    }),
    face: (skin, kind) => canvasTex('face_' + skin + kind, 128, 64, (g) => {
      g.fillStyle = skin; g.fillRect(0, 0, 128, 64);
      noise(g, 128, 64, 200, ['rgba(120,60,40,.06)', 'rgba(255,255,255,.05)'], 1);
      const cx = 32;
      g.fillStyle = 'rgba(150,80,60,.25)'; g.fillRect(cx - 1, 33, 2, 6); g.fillRect(cx - 2, 38, 4, 1); // nariz
      for (const s of [-1, 1]) {
        const ex = cx + s * 6;
        g.fillStyle = '#f6f0ea'; g.fillRect(ex - 2, 29, 4, 3);
        g.fillStyle = kind === 'buns' ? '#3b6f8a' : '#3a2a20'; g.fillRect(ex - 1, 29, 2, 3);
        g.fillStyle = '#1c1414'; g.fillRect(ex - 2, 28, 5, 1); // párpado
        g.fillStyle = kind === 'buns' ? '#b04a7a' : '#3b281c'; g.fillRect(ex - 3, 25, 6, 1); // ceja
        g.fillStyle = 'rgba(220,110,110,.25)'; g.fillRect(ex - 2 + s * 2, 36, 4, 2);
      }
      g.fillStyle = kind === 'buns' ? '#c4526e' : '#8a4a40'; g.fillRect(cx - 3, 43, 6, 1);
      g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(cx - 4, 45, 8, 1);
    }),
    // Escritorio de PC: fondo de escritorio original (atardecer naranja con iconos)
    desktop: () => canvasTex('desktop', 64, 48, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 48); gr.addColorStop(0, '#ffb347'); gr.addColorStop(0.6, '#e8661e'); gr.addColorStop(1, '#7a2d12');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 48);
      g.fillStyle = '#ffe39a'; g.beginPath(); g.arc(40, 24, 7, 0, 7); g.fill();
      g.fillStyle = '#5b2410'; for (let x = 0; x < 64; x += 5) g.fillRect(x, 30 + ((x * 7) % 6), 4, 18);
      for (let i = 0; i < 5; i++) { g.fillStyle = ['#fff', '#5ff6ff', '#b6f23d', '#ffef5f', '#ff8fd0'][i]; g.fillRect(3, 3 + i * 7, 5, 4); }
      g.fillStyle = '#c9c9d4'; g.fillRect(0, 44, 64, 4); g.fillStyle = '#3aa64a'; g.fillRect(0, 44, 9, 4);
    }),
    stickers: () => canvasTex('stickers', 64, 64, (g) => {
      g.fillStyle = '#111114'; g.fillRect(0, 0, 64, 64);
      const st = [['#ff3d5a', 'circle', 'X'], ['#b6f23d', 'rect', '99'], ['#ffffff', 'rect', 'NODO'], ['#ff4fa8', 'rect', 'LO-FI'], ['#ffef5f', 'circle', '★'], ['#5ff6ff', 'rect', 'VOLT'], ['#ffffff', 'circle', '☻'], ['#ff8a3d', 'rect', 'XOXO']];
      st.forEach(([c, sh, t], i) => {
        const x = 6 + (i % 3) * 20 + (i * 3) % 5, y = 6 + Math.floor(i / 3) * 20 + (i * 5) % 4;
        g.fillStyle = c;
        if (sh === 'circle') { g.beginPath(); g.arc(x + 6, y + 6, 6, 0, 7); g.fill(); } else g.fillRect(x, y, 16, 9);
        g.fillStyle = c === '#ffffff' || c === '#ffef5f' || c === '#b6f23d' || c === '#5ff6ff' ? '#111' : '#fff';
        g.font = 'bold 6px monospace'; g.fillText(t, x + 1, y + 7);
      });
    }),
    poster: (i) => canvasTex('poster' + i, 48, 64, (g) => {
      const P = [
        () => { g.fillStyle = '#0d0b1e'; g.fillRect(0, 0, 48, 64); for (let y = 36; y < 64; y += 4) { g.strokeStyle = '#ff4fa8'; g.beginPath(); g.moveTo(0, y); g.lineTo(48, y); g.stroke(); } for (let x = -24; x < 72; x += 8) { g.beginPath(); g.moveTo(24, 36); g.lineTo(x, 64); g.stroke(); } g.fillStyle = '#ffb347'; g.beginPath(); g.arc(24, 30, 12, Math.PI, 0); g.fill(); g.fillStyle = '#5ff6ff'; g.font = 'bold 8px monospace'; g.fillText('NODO 99', 6, 12); },
        () => { g.fillStyle = '#f2ece0'; g.fillRect(0, 0, 48, 64); g.fillStyle = '#111'; g.font = 'bold 13px Impact, sans-serif'; g.fillText('VOLTIO', 3, 16); g.fillStyle = '#e0332f'; g.beginPath(); g.moveTo(26, 22); g.lineTo(14, 42); g.lineTo(24, 42); g.lineTo(18, 60); g.lineTo(34, 36); g.lineTo(24, 36); g.fill(); },
        () => { g.fillStyle = '#1a1033'; g.fillRect(0, 0, 48, 64); g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(30, 22, 13, 0, 7); g.fill(); g.fillStyle = '#1a1033'; g.beginPath(); g.arc(36, 18, 11, 0, 7); g.fill(); g.fillStyle = '#000'; g.beginPath(); g.ellipse(18, 52, 9, 5, 0, 0, 7); g.fill(); g.beginPath(); g.arc(26, 46, 4, 0, 7); g.fill(); g.fillStyle = '#b6f23d'; g.font = '6px monospace'; g.fillText('lunes eterno', 4, 62); },
        () => { g.fillStyle = '#ff4fa8'; g.fillRect(0, 0, 48, 64); g.fillStyle = '#fff'; g.font = 'bold 10px monospace'; g.fillText('XOXO', 10, 14); g.strokeStyle = '#111'; g.lineWidth = 3; for (let r = 6; r < 22; r += 5) { g.beginPath(); g.arc(24, 38, r, 0, 7); g.stroke(); } },
      ];
      P[i % P.length]();
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, 0, 48, 2);
    }),
    screen: () => canvasTex('screen', 32, 32, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 32); gr.addColorStop(0, '#79f2ff'); gr.addColorStop(1, '#5b6cff');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
      g.fillStyle = 'rgba(255,255,255,.25)'; for (let y = 0; y < 32; y += 2) g.fillRect(0, y, 32, 1);
      g.fillStyle = '#ffe96b'; g.fillRect(10, 12, 12, 8);
    }),
    env: () => {
      const t = canvasTex('env', 64, 32, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, 32);
        gr.addColorStop(0, '#d8c6ff'); gr.addColorStop(0.45, '#ffffff'); gr.addColorStop(0.55, '#9ee8ee'); gr.addColorStop(1, '#5a6a8a');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 32);
      });
      t.mapping = T.EquirectangularReflectionMapping;
      return t;
    },
  };

  // ---------- materiales ----------
  M.mat = (color, o) => new T.MeshLambertMaterial(Object.assign({ color }, o || {}));
  M.chrome = (color) => new T.MeshPhongMaterial({ color: color || P.chrome, specular: 0xffffff, shininess: 90, envMap: M.tex.env(), reflectivity: 0.55, combine: T.MixOperation });
  M.gloss = (color, o) => new T.MeshPhongMaterial(Object.assign({ color, specular: 0x666666, shininess: 40 }, o || {}));
  M.glass = (color, opacity) => new T.MeshPhongMaterial({ color: color || 0x9ff3ff, transparent: true, opacity: opacity == null ? 0.35 : opacity, specular: 0xffffff, shininess: 100, depthWrite: false });

  // ---------- primitivas ----------
  function add(parent, geo, mat, x, y, z, shadow) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = shadow !== false; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const box = (p, w, h, d, mat, x, y, z, s) => add(p, new T.BoxGeometry(w, h, d), mat, x, y, z, s);
  const cyl = (p, rt, rb, h, mat, x, y, z, seg) => add(p, new T.CylinderGeometry(rt, rb, h, seg || 10), mat, x, y, z);
  const sph = (p, r, mat, x, y, z, ws, hs) => add(p, new T.SphereGeometry(r, ws || 10, hs || 8), mat, x, y, z);
  M.box = box; M.cyl = cyl; M.sph = sph;

  // ---------- muebles (frente hacia +z, centrados en su huella) ----------
  const B = {};
  B.bed = (g) => {
    const wood = M.mat(0xb5743f), legs = M.chrome();
    box(g, 1.9, 0.26, 1.88, wood, 0, 0.22, 0);
    for (const [x, z] of [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) cyl(g, 0.05, 0.05, 0.12, legs, x, 0.06, z, 8);
    box(g, 1.8, 0.18, 1.78, M.mat(0xfdfbf6), 0, 0.43, 0);
    const bl = M.tex.blanket();
    const blanket = box(g, 1.86, 0.08, 1.3, M.mat(0xffffff, { map: bl }), 0, 0.54, 0.27);
    box(g, 1.86, 0.3, 0.04, M.mat(0xffffff, { map: bl }), 0, 0.42, 0.93); // caída de la manta
    box(g, 1.84, 0.09, 0.12, M.mat(0xf4e6c8), 0, 0.55, -0.4);
    for (const x of [-0.45, 0.45]) box(g, 0.62, 0.13, 0.34, M.mat(0xfdfbf6), x, 0.58, -0.68);
    box(g, 2.0, 1.0, 0.1, M.mat(0x7a4a2a), 0, 0.6, -0.95);
    for (const x of [-0.6, 0, 0.6]) box(g, 0.5, 0.6, 0.02, M.mat(0x8f5a34), x, 0.72, -0.89);
    // gato de peluche sobre la cama
    const cat = M.mat(0x1d1716);
    sph(g, 0.11, cat, 0.55, 0.66, 0.3, 8, 6).scale.set(1.4, 0.8, 1);
    sph(g, 0.07, cat, 0.7, 0.72, 0.32, 8, 6);
    for (const s of [-1, 1]) cyl(g, 0, 0.025, 0.06, cat, 0.7 + s * 0.04, 0.8, 0.32, 4);
    box(g, 2.0, 0.45, 0.08, wood, 0, 0.35, 0.94);
  };
  B.sofa = (g) => {
    const body = M.mat(0xff6fbd), cushion = M.mat(0xffa3d6);
    box(g, 1.9, 0.32, 0.86, body, 0, 0.26, 0.02);
    box(g, 1.9, 0.62, 0.22, body, 0, 0.62, -0.33);
    for (const x of [-0.86, 0.86]) { box(g, 0.2, 0.5, 0.86, body, x, 0.5, 0.02); cyl(g, 0.1, 0.1, 0.86, body, x, 0.75, 0.02).rotation.x = Math.PI / 2; }
    for (const x of [-0.4, 0.4]) { box(g, 0.76, 0.12, 0.6, cushion, x, 0.47, 0.1); box(g, 0.7, 0.42, 0.12, cushion, x, 0.72, -0.18).rotation.x = -0.15; }
    for (const [x, z] of [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.38], [0.85, 0.38]]) cyl(g, 0.04, 0.03, 0.1, M.chrome(), x, 0.05, z, 8);
    box(g, 0.32, 0.3, 0.1, M.mat(P.lime), -0.55, 0.65, -0.05).rotation.z = 0.2;
  };
  B.chair = (g) => {
    const shell = M.gloss(0xffffff), pad = M.mat(P.lime);
    cyl(g, 0.22, 0.26, 0.04, M.chrome(), 0, 0.02, 0, 14);
    cyl(g, 0.04, 0.04, 0.36, M.chrome(), 0, 0.2, 0, 8);
    const s = sph(g, 0.36, shell, 0, 0.5, -0.02, 14, 10);
    s.scale.set(1, 0.85, 1);
    s.geometry = new T.SphereGeometry(0.36, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    s.rotation.x = -0.55;
    cyl(g, 0.27, 0.27, 0.08, pad, 0, 0.44, 0.04, 14);
  };
  B.table = (g) => {
    box(g, 1.8, 0.06, 0.86, M.gloss(0xffffff), 0, 0.74, 0);
    box(g, 1.84, 0.04, 0.9, M.gloss(P.turquoise), 0, 0.7, 0);
    for (const x of [-0.75, 0.75]) { cyl(g, 0.05, 0.05, 0.68, M.chrome(), x, 0.36, 0, 8); box(g, 0.08, 0.03, 0.7, M.chrome(), x, 0.02, 0); }
    cyl(g, 0.18, 0.12, 0.08, M.gloss(P.pink), -0.3, 0.81, 0, 12);
    for (const [x, c] of [[-0.35, 0xff8a3d], [-0.25, P.lime], [-0.3, 0xffe96b]]) sph(g, 0.06, M.mat(c), x, 0.87, (x + 0.3) * 0.8, 8, 6);
    box(g, 0.3, 0.01, 0.2, M.mat(0xffffff), 0.45, 0.78, 0.05);
  };
  B.stove = (g) => {
    box(g, 0.9, 0.86, 0.84, M.mat(0xfff3d6), 0, 0.43, 0);
    box(g, 0.92, 0.04, 0.86, M.mat(0x2b2140), 0, 0.88, 0);
    for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) { cyl(g, 0.13, 0.13, 0.02, M.mat(0x555066), x, 0.91, z, 12); cyl(g, 0.06, 0.06, 0.025, M.mat(0xff5a3d), x, 0.915, z, 10); }
    box(g, 0.66, 0.42, 0.02, M.mat(0x3a2f55), 0, 0.42, 0.42);
    box(g, 0.5, 0.2, 0.02, M.glass(0xffb070, 0.8), 0, 0.45, 0.432);
    cyl(g, 0.02, 0.02, 0.6, M.chrome(), 0, 0.7, 0.45, 8).rotation.z = Math.PI / 2;
    for (const x of [-0.3, -0.1, 0.1, 0.3]) cyl(g, 0.035, 0.035, 0.04, M.gloss(P.pink), x, 0.8, 0.43, 8).rotation.x = Math.PI / 2;
    box(g, 0.92, 0.32, 0.06, M.gloss(P.pink), 0, 1.04, -0.4);
    const pot = cyl(g, 0.12, 0.11, 0.14, M.chrome(), 0.2, 0.99, -0.18, 12);
    pot.name = 'pot';
  };
  B.fridge = (g) => {
    const body = M.gloss(0x9ff0cf);
    box(g, 0.84, 1.82, 0.78, body, 0, 0.93, -0.02);
    box(g, 0.8, 0.02, 0.02, M.mat(0x5aa68a), 0, 1.24, 0.38);
    cyl(g, 0.025, 0.025, 0.4, M.chrome(), 0.3, 1.5, 0.41, 8);
    cyl(g, 0.025, 0.025, 0.5, M.chrome(), 0.3, 0.8, 0.41, 8);
    for (const [x, y, c] of [[-0.2, 1.55, P.pink], [-0.05, 1.45, 0xffe96b], [-0.25, 1.0, P.violet], [-0.1, 0.9, P.turquoise]]) box(g, 0.09, 0.09, 0.03, M.mat(c), x, y, 0.39);
    box(g, 0.18, 0.22, 0.01, M.mat(0xffffff), -0.15, 0.6, 0.39);
  };
  B.sink = (g) => {
    const por = M.gloss(0xffffff);
    cyl(g, 0.12, 0.18, 0.7, por, 0, 0.35, -0.12, 12);
    const basin = cyl(g, 0.34, 0.24, 0.16, por, 0, 0.78, -0.08, 16);
    cyl(g, 0.28, 0.28, 0.02, M.mat(0x9fe9ee), 0, 0.86, -0.08, 16);
    cyl(g, 0.025, 0.025, 0.22, M.chrome(), 0, 0.96, -0.36, 8);
    cyl(g, 0.02, 0.02, 0.16, M.chrome(), 0, 1.06, -0.29, 8).rotation.x = Math.PI / 2;
    box(g, 0.6, 0.7, 0.04, M.chrome(0xe6f3ff), 0, 1.55, -0.45);
    box(g, 0.66, 0.76, 0.03, M.gloss(P.pink), 0, 1.55, -0.47);
    sph(g, 0.05, M.gloss(P.lime), 0.24, 0.9, -0.3, 8, 6);
  };
  B.shower = (g) => {
    box(g, 0.96, 0.1, 0.96, M.gloss(0xffffff), 0, 0.05, 0);
    box(g, 0.94, 2.1, 0.04, M.mat(0xbdf4f6, { map: M.tex.tile() }), 0, 1.1, -0.46);
    for (const x of [-0.47, 0.47]) { box(g, 0.03, 2.0, 0.96, M.glass(), x, 1.1, 0, false); cyl(g, 0.02, 0.02, 2.0, M.chrome(), x, 1.1, 0.47, 6); }
    const door = box(g, 0.9, 1.8, 0.03, M.glass(0xffc6ea, 0.28), 0, 1.0, 0.47, false); door.name = 'door';
    box(g, 0.98, 0.04, 0.98, M.chrome(), 0, 2.12, 0);
    cyl(g, 0.12, 0.08, 0.04, M.chrome(), 0, 1.95, -0.32, 12);
    cyl(g, 0.015, 0.015, 0.2, M.chrome(), 0, 2.03, -0.4, 6);
    const water = cyl(g, 0.11, 0.2, 1.8, M.glass(0xbff6ff, 0.0), 0, 1.0, -0.28, 10);
    water.name = 'water'; water.castShadow = false;
  };
  B.tv = (g) => {
    box(g, 0.9, 0.42, 0.56, M.gloss(P.violet), 0, 0.21, -0.05);
    box(g, 0.86, 0.02, 0.5, M.chrome(), 0, 0.43, -0.05);
    const shell = sph(g, 0.4, M.glass(0x4fb8ff, 0.75), 0, 0.78, -0.08, 14, 10);
    shell.scale.set(1, 0.85, 0.85);
    const scr = box(g, 0.5, 0.38, 0.02, M.mat(0xffffff, { map: M.tex.screen(), emissive: 0x2a3a88 }), 0, 0.8, 0.24, false);
    scr.name = 'screen';
    box(g, 0.58, 0.46, 0.04, M.mat(0xeef3ff), 0, 0.8, 0.22);
    sph(g, 0.03, M.mat(P.lime, { emissive: 0x335500 }), 0.25, 0.54, 0.22, 6, 4);
  };
  B.arcade = (g) => {
    const side = M.gloss(P.violet), front = M.gloss(0xff6fbd);
    box(g, 0.08, 1.7, 0.7, side, -0.38, 0.85, -0.05);
    box(g, 0.08, 1.7, 0.7, side, 0.38, 0.85, -0.05);
    box(g, 0.7, 0.9, 0.6, front, 0, 0.45, -0.08);
    const panel = box(g, 0.72, 0.08, 0.36, M.mat(0x2b2140), 0, 0.98, 0.14); panel.rotation.x = 0.35;
    cyl(g, 0.015, 0.015, 0.12, M.chrome(), -0.15, 1.08, 0.15, 6);
    sph(g, 0.045, M.gloss(0xff3d5a), -0.15, 1.15, 0.15, 8, 6);
    for (const [x, c] of [[0.05, 0xffe96b], [0.15, P.turquoise], [0.25, P.lime]]) cyl(g, 0.035, 0.035, 0.03, M.gloss(c), x, 1.05, 0.15, 8);
    box(g, 0.6, 0.5, 0.06, M.mat(0x111122), 0, 1.38, -0.12).rotation.x = -0.1;
    const scr = box(g, 0.5, 0.4, 0.02, M.mat(0xffffff, { map: M.tex.screen(), emissive: 0x332266 }), 0, 1.38, -0.08, false); scr.rotation.x = -0.1; scr.name = 'screen';
    box(g, 0.7, 0.18, 0.5, M.mat(0xffe96b, { emissive: 0x554400 }), 0, 1.78, -0.12);
    for (let i = 0; i < 5; i++) sph(g, 0.03, M.mat(0xffffff, { emissive: 0x888888 }), -0.28 + i * 0.14, 1.78, 0.14, 6, 4);
  };
  B.stereo = (g) => {
    box(g, 0.7, 0.5, 0.5, M.mat(P.lime), 0, 0.25, 0);
    box(g, 0.8, 0.42, 0.3, M.chrome(0xc9d3e6), 0, 0.72, 0);
    for (const x of [-0.24, 0.24]) {
      cyl(g, 0.15, 0.15, 0.04, M.mat(0x2b2140), x, 0.72, 0.16, 14).rotation.x = Math.PI / 2;
      const cone = cyl(g, 0.09, 0.09, 0.05, M.gloss(P.violet), x, 0.72, 0.17, 12); cone.rotation.x = Math.PI / 2; cone.name = 'speaker';
    }
    box(g, 0.16, 0.08, 0.02, M.mat(0x79f2ff, { emissive: 0x1a6070 }), 0, 0.8, 0.16);
    const handle = cyl(g, 0.02, 0.02, 0.6, M.chrome(), 0, 0.98, 0, 6); handle.rotation.z = Math.PI / 2;
  };
  // Escritorio con monitor CRT, torres de CD, taza, teléfono inalámbrico y silla de oficina (2×1)
  B.pc = (g) => {
    const wood = M.mat(0x9a6234), dark = M.mat(0x6e4224), plastic = M.mat(0x2c2b31), beige = M.mat(0xd9d2c0);
    box(g, 1.9, 0.06, 0.78, wood, 0, 0.74, -0.08);
    box(g, 0.45, 0.72, 0.74, dark, 0.7, 0.36, -0.08);
    for (const y of [0.2, 0.45]) box(g, 0.4, 0.02, 0.02, M.chrome(), 0.7, y + 0.1, 0.3);
    box(g, 0.06, 0.72, 0.7, dark, -0.9, 0.36, -0.08);
    box(g, 0.36, 0.42, 0.4, beige, -0.62, 0.22, -0.1); // torre del PC
    // estante superior y torres de CD
    box(g, 1.9, 0.04, 0.3, wood, 0, 1.52, -0.33);
    const cds = [0xd63a3a, 0x3a8ad6, 0xe8e8e8, 0x8a5cff, 0xffb347, 0x2fd3d9, 0x1e1e24, 0xb6f23d, 0xff5fb8];
    for (const sx of [-0.82, 0.82]) {
      box(g, 0.24, 0.76, 0.28, wood, sx, 1.14, -0.33);
      for (let i = 0; i < 15; i++) box(g, 0.2, 0.035, 0.24, M.mat(cds[(i * 4 + (sx > 0 ? 3 : 0)) % cds.length]), sx, 0.8 + i * 0.047, -0.31, false);
    }
    // monitor CRT
    box(g, 0.56, 0.46, 0.42, plastic, 0, 1.02, -0.2);
    box(g, 0.42, 0.34, 0.24, plastic, 0, 1.0, -0.48);
    const scr = box(g, 0.46, 0.34, 0.02, M.mat(0xffffff, { map: M.tex.desktop(), emissive: 0x553311 }), 0, 1.04, 0.015, false); scr.name = 'screen';
    box(g, 0.16, 0.03, 0.14, plastic, 0, 0.78, -0.15);
    for (const x of [-0.05, 0, 0.05]) box(g, 0.025, 0.012, 0.005, M.mat(0x777777), x, 0.83, 0.02, false);
    box(g, 0.5, 0.025, 0.16, plastic, -0.05, 0.785, 0.17); // teclado
    box(g, 0.07, 0.02, 0.1, plastic, 0.3, 0.785, 0.17); // ratón
    cyl(g, 0.04, 0.04, 0.09, M.mat(0xf3efe2), 0.45, 0.815, 0.05, 10); // taza
    box(g, 0.06, 0.16, 0.05, M.mat(0x2a6bd6), -0.5, 0.85, -0.05); // teléfono inalámbrico
    box(g, 0.14, 0.03, 0.12, M.mat(0x1a1a20), -0.5, 0.785, -0.05);
    // planta en el estante
    cyl(g, 0.07, 0.05, 0.12, M.mat(0xb0522c), -0.35, 1.6, -0.33, 8);
    for (let i = 0; i < 4; i++) sph(g, 0.06, M.mat(0x4f9a46), -0.35 + Math.cos(i * 1.6) * 0.05, 1.72 + (i % 2) * 0.05, -0.33 + Math.sin(i * 1.6) * 0.05, 6, 4).scale.set(0.8, 1.5, 0.8);
    // silla de oficina azul (sobresale hacia el punto de uso)
    const blue = M.mat(0x22307a);
    box(g, 0.48, 0.08, 0.46, blue, 0, 0.44, 0.62);
    box(g, 0.46, 0.5, 0.07, blue, 0, 0.75, 0.86).rotation.x = -0.12;
    cyl(g, 0.03, 0.03, 0.34, plastic, 0, 0.24, 0.62, 6);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; box(g, 0.04, 0.03, 0.26, plastic, Math.sin(a) * 0.11, 0.05, 0.62 + Math.cos(a) * 0.11).rotation.y = a; }
  };
  // Maletín de gira con ruedas, aristas de aluminio y pegatinas
  B.flightcase = (g) => {
    const st = M.tex.stickers();
    box(g, 0.62, 0.62, 0.56, M.mat(0xffffff, { map: st }), 0, 0.37, 0);
    const al = M.chrome(0xc4c8d2);
    for (const [x, z] of [[-0.31, -0.28], [0.31, -0.28], [-0.31, 0.28], [0.31, 0.28]]) box(g, 0.04, 0.64, 0.04, al, x, 0.37, z);
    for (const y of [0.06, 0.68]) { box(g, 0.66, 0.04, 0.04, al, 0, y, 0.28); box(g, 0.66, 0.04, 0.04, al, 0, y, -0.28); box(g, 0.04, 0.04, 0.6, al, 0.31, y, 0); box(g, 0.04, 0.04, 0.6, al, -0.31, y, 0); }
    box(g, 0.05, 0.6, 0.02, al, 0, 0.37, 0.29);
    for (const y of [0.22, 0.52]) box(g, 0.1, 0.08, 0.03, al, 0, y, 0.3);
    for (const [x, z] of [[-0.24, -0.2], [0.24, -0.2], [-0.24, 0.2], [0.24, 0.2]]) cyl(g, 0.035, 0.035, 0.03, M.mat(0x111111), x, 0.03, z, 8).rotation.z = Math.PI / 2;
    for (const x of [-0.1, 0.1]) cyl(g, 0.015, 0.015, 0.55, M.mat(0x111111), x, 0.95, -0.22, 6);
    box(g, 0.26, 0.04, 0.05, M.mat(0x111111), 0, 1.23, -0.22);
  };
  B.bookshelf = (g) => {
    const wood = M.mat(0xd39a5c), dark = M.mat(0x8a5530);
    box(g, 0.9, 1.7, 0.06, dark, 0, 0.85, -0.38);
    for (const x of [-0.43, 0.43]) box(g, 0.05, 1.7, 0.4, wood, x, 0.85, -0.2);
    const cols = [P.pink, P.turquoise, P.lime, P.violet, 0xffe96b, 0xff8a3d, 0xffffff];
    for (let s = 0; s < 4; s++) {
      box(g, 0.86, 0.04, 0.4, wood, 0, 0.05 + s * 0.42, -0.2);
      let x = -0.38;
      for (let i = 0; x < 0.32; i++) {
        const w = 0.05 + ((i * 7 + s * 3) % 4) * 0.015, h = 0.26 + ((i * 5 + s) % 3) * 0.04;
        box(g, w, h, 0.28, M.mat(cols[(i + s * 2) % cols.length]), x + w / 2, 0.07 + s * 0.42 + h / 2, -0.2, false);
        x += w + 0.01;
      }
    }
    box(g, 0.9, 0.04, 0.4, wood, 0, 1.69, -0.2);
    sph(g, 0.08, M.chrome(), 0.25, 1.79, -0.2, 10, 8);
  };
  B.plant = (g) => {
    cyl(g, 0.2, 0.15, 0.36, M.gloss(0xff8fb1), 0, 0.18, 0, 12);
    cyl(g, 0.21, 0.21, 0.04, M.gloss(P.lime), 0, 0.36, 0, 12);
    cyl(g, 0.18, 0.18, 0.02, M.mat(0x5a3a22), 0, 0.37, 0, 12);
    const leaf = M.mat(0x3fae4a), leaf2 = M.mat(0x62c955);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, r = 0.14 + (i % 2) * 0.05;
      const l = sph(g, 0.16, i % 2 ? leaf : leaf2, Math.cos(a) * r, 0.62 + (i % 3) * 0.12, Math.sin(a) * r, 8, 6);
      l.scale.set(0.8, 1.2, 0.8);
    }
    sph(g, 0.17, leaf2, 0, 0.95, 0, 8, 6);
    sph(g, 0.06, M.mat(P.pink), 0.1, 1.08, 0.08, 8, 6);
  };
  B.lavalamp = (g) => {
    box(g, 0.5, 0.5, 0.5, M.gloss(P.turquoise), 0, 0.25, 0);
    cyl(g, 0.12, 0.16, 0.14, M.chrome(), 0, 0.57, 0, 12);
    const glass = cyl(g, 0.07, 0.12, 0.42, M.glass(0xffd06b, 0.55), 0, 0.85, 0, 12);
    glass.castShadow = false;
    const blobMat = M.mat(0xff4fa8, { emissive: 0xaa2266 });
    for (let i = 0; i < 3; i++) { const b = sph(g, 0.045, blobMat, 0, 0.72 + i * 0.12, 0, 8, 6); b.name = 'blob'; b.userData.i = i; }
    cyl(g, 0.04, 0.08, 0.08, M.chrome(), 0, 1.1, 0, 10);
  };
  B.rug = (g) => {
    const t = M.tex.rug();
    const m = box(g, 2.9, 0.02, 1.9, M.mat(0xffffff, { map: t }), 0, 0.012, 0, false);
    m.receiveShadow = true;
  };

  /* ---------- modelos externos opcionales (GLB) ----------
     assets/models/manifest.json: { "sofa": { "file": "sofa.glb", "rotY": 180 }, ... }
     Cada modelo se escala para caber en la huella del objeto (size), se centra y se apoya en y = 0. */
  M.glb = {};
  M.loadPack = async function (base, onDone) {
    if (!T.GLTFLoader) return 0;
    let manifest;
    const pack = G.CB_MODEL_PACK; // modelos empaquetados en JS (hostings que no sirven .glb)
    if (pack) manifest = pack.manifest;
    else { try { const r = await fetch(base + 'manifest.json', { cache: 'no-store' }); if (!r.ok) return 0; manifest = await r.json(); } catch (_) { return 0; } }
    const b64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
    const loader = new T.GLTFLoader();
    let n = 0;
    await Promise.all(Object.entries(manifest).map(([defId, m]) => new Promise((res) => {
      const def = CB.CATALOG_BY_ID[defId];
      if (!def) return res();
      const done = (gltf) => {
        const obj = gltf.scene;
        obj.rotation.y = ((m.rotY || 0) * Math.PI) / 180;
        const wrap = new T.Group(); wrap.add(obj);
        const box = new T.Box3().setFromObject(wrap), size = box.getSize(new T.Vector3());
        const fit = Math.min((def.size[0] * 0.96) / size.x, (def.size[1] * 0.96) / size.z);
        const s = (m.unit ? Math.min(m.unit, fit) : fit) * (m.scale || 1); // unit: metros por unidad del modelo (escala real)
        obj.scale.multiplyScalar(s);
        const b2 = new T.Box3().setFromObject(wrap), c = b2.getCenter(new T.Vector3());
        obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= b2.min.y;
        wrap.traverse((x) => { if (x.isMesh) { x.castShadow = x.receiveShadow = true; } });
        M.glb[defId] = wrap; n++; res();
      };
      if (pack && pack.files[m.file]) loader.parse(b64(pack.files[m.file]), '', done, () => res());
      else loader.load(base + m.file, done, undefined, () => res());
    })));
    if (n && onDone) onDone(n);
    return n;
  };

  /** Construye el modelo de un objeto del catálogo (GLB si está cargado; si no, el procedural). */
  M.furniture = function (defId) {
    if (M.glb[defId]) { const g = M.glb[defId].clone(true); g.userData.defId = defId; return g; }
    const g = new T.Group();
    (B[defId] || ((x) => box(x, 0.8, 0.8, 0.8, M.mat(0xff00ff), 0, 0.4, 0)))(g);
    g.userData.defId = defId;
    return g;
  };

  // ---------- personajes (estilo urbano lo-fi: ~1,72 m, cara pintada en textura pequeña) ----------
  M.character = function (look) {
    const root = new T.Group();
    const body = new T.Group(); root.add(body);
    const tex = (t) => { const c = t.clone(); c.needsUpdate = true; return c; };
    const skin = M.mat(look.skin);
    const pantsMat = M.mat(0xffffff, { map: look.pants === 'denim' ? M.tex.denim() : M.tex.cargo() });
    const jacketMat = look.jacketMat === 'leather'
      ? new T.MeshPhongMaterial({ color: 0xffffff, map: M.tex.leather(), specular: 0x555566, shininess: 35, side: T.DoubleSide })
      : new T.MeshPhongMaterial({ color: 0xffffff, map: M.tex.puffer(), specular: 0xffffff, shininess: 70, envMap: M.tex.env(), reflectivity: 0.35, combine: T.MixOperation });
    const teeMat = M.mat(0xffffff, { map: M.tex.tee(look.teePrint) });
    const shoeMat = M.mat(look.shoes), sole = M.mat(look.sole || 0xffffff), hair = M.mat(look.hair);
    const parts = { root, body };
    // piernas: pantalón ancho que se ensancha abajo, zapatillas gruesas de suela blanca
    for (const side of [-1, 1]) {
      const hip = new T.Group(); hip.position.set(side * 0.1, 0.84, 0); body.add(hip);
      cyl(hip, 0.085, 0.105, 0.74, pantsMat, 0, -0.38, 0, 16);
      const shoe = new T.Group(); shoe.position.set(0, -0.78, 0.035); hip.add(shoe);
      box(shoe, 0.15, 0.09, 0.28, shoeMat, 0, 0.02, 0);
      box(shoe, 0.16, 0.045, 0.3, sole, 0, -0.045, 0.005);
      box(shoe, 0.005, 0.03, 0.14, sole, side * 0.077, 0.02, 0.0); // franja lateral
      box(shoe, 0.1, 0.02, 0.08, sole, 0, 0.07, 0.06); // cordones
      parts[side < 0 ? 'legL' : 'legR'] = hip;
    }
    box(body, 0.34, 0.16, 0.22, pantsMat, 0, 0.86, 0);
    const torso = cyl(body, 0.16, 0.155, 0.52, teeMat, 0, 1.15, 0, 16);
    torso.rotation.y = -Math.PI / 2; // estampado hacia el frente
    parts.torso = torso;
    if (look.jacketMat === 'leather') {
      // chaqueta abierta: cilindro con hueco delante + solapas
      const jk = new T.Mesh(new T.CylinderGeometry(0.19, 0.2, 0.55, 14, 1, true, 0.45, Math.PI * 2 - 0.9), jacketMat);
      jk.position.y = 1.13; jk.castShadow = true; body.add(jk);
      for (const s of [-1, 1]) { const lap = box(body, 0.07, 0.22, 0.02, jacketMat, s * 0.1, 1.3, 0.17); lap.rotation.z = s * 0.25; }
      box(body, 0.4, 0.05, 0.22, jacketMat, 0, 1.41, -0.02);
    } else {
      for (let i = 0; i < 4; i++) {
        const r = new T.Mesh(new T.TorusGeometry(0.17, 0.05, 6, 14), jacketMat);
        r.rotation.x = Math.PI / 2; r.position.y = 0.97 + i * 0.13; r.castShadow = true; body.add(r);
      }
      box(body, 0.02, 0.44, 0.02, M.chrome(), 0, 1.15, 0.215); // cremallera
    }
    // brazos con mangas de la chaqueta
    for (const side of [-1, 1]) {
      const sh = new T.Group(); sh.position.set(side * 0.235, 1.36, 0); body.add(sh);
      if (look.jacketMat === 'leather') cyl(sh, 0.07, 0.075, 0.52, jacketMat, 0, -0.26, 0, 16);
      else for (let i = 0; i < 3; i++) sph(sh, 0.08, jacketMat, 0, -0.08 - i * 0.16, 0, 20, 14).scale.set(1, 1.2, 1);
      sph(sh, 0.048, skin, 0, -0.56, 0.01, 20, 14).scale.set(1, 1.3, 0.8);
      parts[side < 0 ? 'armL' : 'armR'] = sh;
    }
    if (look.accent) { const ring = cyl(parts.armL, 0.012, 0.012, 0.01, M.chrome(), 0.02, -0.6, 0.03, 6); ring.rotation.z = Math.PI / 2; }
    // cuello, cabeza con cara pintada, pelo
    const neck = new T.Group(); neck.position.set(0, 1.43, 0); body.add(neck); parts.head = neck;
    cyl(neck, 0.05, 0.055, 0.1, skin, 0, 0.03, 0, 16);
    const chain = new T.Mesh(new T.TorusGeometry(0.06, 0.006, 4, 12), M.chrome()); chain.rotation.x = Math.PI / 2 - 0.3; chain.position.set(0, 0.0, 0.01); neck.add(chain);
    const head = sph(neck, 0.125, M.mat(0xffffff, { map: M.tex.face(look.skin, look.hairStyle) }), 0, 0.17, 0, 20, 14);
    head.scale.set(0.92, 1.1, 1);
    for (const s of [-1, 1]) sph(neck, 0.025, skin, s * 0.112, 0.16, -0.01, 6, 4).scale.set(0.5, 1, 1); // orejas
    const mouth = box(neck, 0.035, 0.008, 0.01, M.mat(0x6a2a2a), 0, 0.105, 0.12); parts.mouth = mouth;
    const cap = sph(neck, 0.135, hair, 0, 0.2, -0.01, 20, 14);
    cap.geometry = new T.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42);
    cap.scale.set(0.95, 1.05, 1.05);
    cap.rotation.x = -0.35; // deja ver la frente; el pelo cae hacia la nuca
    const back = sph(neck, 0.13, hair, 0, 0.17, -0.035, 20, 14); back.scale.set(0.95, 1.05, 0.9);
    if (look.hairStyle === 'buns') {
      for (const s of [-1, 1]) sph(neck, 0.065, hair, s * 0.09, 0.33, -0.02, 20, 14);
      box(neck, 0.2, 0.04, 0.04, hair, 0, 0.29, 0.1).rotation.x = 0.6; // flequillo
      for (const s of [-1, 1]) { box(neck, 0.03, 0.16, 0.03, hair, s * 0.105, 0.12, 0.05); box(neck, 0.03, 0.012, 0.015, M.mat(look.accent, { emissive: 0x224444 }), s * 0.07, 0.29, 0.11); }
    } else {
      const tips = M.mat(look.hairTips || 0xc9a46a);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2, r = 0.1 + (i % 3) * 0.015;
        const t = box(neck, 0.06, 0.05, 0.06, i % 3 ? hair : tips, Math.sin(a) * r, 0.27 + (i % 4) * 0.012, Math.cos(a) * r * 0.9 - 0.01);
        t.rotation.set(Math.cos(a) * 0.6, a, Math.sin(a) * 0.6);
      }
      for (let i = 0; i < 4; i++) box(neck, 0.045, 0.06, 0.03, i % 2 ? tips : hair, -0.06 + i * 0.04, 0.27, 0.1).rotation.x = 0.7; // mechones sobre la frente
    }
    // sombra redonda (estilo consola)
    const blob = new T.Mesh(new T.CircleGeometry(0.3, 16), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.015; root.add(blob); parts.blob = blob;
    const prop = box(parts.armR, 0.14, 0.19, 0.035, M.mat(0x8a5cff), 0, -0.58, 0.08, false); prop.visible = false; parts.prop = prop;
    root.traverse((o) => { if (o.isMesh && o !== blob) o.castShadow = true; });
    return parts;
  };

  // ---------- burbuja de estado sobre la cabeza ----------
  M.bubbleTexture = function (icon, ring) {
    const key = 'bubble_' + icon + '_' + ring;
    return canvasTex(key, 64, 64, (g) => {
      const gr = g.createRadialGradient(26, 22, 4, 32, 32, 30);
      gr.addColorStop(0, '#2a1f4a'); gr.addColorStop(1, '#0a0716');
      g.fillStyle = gr; g.beginPath(); g.arc(32, 30, 26, 0, 7); g.fill();
      g.strokeStyle = ring || '#5ff6ff'; g.lineWidth = 4; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(22, 18, 8, 4, -0.6, 0, 7); g.fill();
      g.font = '28px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(icon, 32, 32);
    });
  };
  M.starTexture = () => canvasTex('star', 32, 32, (g) => {
    g.fillStyle = '#fff'; g.font = '28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✦', 16, 17);
  });

  // ---------- exterior: árbol de celda bloqueada ----------
  /** Pino como sprite (estilo isométrico de finales de los 90) con sombra redonda. */
  M.pine = function (h) {
    const g = new T.Group(), hh = h || 2.6;
    const s = new T.Sprite(new T.SpriteMaterial({ map: M.tex.pine(), transparent: true, alphaTest: 0.5 }));
    s.scale.set(hh * 0.55, hh, 1); s.position.y = hh / 2; s.center.set(0.5, 0.5);
    g.add(s);
    const sh = new T.Mesh(new T.CircleGeometry(hh * 0.22, 12), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(0.25, 0.02, 0.2); sh.scale.set(1.4, 1, 1); g.add(sh);
    return g;
  };
  M.hedge = function (len) {
    const g = new T.Group();
    const m = M.mat(0x3b7a35, { map: M.tex.grass() });
    box(g, len || 1, 0.7, 0.6, m, 0, 0.35, 0);
    box(g, (len || 1) - 0.05, 0.08, 0.55, M.mat(0x58a04a), 0, 0.72, 0, false);
    return g;
  };
  M.tree = function () {
    const g = new T.Group();
    cyl(g, 0.1, 0.14, 0.9, M.mat(0x8a5530), 0, 0.45, 0, 8);
    const leaf = M.mat(0x3f9a46), leaf2 = M.mat(0x58b84f);
    sph(g, 0.55, leaf, 0, 1.25, 0, 10, 8);
    sph(g, 0.4, leaf2, 0.25, 1.55, 0.1, 10, 8);
    sph(g, 0.38, leaf2, -0.25, 1.45, -0.1, 10, 8);
    return g;
  };
  M.bush = function (flower) {
    const g = new T.Group();
    sph(g, 0.3, M.mat(0x4fa84a), 0, 0.22, 0, 8, 6).scale.set(1.3, 0.8, 1);
    if (flower) for (let i = 0; i < 4; i++) sph(g, 0.06, M.mat(flower), Math.cos(i * 1.6) * 0.25, 0.38, Math.sin(i * 1.6) * 0.15, 6, 4);
    return g;
  };
})(typeof window !== 'undefined' ? window : globalThis);
