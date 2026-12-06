/* Datos del juego: configuración, necesidades, acciones, rasgos, catálogo y hogar inicial.
   Todo lo que cambia el comportamiento está aquí, no en el código de reglas. */
(function (G) {
  const CB = (G.CB = G.CB || {});

  CB.CONFIG = {
    // Cuadrícula lógica: origen en la esquina noroeste (celda 0,0). +x = este, +z = sur. 1 celda = 1 m.
    grid: { w: 32, d: 26 }, // lote por defecto (ampliable hasta lotMax)
    lotMax: { w: 48, d: 40 },
    lotCostPerCell: 2,
    wallHeight: 2.4,
    room: { minW: 2, minD: 2, costPerCell: 10 },
    door: { cost: 60 },
    window: { cost: 45 },
    sellRate: 0.7, // al vender se devuelve el 70 %; lo comprado en la misma sesión de construcción se devuelve al 100 %
    startFunds: 3200,
    // Minutos de juego por segundo real para cada velocidad (0 = pausa)
    speeds: [0, 2, 5, 12],
    // Pesos de autonomía (ver README: fórmula de selección)
    autonomy: {
      interval: 10, // cada cuántos minutos de juego evalúa un personaje libre
      minScore: 0.05, // por debajo de esto el personaje se queda en estado neutral
      distanceWeight: 0.01, // penalización por celda de recorrido
      urgentMult: 1.5, // multiplicador de urgencia si la necesidad está bajo su umbral
      calmMult: 0.5, // multiplicador si está por encima del umbral
      critical: 8, // nivel crítico: interrumpe acciones que no ayudan
      commitMinutes: 20, // compromiso mínimo: no se re-evalúa hasta pasado este tiempo
      wanderChance: 0.35,
    },
  };

  CB.NEED_KEYS = ['hunger', 'energy', 'hygiene', 'fun', 'social'];
  CB.NEEDS = {
    hunger: { label: 'Hambre', icon: '🍔', decay: 0.1, threshold: 45, low: 'Bajo 15: −ánimo fuerte. Crítico: abandona lo que hace para comer.', color: '#ff8a3d' },
    energy: { label: 'Energía', icon: '⚡', decay: 0.07, threshold: 35, low: 'A 0 se queda dormido en el suelo.', color: '#ffd23d' },
    hygiene: { label: 'Higiene', icon: '🧼', decay: 0.06, threshold: 40, low: 'Bajo 20: las charlas rinden menos para los demás.', color: '#3dd6f5' },
    fun: { label: 'Diversión', icon: '🎮', decay: 0.09, threshold: 40, low: 'Bajo 15: aburrimiento (−ánimo).', color: '#ff5fb8' },
    social: { label: 'Social', icon: '💬', decay: 0.07, threshold: 40, low: 'Bajo 15: soledad (−ánimo).', color: '#a46bff' },
  };

  // Acciones: efectos por minuto de juego. posture opcional sobreescribe la del objeto.
  CB.ACTIONS = {
    sleep: { label: 'Dormir', icon: '💤', duration: 480, effects: { energy: 0.3 }, endWhenFull: true, anim: 'sleep', desc: 'Recupera mucha energía. Termina al llenarse.' },
    nap: { label: 'Siesta', icon: '😴', duration: 60, effects: { energy: 0.35 }, posture: 'lie', anim: 'sleep', desc: 'Una hora de descanso rápido.' },
    rest: { label: 'Descansar', icon: '🛋️', duration: 30, effects: { energy: 0.15, fun: 0.08 }, anim: 'sit', desc: 'Sentarse un rato.' },
    tv: { label: 'Ver la tele', icon: '📺', duration: 60, effects: { fun: 1.0, energy: -0.02 }, requires: { objectInRoom: 'tv' }, anim: 'watch', desc: 'Diversión tranquila. Desde el sofá necesita una tele en la habitación.' },
    cook: { label: 'Cocinar y comer', icon: '🍳', duration: 35, effects: { hunger: 2.0 }, endWhenFull: true, anim: 'cook', moodlet: { key: 'homemeal', label: 'Comida casera', value: 6, hours: 3 }, desc: 'Llena mucho el hambre.' },
    snack: { label: 'Picar algo', icon: '🥪', duration: 10, effects: { hunger: 1.8 }, anim: 'eat', desc: 'Tentempié rápido de la nevera.' },
    shower: { label: 'Ducharse', icon: '🚿', duration: 18, effects: { hygiene: 5.5 }, endWhenFull: true, anim: 'shower', moodlet: { key: 'fresh', label: 'Recién duchado', value: 8, hours: 3 }, desc: 'Higiene al máximo.' },
    wash: { label: 'Lavarse', icon: '🧼', duration: 6, effects: { hygiene: 2.5 }, anim: 'wash', desc: 'Manos y cara: un poco de higiene.' },
    arcade: { label: 'Jugar videojuego', icon: '🕹️', duration: 45, effects: { fun: 1.6, energy: -0.05 }, anim: 'play', desc: 'Mucha diversión, cansa un poco.' },
    dance: { label: 'Bailar', icon: '🎵', duration: 30, effects: { fun: 1.5, energy: -0.12, social: 0.2 }, anim: 'dance', desc: 'Diversión activa; gasta energía.' },
    read: { label: 'Leer', icon: '📚', duration: 40, effects: { fun: 0.9 }, anim: 'read', desc: 'Diversión suave.' },
    cards: { label: 'Hacer un solitario', icon: '🃏', duration: 30, effects: { fun: 0.7 }, anim: 'cards', desc: 'Diversión suave en la mesa.' },
    water: { label: 'Regar la planta', icon: '💧', duration: 5, effects: { fun: 0.8 }, anim: 'wash', desc: 'Un momento agradable.' },
    admire: { label: 'Mirar la lámpara', icon: '✨', duration: 8, effects: { fun: 0.9 }, anim: 'watch', desc: 'Hipnótica. Un poco de diversión.' },
    stretch: { label: 'Estirarse', icon: '🧘', duration: 20, effects: { energy: 0.2, fun: 0.4 }, anim: 'sleep', desc: 'Tumbarse en la alfombra.' },
    surf: { label: 'Navegar la red', icon: '💾', duration: 50, effects: { fun: 1.2, social: 0.6, energy: -0.03 }, anim: 'type', desc: 'Foros, chat y descargas lentas: diversión y algo de social.' },
    gear: { label: 'Revisar el equipo', icon: '🎛️', duration: 15, effects: { fun: 0.9 }, anim: 'wash', desc: 'Ordena cables y vinilos del maletín.' },
    talk: { label: 'Conversar', icon: '💬', duration: 30, effects: { social: 2.2, fun: 0.3 }, social: true, anim: 'talk', moodlet: { key: 'chat', label: 'Buena charla', value: 6, hours: 2 }, desc: 'Socialización para ambos; mejora la relación.' },
    // Acciones de evento: sin efectos propios; el sistema de progreso gestiona puntos, energía y recompensas
    ev_freelance: { label: 'Turno freelance', icon: '💼', duration: 120, effects: {}, event: 'freelance', anim: 'type', desc: 'Evento: consigue 100 puntos de trabajo antes de que acabe el turno.' },
    ev_dj: { label: 'Sesión de DJ', icon: '🎧', duration: 90, effects: {}, event: 'dj', anim: 'dance', desc: 'Evento: anima la sesión hasta 100 puntos.' },
    ev_cook: { label: 'Reto de cocina', icon: '👩‍🍳', duration: 60, effects: {}, event: 'cook', anim: 'cook', desc: 'Evento: prepara el plato perfecto (100 puntos).' },
    passout: { label: 'Dormir en el suelo', icon: '😵', duration: 90, effects: { energy: 0.25 }, posture: 'floor', anim: 'sleep', internal: true, desc: 'Agotamiento total.' },
    wander: { label: 'Pasear', icon: '🚶', duration: 0, effects: {}, internal: true, desc: 'Nada urgente: da una vuelta.' },
  };

  // Categorías de órdenes rápidas del panel
  CB.ORDER_CATEGORIES = {
    sleep: { label: 'Dormir', icon: '💤', actions: ['sleep', 'nap'] },
    eat: { label: 'Comer', icon: '🍳', actions: ['cook', 'snack'] },
    hygiene: { label: 'Ducharse', icon: '🚿', actions: ['shower', 'wash'] },
    social: { label: 'Conversar', icon: '💬', actions: ['talk'] },
    fun: { label: 'Divertirse', icon: '🎮', actions: ['arcade', 'surf', 'dance', 'tv', 'read', 'gear', 'cards', 'admire', 'water'] },
  };

  CB.TRAITS = {
    sociable: { label: 'Sociable', icon: '🗣️', desc: 'Prefiere conversar y bailar; su necesidad social baja más rápido.', decay: { social: 1.3 }, mult: { talk: 1.6, dance: 1.3 } },
    ordenado: { label: 'Ordenado', icon: '🧼', desc: 'Prioriza higiene y cocinar; evita picar.', decay: { hygiene: 1.1 }, mult: { shower: 1.4, wash: 1.5, cook: 1.3, snack: 0.7 } },
    energico: { label: 'Enérgico', icon: '🔋', desc: 'Gasta menos energía; prefiere juegos activos.', decay: { energy: 0.75 }, mult: { arcade: 1.5, dance: 1.5, nap: 0.6, rest: 0.7 } },
    dormilon: { label: 'Dormilón', icon: '🌙', desc: 'Se cansa antes y disfruta tumbarse.', decay: { energy: 1.15 }, mult: { sleep: 1.2, nap: 1.5, tv: 1.3, stretch: 1.4 } },
  };

  /* Catálogo. size = [ancho x, fondo z] con rotación 0. El frente mira a +z.
     layer: 'object' bloquea el paso y no se superpone; 'floor' (alfombras) se superpone y no bloquea.
     spots: dónde se coloca el personaje para usarlo: 'front' (fila delantera), 'around' (cualquier lado), 'on' (encima).
     posture: cómo se usa (stand, sit, lie, inside). capacity: usuarios simultáneos. */
  CB.CATALOG = [
    { id: 'bed', name: 'Cama Nube Doble', category: 'Dormir', size: [2, 2], cost: 450, layer: 'object', spots: 'front', posture: 'lie', capacity: 2, seatY: 0.56, actions: ['sleep', 'nap'], icon: '🛏️' },
    { id: 'sofa', name: 'Sofá Gominola', category: 'Sala', size: [2, 1], cost: 320, layer: 'object', spots: 'front', posture: 'sit', capacity: 2, seatY: 0.5, actions: ['rest', 'tv', 'nap'], icon: '🛋️' },
    { id: 'chair', name: 'Silla Burbuja', category: 'Sala', size: [1, 1], cost: 70, layer: 'object', spots: 'around', posture: 'sit', capacity: 1, seatY: 0.46, actions: ['rest'], icon: '🪑' },
    { id: 'table', name: 'Mesa Cromo', category: 'Sala', size: [2, 1], cost: 130, layer: 'object', spots: 'around', posture: 'stand', capacity: 2, actions: ['cards'], icon: '🍽️', level: 2 },
    { id: 'stove', name: 'Cocina Retro', category: 'Cocina', size: [1, 1], cost: 380, layer: 'object', spots: 'front', posture: 'stand', capacity: 1, actions: ['cook', 'ev_cook'], icon: '🍳' },
    { id: 'fridge', name: 'Nevera Menta', category: 'Cocina', size: [1, 1], cost: 300, layer: 'object', spots: 'front', posture: 'stand', capacity: 1, actions: ['snack'], icon: '🧊' },
    { id: 'sink', name: 'Lavabo Perla', category: 'Baño', size: [1, 1], cost: 140, layer: 'object', spots: 'front', posture: 'stand', capacity: 1, actions: ['wash'], icon: '🚰' },
    { id: 'shower', name: 'Ducha Cápsula', category: 'Baño', size: [1, 1], cost: 520, layer: 'object', spots: 'front', posture: 'inside', capacity: 1, actions: ['shower'], icon: '🚿' },
    { id: 'tv', name: 'Tele Cúpula', category: 'Ocio', size: [1, 1], cost: 400, layer: 'object', spots: 'front', posture: 'stand', capacity: 1, actions: ['tv'], icon: '📺' },
    { id: 'arcade', name: 'Consola Galaxia', category: 'Ocio', size: [1, 1], cost: 600, layer: 'object', spots: 'front', posture: 'stand', capacity: 1, actions: ['arcade'], icon: '🕹️', level: 4 },
    { id: 'stereo', name: 'Equipo Burbuja', category: 'Ocio', size: [1, 1], cost: 250, layer: 'object', spots: 'around', posture: 'stand', capacity: 2, actions: ['dance', 'ev_dj'], icon: '📻', level: 3 },
    { id: 'pc', name: 'Escritorio CRT', category: 'Ocio', size: [2, 1], cost: 750, layer: 'object', spots: 'front', seat: 'spot', posture: 'sit', capacity: 1, seatY: 0.46, actions: ['surf', 'ev_freelance'], icon: '🖥️', level: 1 },
    { id: 'flightcase', name: 'Maletín de Gira', category: 'Decoración', size: [1, 1], cost: 160, layer: 'object', spots: 'around', posture: 'stand', capacity: 1, actions: ['gear'], icon: '🧳', level: 2 },
    { id: 'bookshelf', name: 'Librero Arcoíris', category: 'Ocio', size: [1, 1], cost: 180, layer: 'object', spots: 'front', posture: 'stand', capacity: 1, actions: ['read'], icon: '📚' },
    { id: 'plant', name: 'Planta Pompón', category: 'Decoración', size: [1, 1], cost: 45, layer: 'object', spots: 'around', posture: 'stand', capacity: 1, actions: ['water'], icon: '🪴' },
    { id: 'lavalamp', name: 'Lámpara de Lava', category: 'Decoración', size: [1, 1], cost: 70, layer: 'object', spots: 'around', posture: 'stand', capacity: 1, actions: ['admire'], icon: '🫧', level: 2 },
    { id: 'rug', name: 'Alfombra Estelar', category: 'Decoración', size: [3, 2], cost: 90, layer: 'floor', spots: 'on', posture: 'lie', capacity: 2, seatY: 0.04, actions: ['stretch'], icon: '⭐', level: 3 },
  ];
  CB.CATALOG_BY_ID = Object.fromEntries(CB.CATALOG.map((d) => [d.id, d]));

  /* ---------- progreso (bucle de juego móvil) ---------- */
  // Experiencia total necesaria para cada nivel del hogar (índice = nivel − 1)
  CB.LEVELS = [0, 60, 160, 320, 540, 820, 1200];
  CB.XP = { action: 4, order: 3, talk: 6 };
  CB.REL_TIERS = [[80, 'Mejores amigos'], [50, 'Buenos amigos'], [20, 'Amigos'], [0, 'Conocidos'], [-100, 'Tensos']];
  // Eventos: tareas cronometradas. Cada acción gasta Energía de la necesidad del personaje y suma puntos.
  CB.EVENTS = {
    freelance: { name: 'Turno freelance', goal: 100, reward: { money: 260, xp: 45 }, partial: 0.3, actions: [
      { id: 'code', label: 'Programar', icon: '⌨️', energy: 7, points: 14, needs: { fun: -2 } },
      { id: 'client', label: 'Llamar al cliente', icon: '📞', energy: 4, points: 9, needs: { social: 4 } },
      { id: 'coffee', label: 'Café', icon: '☕', energy: -12, points: 0, cooldown: 30, needs: { hunger: 3 } },
    ] },
    dj: { name: 'Sesión de DJ', goal: 100, reward: { money: 200, xp: 50 }, partial: 0.3, actions: [
      { id: 'mix', label: 'Mezclar', icon: '🎚️', energy: 6, points: 13, needs: { fun: 4 } },
      { id: 'hype', label: 'Animar al público', icon: '🙌', energy: 9, points: 18, needs: { social: 6 } },
      { id: 'water', label: 'Beber agua', icon: '🥤', energy: -10, points: 0, cooldown: 25, needs: {} },
    ] },
    cook: { name: 'Reto de cocina', goal: 100, reward: { money: 150, xp: 35 }, partial: 0.3, actions: [
      { id: 'chop', label: 'Picar', icon: '🔪', energy: 5, points: 12, needs: {} },
      { id: 'season', label: 'Sazonar', icon: '🧂', energy: 3, points: 8, needs: { fun: 2 } },
      { id: 'plate', label: 'Emplatar', icon: '🍽️', energy: 6, points: 16, needs: { hunger: 10 } },
    ] },
  };
  // Misiones: se completan con sucesos estructurados de la simulación o de la construcción
  CB.QUESTS = [
    { id: 'q_talk', text: 'Haz que Lía y Teo conversen', match: { action: 'talk' }, count: 1, reward: { money: 80, xp: 20 } },
    { id: 'q_cook', text: 'Cocina una comida casera', match: { action: 'cook' }, count: 1, reward: { money: 60, xp: 15 } },
    { id: 'q_free', text: 'Completa un turno freelance', match: { eventWin: 'freelance' }, count: 1, reward: { money: 150, xp: 30 } },
    { id: 'q_buy', text: 'Compra un mueble nuevo', match: { buy: true }, count: 1, reward: { money: 50, xp: 15 } },
    { id: 'q_shower', text: 'Toma dos duchas', match: { action: 'shower' }, count: 2, reward: { money: 70, xp: 20 } },
    { id: 'q_door', text: 'Coloca una puerta o ventana', match: { opening: true }, count: 1, reward: { money: 40, xp: 15 } },
    { id: 'q_dj', text: 'Gana una sesión de DJ', match: { eventWin: 'dj' }, count: 1, reward: { money: 200, xp: 40 } },
    { id: 'q_room', text: 'Construye una habitación', match: { room: true }, count: 1, reward: { money: 120, xp: 30 } },
    { id: 'q_friends', text: 'Llega a «Buenos amigos»', match: { relTier: 50 }, count: 1, reward: { money: 150, xp: 40 } },
  ];

  CB.FLOORS = ['wood', 'checker', 'carpet', 'tile'];
  CB.FLOOR_LABELS = { wood: 'Madera', checker: 'Ajedrez', carpet: 'Moqueta', tile: 'Azulejo' };
  CB.WALLS = ['mint', 'pink', 'lilac', 'butter', 'aqua'];
  CB.WALL_LABELS = { mint: 'Menta', pink: 'Chicle', lilac: 'Lila', butter: 'Mantequilla', aqua: 'Agua' };

  CB.START = {
    funds: 3200,
    house: {
      lot: { w: 32, d: 26 },
      nextId: 100,
      blocked: [[16, 3], [16, 10], [0, 12], [14, 9], [1, 1]],
      rooms: [
        { id: 'r1', name: 'Sala', x: 2, z: 2, w: 7, d: 5, floor: 'wood', wall: 'mint' },
        { id: 'r2', name: 'Cocina', x: 9, z: 2, w: 6, d: 5, floor: 'checker', wall: 'butter' },
        { id: 'r3', name: 'Dormitorio', x: 2, z: 7, w: 6, d: 5, floor: 'carpet', wall: 'lilac' },
        { id: 'r4', name: 'Baño', x: 8, z: 7, w: 4, d: 4, floor: 'tile', wall: 'aqua' },
      ],
      openings: {
        'h,5,2': { id: 'o1', type: 'door' },
        'v,9,4': { id: 'o2', type: 'door' },
        'h,4,7': { id: 'o3', type: 'door' },
        'h,8,7': { id: 'o4', type: 'door' },
        'h,3,2': { id: 'o5', type: 'window' },
        'h,7,2': { id: 'o6', type: 'window' },
        'h,11,2': { id: 'o7', type: 'window' },
        'h,13,2': { id: 'o8', type: 'window' },
        'v,2,4': { id: 'o9', type: 'window' },
        'v,2,9': { id: 'o10', type: 'window' },
        'h,4,12': { id: 'o11', type: 'window' },
        'h,6,12': { id: 'o12', type: 'window' },
        'v,15,4': { id: 'o13', type: 'window' },
        'v,12,8': { id: 'o14', type: 'window' },
        'h,10,11': { id: 'o15', type: 'window' },
      },
      objects: [
        // Sala
        { id: 'f1', defId: 'sofa', x: 3, z: 2, rot: 0 },
        { id: 'f2', defId: 'tv', x: 3, z: 6, rot: 2 },
        { id: 'f3', defId: 'rug', x: 3, z: 3, rot: 0 },
        { id: 'f4', defId: 'arcade', x: 8, z: 2, rot: 0 },
        { id: 'f5', defId: 'stereo', x: 2, z: 5, rot: 1 },
        { id: 'f6', defId: 'plant', x: 2, z: 2, rot: 0 },
        { id: 'f7', defId: 'lavalamp', x: 6, z: 6, rot: 2 },
        // Cocina
        { id: 'f8', defId: 'fridge', x: 9, z: 2, rot: 0 },
        { id: 'f9', defId: 'stove', x: 10, z: 2, rot: 0 },
        { id: 'f10', defId: 'table', x: 12, z: 4, rot: 0 },
        { id: 'f11', defId: 'chair', x: 12, z: 5, rot: 2 },
        { id: 'f12', defId: 'chair', x: 13, z: 3, rot: 0 },
        { id: 'f13', defId: 'plant', x: 14, z: 6, rot: 0 },
        // Dormitorio
        { id: 'f14', defId: 'bed', x: 2, z: 8, rot: 1 },
        { id: 'f15', defId: 'bookshelf', x: 7, z: 9, rot: 3 },
        { id: 'f21', defId: 'pc', x: 5, z: 7, rot: 0 },
        { id: 'f22', defId: 'flightcase', x: 7, z: 5, rot: 0 },
        { id: 'f16', defId: 'lavalamp', x: 2, z: 10, rot: 1 },
        { id: 'f17', defId: 'plant', x: 7, z: 11, rot: 0 },
        // Baño
        { id: 'f18', defId: 'shower', x: 11, z: 7, rot: 0 },
        { id: 'f19', defId: 'sink', x: 10, z: 7, rot: 0 },
        { id: 'f20', defId: 'plant', x: 11, z: 10, rot: 0 },
      ],
    },
    sim: {
      minute: 8 * 60,
      rngSeed: 20260612,
      chars: [
        {
          id: 'c1', name: 'Lía', traits: ['sociable', 'energico'],
          look: { skin: '#e8b48f', hair: '#ff4fa8', hairStyle: 'buns', jacket: '#c9d3e6', jacketMat: 'puffer', tee: '#1b1b22', teePrint: 'star', legs: '#232029', pants: 'cargo', shoes: '#f4f4f4', sole: '#ffffff', accent: '#5ff6ff' },
          needs: { hunger: 55, energy: 72, hygiene: 62, fun: 38, social: 48 },
          cell: { x: 5, z: 4 }, face: 0, relationships: { c2: 20 }, inventory: ['📱 Móvil de tapa', '🎧 Discman'],
        },
        {
          id: 'c2', name: 'Teo', traits: ['ordenado', 'dormilon'],
          look: { skin: '#d9a07a', hair: '#4a3222', hairTips: '#c9a46a', hairStyle: 'messy', jacket: '#26262c', jacketMat: 'leather', tee: '#3a3a40', teePrint: 'print', legs: '#6f8fb5', pants: 'denim', shoes: '#1c1c24', sole: '#f2f2f2', accent: '#d0d4dc' },
          needs: { hunger: 38, energy: 50, hygiene: 44, fun: 66, social: 58 },
          cell: { x: 11, z: 4 }, face: 2, relationships: { c1: 20 }, inventory: ['🔑 Llaves', '💿 CD de remezclas'],
        },
      ],
    },
  };

  if (typeof module !== 'undefined') module.exports = CB;
})(typeof window !== 'undefined' ? window : globalThis);
