// Empaqueta assets/models/*.glb + manifest.json en assets/models/pack.js (base64),
// para hostings que no sirven .glb (p. ej. el enlace de claude.ai). Uso: node tools/embed-models.js
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'assets', 'models');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const files = {};
for (const m of Object.values(manifest)) files[m.file] = fs.readFileSync(path.join(dir, m.file)).toString('base64');
const out = '/* Generado por tools/embed-models.js. Modelos: Kenney Furniture Kit (CC0), ver LICENSE-kenney.txt */\n' +
  'window.CB_MODEL_PACK = ' + JSON.stringify({ manifest, files }) + ';\n';
fs.writeFileSync(path.join(dir, 'pack.js'), out);
console.log('pack.js:', (out.length / 1024).toFixed(0) + ' KB,', Object.keys(files).length, 'modelos');
