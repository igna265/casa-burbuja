/* Pruebas de reglas (sin navegador): node tests/logic.test.js */
require('../js/util.js');
require('../js/data.js');
require('../js/house.js');
require('../js/sim.js');
require('../js/progress.js');
const CB = globalThis.CB;
const assert = require('assert');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✔ ' + name); }
  catch (e) { console.error('  ✘ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}
const fresh = () => {
  const house = new CB.House(CB.START.house, CB.START.funds);
  const sim = new CB.Simulation(house, CB.START.sim);
  return { house, sim };
};
const run = (sim, n) => { for (let i = 0; i < n; i++) sim.step(); };

console.log('Construcción');
test('el hogar inicial es válido', () => {
  const { house } = fresh();
  assert.strictEqual(house.validateObjects(), null);
  for (const k of Object.keys(house.data.openings)) assert.ok(house.hasWall(k), 'abertura sin pared ' + k);
});
test('las paredes compartidas son un único segmento', () => {
  const { house } = fresh();
  const w = house.walls.get('v,9,3'); // entre Sala y Cocina
  assert.ok(w && w.a === 'r1' && w.b === 'r2');
});
test('habitación: rechaza solapes, tamaño mínimo y celdas bloqueadas', () => {
  const { house } = fresh();
  assert.ok(!house.canCreateRoom(5, 5, 3, 3).ok);
  assert.ok(!house.canCreateRoom(12, 7, 1, 3).ok);
  assert.ok(/bloqueada/.test(house.canCreateRoom(12, 7, 3, 3).reason)); // árbol en 14,9
  const r = house.createRoom(12, 7, 2, 4);
  assert.ok(r.ok, r.reason);
  assert.ok(house.hasWall('v,12,7'), 'pared con el baño');
});
test('ampliar y achicar recalcula paredes; no deja objetos fuera', () => {
  const { house } = fresh();
  house.createRoom(12, 7, 2, 3);
  const id = house.data.rooms[4].id;
  assert.ok(house.resizeRoom(id, 's', 1).ok);
  assert.strictEqual(house.room(id).d, 4);
  assert.ok(!house.resizeRoom('r4', 'e', -2).ok, 'la ducha quedaría fuera');
});
test('puertas solo en paredes y sin duplicar', () => {
  const { house } = fresh();
  assert.ok(!house.canPlaceOpening('h,5,4', 'door').ok); // sin pared en mitad de la sala
  assert.ok(!house.canPlaceOpening('h,5,2', 'window').ok); // ya hay puerta
  assert.ok(house.placeOpening('v,8,8', 'door').ok); // dormitorio-baño
});
test('muebles: no atraviesan paredes, no se superponen, no tapan puertas', () => {
  const { house } = fresh();
  assert.ok(/pared/.test(house.canPlace('sofa', 8, 3, 0).reason));
  assert.ok(/Se superpone/.test(house.canPlace('chair', 3, 2, 0).reason));
  assert.ok(/puerta/.test(house.canPlace('plant', 4, 6, 0).reason));
  assert.ok(house.canPlace('rug', 5, 8, 0).ok, 'alfombra sobre suelo libre');
});
test('comprar descuenta; vender devuelve 100 % en la misma sesión y 70 % después', () => {
  const { house } = fresh();
  const f0 = house.funds;
  const b = house.buy('chair', 6, 4, 0);
  assert.ok(b.ok, b.reason);
  assert.strictEqual(house.funds, f0 - 70);
  assert.strictEqual(house.sellValue(b.obj.id), 70);
  house.sessionBought.clear();
  assert.strictEqual(house.remove(b.obj.id, true).refund, 49);
  assert.strictEqual(house.remove('f6', false).refund, 0);
});
test('no permite comprar sin fondos', () => {
  const { house } = fresh();
  house.funds = 10;
  assert.ok(/insuficientes/.test(house.buy('arcade', 6, 4, 0).reason));
});

test('lote: se amplía al este y al sur sin mover la casa, con coste y máximo', () => {
  const { house } = fresh();
  const f0 = house.funds, r0 = JSON.stringify(house.data.rooms);
  const r = house.expandLot(4, 0);
  assert.ok(r.ok, r.reason);
  assert.strictEqual(house.W, 36);
  assert.strictEqual(house.funds, f0 - 4 * 26 * CB.CONFIG.lotCostPerCell);
  assert.strictEqual(JSON.stringify(house.data.rooms), r0);
  assert.ok(house.canCreateRoom(33, 5, 3, 3).ok, 'se puede construir en la zona nueva');
  assert.ok(/máximo/.test(house.expandLot(20, 0).reason));
});
test('guardado: una partida v1 (sin lote) se migra a v2', () => {
  const v1 = { version: 1, funds: 100, house: CB.deepClone(CB.START.house), sim: CB.deepClone(CB.START.sim) };
  delete v1.house.lot;
  const s = CB.migrateSave(v1);
  assert.strictEqual(s.version, CB.SAVE_VERSION);
  assert.deepStrictEqual(s.house.lot, { w: CB.CONFIG.grid.w, d: CB.CONFIG.grid.d });
  assert.throws(() => CB.migrateSave({ version: 99, house: {}, sim: {} }), /más nueva/);
});

console.log('Simulación');
test('hay ruta Sala→Dormitorio por la puerta y desaparece sin ella', () => {
  const { house, sim } = fresh();
  assert.ok(sim.findPath(5, 4, 4, 9));
  house.removeOpening('h,4,7');
  assert.strictEqual(sim.findPath(5, 4, 4, 9), null);
});
test('orden directa: dormir sube la energía y libera la cama', () => {
  const { sim } = fresh();
  const lia = sim.char('c1');
  const e0 = lia.needs.energy;
  assert.ok(sim.order('c1', { actionId: 'sleep', objId: 'f14' }).ok);
  assert.deepStrictEqual(sim.usersOf('f14'), ['c1']);
  let maxE = e0;
  for (let i = 0; i < 400 && lia.action && lia.action.id === 'sleep'; i++) { sim.step(); maxE = Math.max(maxE, lia.needs.energy); }
  assert.ok(maxE > 99, 'energía máxima ' + maxE);
  assert.deepStrictEqual(sim.usersOf('f14'), []);
});
test('un objeto de capacidad 1 no se comparte', () => {
  const { sim } = fresh();
  assert.ok(sim.order('c1', { actionId: 'shower', objId: 'f18' }).ok);
  const r = sim.order('c2', { actionId: 'shower', objId: 'f18' });
  assert.ok(!r.ok && /En uso/.test(r.reason), r.reason);
});
test('cocinar reduce el hambre (sube el valor)', () => {
  const { sim } = fresh();
  const teo = sim.char('c2');
  const h0 = teo.needs.hunger;
  sim.order('c2', { category: 'eat' });
  run(sim, 40);
  assert.ok(teo.needs.hunger > h0 + 30, h0 + ' → ' + teo.needs.hunger);
});
test('conversar sube social y la relación de ambos', () => {
  const { sim } = fresh();
  const lia = sim.char('c1'), teo = sim.char('c2');
  assert.ok(sim.order('c1', { actionId: 'talk', targetId: 'c2' }).ok);
  run(sim, 60);
  assert.ok(lia.relationships.c2 > 20 && teo.relationships.c1 > 20);
});
test('vender un objeto en uso cancela la acción con explicación', () => {
  const { house, sim } = fresh();
  sim.order('c1', { actionId: 'arcade', objId: 'f4' });
  house.remove('f4', true);
  sim.onHouseChanged();
  assert.strictEqual(sim.char('c1').action, null);
  assert.ok(/vendido/.test(sim.log[sim.log.length - 1].text));
});
test('necesidades acotadas y simulación determinista', () => {
  const a = fresh(), b = fresh();
  run(a.sim, 4000); run(b.sim, 4000);
  for (const c of a.sim.chars) for (const n of CB.NEED_KEYS) assert.ok(c.needs[n] >= 0 && c.needs[n] <= 100);
  assert.strictEqual(JSON.stringify(a.sim.toData()), JSON.stringify(b.sim.toData()));
});
test('autonomía: sin órdenes, las necesidades no colapsan', () => {
  const { sim } = fresh();
  let minAvg = 100;
  for (let i = 0; i < 3 * 1440; i++) {
    sim.step();
    if (i > 600) for (const c of sim.chars) minAvg = Math.min(minAvg, CB.NEED_KEYS.reduce((s, n) => s + c.needs[n], 0) / 5);
  }
  assert.ok(minAvg > 25, 'media mínima ' + minAvg.toFixed(1));
});
test('guardar y cargar reproduce el mismo estado', () => {
  const { house, sim } = fresh();
  run(sim, 300);
  const save = JSON.stringify({ house: house.toData(), funds: house.funds, sim: sim.toData() });
  const s = JSON.parse(save);
  const h2 = new CB.House(s.house, s.funds), sim2 = new CB.Simulation(h2, s.sim);
  run(sim, 200); run(sim2, 200);
  assert.strictEqual(JSON.stringify(sim.toData()), JSON.stringify(sim2.toData()));
});

console.log('\n' + passed + ' pruebas superadas' + (process.exitCode ? ' (con fallos)' : ''));
