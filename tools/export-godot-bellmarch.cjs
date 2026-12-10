const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const project = path.join(__dirname, '..');
const scripts = ['data', 'grid', 'marketTerrain', 'bellmarch', 'npc-dialogue-ui'];
const source = scripts.map(name =>
  fs.readFileSync(path.join(project, 'public/js', name + '.js'), 'utf8')
).join('\n');
const district = vm.runInNewContext(source + '\ncreateBellmarchScenario()');
fs.writeFileSync(
  path.join(project, 'public/street-lab/bellmarch.json'),
  JSON.stringify(district) + '\n'
);
const stock = vm.runInNewContext(source + '\nLUNA_STOCK');
fs.writeFileSync(
  path.join(project, 'public/street-lab/luna-stock.json'),
  JSON.stringify(stock, null, 2) + '\n'
);
