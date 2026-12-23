// docs/templates.md holds what a person builds in Make's template editor. These checks keep it true to the app.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { appDir, manifest, readCode } from './helpers.mjs';

const text = readFileSync(join(appDir, '..', '..', 'docs', 'templates.md'), 'utf8').replace(/\r\n/g, '\n');
const templates = text
  .split('\n## ')
  .find(s => s.startsWith('Make\n'))
  .split('\n### ')
  .slice(1)
  .map(part => ({
    name: part.split('\n')[0],
    part,
    description: /\*\*Description:\*\* (.+)/.exec(part)[1],
    rows: part
      .split('\n')
      .filter(line => /^\| (\d|Filter)/.test(line))
      .map(line => line.split('|').slice(1, -1).map(cell => cell.trim())),
  }));

const moduleByLabel = label => Object.values(manifest.components.module).find(m => m.label === label);

function settings(module) {
  const own = module.webhook
    ? readCode(manifest.components.webhook[module.webhook].codeFiles.params)
    : [...readCode(module.codeFiles.staticParams), ...readCode(module.codeFiles.mappableParams)];
  return own;
}

test('there are three templates, each short enough for Make', () => {
  assert.deepEqual(templates.map(t => t.name), ['Form response to ticket', 'Completed ticket to sheet', 'Shipped release to email']);
  for (const t of templates) assert.ok(t.description.length <= 1500);
});

for (const template of templates) {
  test(`${template.name}: its modules, settings and choices are the app's`, () => {
    const own = template.rows.filter(([, app]) => app === 'Cleo Board');
    assert.ok(own.length > 0);
    for (const [, , label, setting, value, wizard] of own) {
      const module = moduleByLabel(label);
      assert.ok(module, `the app has no ${label}`);
      const param = settings(module).find(p => p.label === setting);
      assert.ok(param, `${label} has no ${setting}`);
      if (value && Array.isArray(param.options)) assert.ok(param.options.some(o => o.label === value), `${setting} does not offer ${value}`);
      // What a person must fill in is asked for in the guided setup.
      if (param.required && !value) assert.equal(wizard, 'Yes', `${label} ${setting}`);
    }
    for (const label of new Set(own.map(row => row[2]))) {
      const listed = own.filter(row => row[2] === label).map(row => row[3]);
      const missing = settings(moduleByLabel(label)).filter(p => p.required && !listed.includes(p.label)).map(p => p.label);
      assert.deepEqual(missing, [], `${label} needs these too`);
    }
  });

  test(`${template.name}: every mapped field is one its trigger outputs`, () => {
    const mapped = [...template.part.matchAll(/\{\{1\.([A-Za-z.]+)\}\}/g)].map(m => m[1]);
    const [, app, label] = template.rows[0];
    if (app !== 'Cleo Board') {
      assert.deepEqual(mapped, []);
      return;
    }
    const output = readCode(moduleByLabel(label).codeFiles.interface);
    for (const path of mapped) {
      let spec = output;
      for (const key of path.split('.')) {
        const found = Array.isArray(spec) && spec.find(p => p.name === key);
        assert.ok(found, `${label} outputs no ${path}`);
        spec = found.spec;
      }
    }
    // Never the ticket's or release's own status: see the top of docs/templates.md.
    assert.ok(mapped.includes('data.changes.status.new'));
    assert.ok(!mapped.some(p => /^data\.(ticket|release)\.status$/.test(p)));
  });
}
