'use strict';

// docs/templates.md holds what a person types into Zapier's template editor. These checks keep it true to the app and to
// Zapier's rules for a template's title and description.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { describe, it } = require('node:test');

const { App, repoRoot } = require('./support');
const { samples } = require('../lib/contract');

const text = fs.readFileSync(path.join(repoRoot, 'docs', 'templates.md'), 'utf8').replace(/\r\n/g, '\n');
const section = text.split('\n## ').find(s => s.startsWith('Zapier\n'));
const templates = section.split('\n### ').slice(1).map(part => ({
  name: part.split('\n')[0],
  part,
  title: /\*\*Title:\*\* (.+)/.exec(part)[1],
  description: /\*\*Description:\*\* (.+)/.exec(part)[1],
  rows: part
    .split('\n')
    .filter(line => /^\| \d/.test(line))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim())),
}));

const methods = [...Object.values(App.triggers), ...Object.values(App.creates), ...Object.values(App.searches)];
const byLabel = label => methods.find(m => m.display.label === label && !m.display.hidden);

/** The value at a mapped field such as data__ticket__key, or undefined when the webhook event has no such member. */
const at = (body, field) => field.split('__').reduce((value, key) => (value == null ? undefined : value[key]), body);

describe('the Zap templates in docs/templates.md', () => {
  it('are the three flows the design names', () => {
    assert.deepEqual(templates.map(t => t.name), [
      'Form response to ticket',
      'Completed ticket to sheet',
      'Shipped release to email',
    ]);
  });

  for (const template of templates) {
    describe(template.name, () => {
      it('names triggers, actions, settings and webhook events the app has', () => {
        const own = template.rows.filter(([, app]) => app === 'Cleo Board');
        assert.ok(own.length > 0);
        for (const [, , event, setting, value] of own) {
          const method = byLabel(event);
          assert.ok(method, `the app has no ${event}`);
          if (!setting) continue;
          const field = method.operation.inputFields.find(f => f.label === setting);
          assert.ok(field, `${event} has no ${setting}`);
          if (field.choices) assert.ok(field.choices.some(c => c.label === value), `${setting} does not offer ${value}`);
        }
      });

      it('maps only fields the webhook event it starts on carries', () => {
        const mapped = [...template.part.matchAll(/\{\{1__([A-Za-z_]+)\}\}/g)].map(m => m[1]);
        const [, app, event, , picked] = template.rows[0];
        if (app !== 'Cleo Board') {
          assert.deepEqual(mapped, []);
          return;
        }
        const trigger = byLabel(event);
        const choices = trigger.operation.inputFields.find(f => f.key === 'events')?.choices;
        const type = choices ? choices.find(c => c.label === picked).value : trigger.operation.sample.type;
        assert.ok(mapped.length > 0);
        for (const field of mapped) assert.notEqual(at(samples[type], field), undefined, `${type} carries no ${field}`);
        // Never the ticket's or release's own status: see the top of docs/templates.md.
        assert.ok(mapped.includes('data__changes__status__new'));
        assert.ok(!mapped.some(f => /^data__(ticket|release)__status$/.test(f)));
      });

      it("keeps Zapier's rules for a title and a description", () => {
        const { title, description } = template;
        assert.match(title, /^(Create|Add|Send) /);
        assert.match(title, /\bnew(ly)?\b/);
        assert.doesNotMatch(title, /\b(sync|automatic|you|we|I)\b/i);
        assert.doesNotMatch(description, /\b(zaps?|triggers?|actions?|sync)\b|https?:/i);
        const [body, note] = description.split(' *Note: ');
        const sentences = body.match(/[.](\s|$)/g).length;
        assert.ok(sentences >= 2 && sentences <= 4, `${sentences} sentences`);
        assert.ok(!note || note.endsWith('.*'));
      });
    });
  }
});
