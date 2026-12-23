'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { before, describe, it } = require('node:test');

const { App, contract, repoRoot } = require('./support');
const { CALLS } = require('../lib/api');
const { DEDICATED, FAMILIES } = require('../lib/triggers/webhooks');
const schema = require('zapier-platform-core/src/tools/schema');

const appDir = path.join(__dirname, '..');

let hasCall;
let publicApiEvents;
let events;
before(async () => {
  ({ hasCall, publicApiEvents, events } = await contract());
});

const hookTriggers = () => Object.values(App.triggers).filter(t => t.operation.type === 'hook');

/** The webhook events a trigger offers: its own, or the choices of its Webhook events field. */
function offeredEvents(trigger) {
  const field = trigger.operation.inputFields.find(f => f.key === 'events');
  if (field) {
    return field.choices.map(c => c.value);
  }
  return DEDICATED.find(d => d.key === trigger.key).events;
}

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

describe('the contract', () => {
  it('publishes every call the app makes', () => {
    for (const [name, [method, callPath]] of Object.entries(CALLS)) {
      assert.ok(hasCall(method, callPath), `${name}: ${method} ${callPath} is in contract/openapi-v1.json`);
    }
  });

  it('is the only way the app calls out: z.request appears only in lib/api.js', () => {
    const callers = [path.join(appDir, 'index.js'), ...filesUnder(path.join(appDir, 'lib'))]
      .filter(file => file.endsWith('.js'))
      .filter(file => fs.readFileSync(file, 'utf8').includes('z.request('))
      .map(file => path.relative(appDir, file).replace(/\\/g, '/'));
    assert.deepEqual(callers, ['lib/api.js']);
  });

  it('sends every webhook event the app offers to webhooks made through the public API', () => {
    const allowed = publicApiEvents().map(e => e.name);
    for (const trigger of hookTriggers()) {
      for (const name of offeredEvents(trigger)) {
        assert.ok(allowed.includes(name), `${trigger.key} offers ${name}, which is in contract/events.json with publicApi: true`);
      }
    }
  });

  it("offers each family's webhook events, and only those, on its family trigger", () => {
    for (const spec of FAMILIES) {
      const trigger = App.triggers[spec.key];
      assert.deepEqual(
        offeredEvents(trigger),
        publicApiEvents(spec.family).map(e => e.name),
      );
    }
  });

  it('has a family trigger for every event family in contract/events.json', () => {
    const families = [...new Set(events.map(e => e.family))];
    assert.deepEqual(FAMILIES.map(f => f.family).sort(), families.sort());
  });

  it('never offers ticket.entered_filter or ticket.left_filter, which need a ticket filter', () => {
    const offered = hookTriggers().flatMap(offeredEvents);
    assert.ok(!offered.includes('ticket.entered_filter'));
    assert.ok(!offered.includes('ticket.left_filter'));
  });

  it("bundles contract/events.json as it is", () => {
    const bundled = fs.readFileSync(path.join(appDir, 'lib', 'contract', 'events.json'), 'utf8');
    const source = fs.readFileSync(path.join(repoRoot, 'contract', 'events.json'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(bundled, source, 'lib/contract/events.json is out of date: run npm run copy-contract');
  });

  it("bundles the event catalog's samples as they are", async () => {
    const { wantedCopies } = await import(pathToFileURL(path.join(appDir, 'scripts', 'copy-contract.mjs')).href);
    const wanted = wantedCopies();
    for (const [name, text] of Object.entries(wanted)) {
      const bundled = fs.readFileSync(path.join(appDir, 'lib', 'contract', name), 'utf8');
      assert.equal(bundled, text, `lib/contract/${name} is out of date: run npm run copy-contract`);
    }
    const samples = JSON.parse(wanted['samples.json']);
    for (const event of events) {
      assert.equal(samples[event.name]?.type, event.name, `the catalog has a sample of ${event.name}`);
    }
  });
});

describe('the app definition', () => {
  it("passes Zapier's schema", () => {
    assert.deepEqual(schema.validateApp(App), []);
  });

  it('runs on the core version it depends on exactly', () => {
    const pkg = require('../package.json');
    assert.equal(pkg.dependencies['zapier-platform-core'], App.platformVersion);
  });

  it('describes each family trigger as design.md does, in the words Zapier requires', () => {
    for (const spec of FAMILIES) {
      const first = publicApiEvents(spec.family)[0];
      assert.equal(
        App.triggers[spec.key].display.description,
        `Triggers when a webhook event about ${spec.about} happens, such as ${first.label}.`,
      );
    }
  });

  it('titles every trigger, action and search in title case, as Zapier requires', () => {
    for (const kind of ['triggers', 'creates', 'searches']) {
      for (const item of Object.values(App[kind])) {
        const words = item.display.label.split(' ');
        assert.ok(words.every(w => /^[A-Z]/.test(w)), `${item.display.label} is in title case`);
      }
    }
  });
});

describe('the words', () => {
  /** Every text a person reads: labels, help text, descriptions and choices. */
  function visibleTexts() {
    const texts = [];
    const fromField = field => {
      if (typeof field === 'function') {
        return;
      }
      texts.push({ text: field.label, kind: 'field label' }, { text: field.helpText, kind: 'help' });
      if (Array.isArray(field.choices)) {
        for (const c of field.choices) {
          texts.push({ text: typeof c === 'string' ? c : c.label, kind: 'choice' });
        }
      }
    };
    App.authentication.fields.forEach(fromField);
    for (const kind of ['triggers', 'creates', 'searches']) {
      for (const item of Object.values(App[kind])) {
        texts.push({ text: item.display.description, kind: 'description' });
        (item.operation.inputFields || []).forEach(fromField);
      }
    }
    return texts.filter(t => typeof t.text === 'string');
  }

  it('use no long dashes and no semicolons', () => {
    for (const { text } of visibleTexts()) {
      assert.doesNotMatch(text, /[\u2013\u2014;]/, text);
    }
  });

  it('label every field in sentence case', () => {
    for (const { text } of visibleTexts().filter(t => t.kind === 'field label')) {
      // Cleo Board keeps its capitals, and so does an initialism such as API.
      const rest = text
        .split(' ')
        .slice(1)
        .filter(w => !['Cleo', 'Board'].includes(w) && !/^[A-Z]{2,}$/.test(w));
      assert.ok(/^[A-Z]/.test(text) && rest.every(w => !/^[A-Z]/.test(w)), `${text} is in sentence case`);
    }
  });

  it("use Cleo Board's terms: never an issue, a task, a stage or a state", () => {
    // Task is the name of a sub ticket type, so it may be a choice and be named as the one used when none is picked.
    const subTicketType = ({ text, kind }) =>
      (kind === 'choice' && text === 'Task') || text === 'What kind of small work it is. Task when empty.';
    for (const { text } of visibleTexts().filter(t => !subTicketType(t))) {
      assert.doesNotMatch(text, /\b(issues?|tasks?|stages?|states?|sprints?)\b/i, text);
    }
  });
});
