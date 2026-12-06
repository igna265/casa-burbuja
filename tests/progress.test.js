/* Pruebas del sistema de progreso: node tests/progress.test.js */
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
  const pr = new CB.Progress(house, sim);
  return { house, sim, pr };
};
const startEvent = (sim, pr) => {
  assert.ok(sim.order('c2', { actionId: 'ev_freelance', objId: 'f21' }).ok);
  for (let i = 0; i < 30 && !pr.eventState('c2'); i++) { sim.step(); pr.update(); }
  assert.ok(pr.eventState('c2'), 'el evento empezó');
};

console.log('Progreso');
test('evento: ganar el turno freelance da la recompensa y completa la misión', () => {
  const { house, sim, pr } = fresh();
  startEvent(sim, pr);
  const teo = sim.char('c2'), f0 = house.funds;
  for (let i = 0; i < 20 && pr.eventState('c2'); i++) { teo.needs.energy = 100; pr.eventAction('c2', 'code'); }
  assert.strictEqual(pr.eventState('c2'), null);
  assert.strictEqual(house.funds, f0 + 260 + 150); // evento + misión «Completa un turno freelance»
  assert.ok(pr.done.includes('q_free'));
  assert.strictEqual(teo.action, null);
});
test('evento: sin energía no se puede actuar; el café la recupera y tiene enfriamiento', () => {
  const { sim, pr } = fresh();
  startEvent(sim, pr);
  sim.char('c2').needs.energy = 3;
  assert.ok(/energía/.test(pr.eventAction('c2', 'code').reason));
  assert.ok(pr.eventAction('c2', 'coffee').ok);
  assert.strictEqual(Math.round(sim.char('c2').needs.energy), 15);
  assert.ok(/disponible/.test(pr.eventAction('c2', 'coffee').reason));
});
test('evento: si se acaba el tiempo da recompensa parcial', () => {
  const { house, sim, pr } = fresh();
  startEvent(sim, pr);
  sim.char('c2').needs.energy = 100;
  pr.eventAction('c2', 'code'); pr.eventAction('c2', 'code'); // 28 puntos
  const f0 = house.funds;
  for (let i = 0; i < 130 && pr.eventState('c2'); i++) { sim.step(); pr.update(); }
  assert.strictEqual(pr.eventState('c2'), null);
  assert.strictEqual(house.funds, f0 + Math.round(260 * 0.3 * 0.28));
});
test('nivel: empieza en 1 y los muebles bloqueados no se pueden comprar', () => {
  const { house } = fresh();
  assert.strictEqual(house.level, 1);
  assert.ok(/nivel 4/.test(house.buy('arcade', 6, 4, 0).reason));
});
test('nivel: la experiencia sube de nivel y desbloquea', () => {
  const { house, pr } = fresh();
  let up = null;
  pr.events$.on('levelup', (e) => (up = e));
  pr.addXP(60);
  assert.strictEqual(pr.level(), 2);
  assert.strictEqual(house.level, 2);
  assert.ok(up.unlocked.includes('Maletín de Gira'));
});
test('misión: conversar la completa una vez', () => {
  const { sim, pr } = fresh();
  sim.order('c1', { actionId: 'talk', targetId: 'c2' });
  for (let i = 0; i < 60; i++) { sim.step(); pr.update(); }
  assert.ok(pr.done.includes('q_talk'));
});
test('cola: una segunda orden espera a la primera', () => {
  const { sim } = fresh();
  sim.order('c1', { actionId: 'wash', objId: 'f19' });
  const r = sim.order('c1', { category: 'eat' }, { queue: true });
  assert.ok(r.queued);
  for (let i = 0; i < 60 && sim.char('c1').queue.length; i++) sim.step();
  assert.ok(['cook', 'snack'].includes(sim.char('c1').action.id));
});
test('la autonomía nunca empieza eventos', () => {
  const { sim } = fresh();
  for (let i = 0; i < 2000; i++) { sim.step(); for (const c of sim.chars) assert.ok(!(c.action && CB.ACTIONS[c.action.id].event)); }
});

console.log('\n' + passed + ' pruebas superadas' + (process.exitCode ? ' (con fallos)' : ''));
