const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('the title page loads every local script, including NPCManager before game startup', () => {
  const root = path.join(__dirname, '../public');
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const scripts = [...page.matchAll(/<script\s+src="([^"]+)"/g)].map(match => match[1]);
  for (const script of scripts.filter(src => !src.includes('://'))) {
    assert.ok(fs.existsSync(path.join(root, script)), `Missing browser script: ${script}`);
  }
  assert.ok(scripts.includes('js/world-npc.js'));
  assert.ok(scripts.indexOf('js/world-npc.js') < scripts.indexOf('js/game.js'));
  const source = fs.readFileSync(path.join(root, 'js/world-npc.js'), 'utf8');
  assert.equal(vm.runInNewContext(source + '\n typeof NPCManager'), 'function');
});
