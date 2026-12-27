// Every word a person reads in Make (labels, help, descriptions, options, errors, the app's readme) uses Cleo Board's
// glossary: sentence case, no long dashes, no semicolons, and never the words the glossary puts aside.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { appDir, codeFiles, eachParam, isOauthCommunication, manifest, parameterLists, readCode, readText } from './helpers.mjs';

// A ticket is never an issue or a task, and a workflow status is never a state or a stage. Cleo Board has cycles,
// not sprints, and people, not users.
const BANNED = /\b(issues?|tasks?|states?|stages?|sprints?|users?)\b/i;
const DASHES = /[–—]/;

// Words that keep a capital inside a sentence-case label: names, the workflow statuses as the screen shows them, and
// short forms.
const CAPITALISED = new Set([
  'Cleo', 'Board', 'Make', 'ID', 'IDs', 'URL', 'HTML', 'API', 'POC', 'MVP', 'RAG', 'Work', 'Exchange',
  'Cold', 'Storage', 'Triage', 'Backlog', 'Selected', 'In', 'Progress', 'Completed', 'Discarded', 'General',
]);

/** Text a person reads in a string that may hold IML: what is outside {{...}} and the quoted text inside it. */
function visibleText(value) {
  if (typeof value !== 'string') return '';
  const literals = [];
  const outside = value.replace(/\{\{([\s\S]*?)\}\}/g, (_, expression) => {
    for (const [, text] of expression.matchAll(/'([^']*)'/g)) literals.push(text);
    return ' ';
  });
  return [outside, ...literals].join(' ');
}

function collect() {
  const texts = []; // { where, text, isLabel }
  const add = (where, text, isLabel = false) => {
    if (typeof text === 'string' && text.trim()) texts.push({ where, text: visibleText(text), isLabel });
  };

  for (const list of parameterLists()) {
    eachParam(list.params, (param, path) => {
      const where = `${list.path} ${[...path, param.name].join('.')}`;
      add(where, param.label, true);
      add(where, param.help);
      add(where, param.text);
      add(where, param.title, true);
      if (param.labels) Object.values(param.labels).forEach(l => add(where, l, true));
      const options = Array.isArray(param.options) ? param.options : [];
      for (const option of options) {
        add(where, option.label, true);
        add(where, option.description);
        for (const inner of option.options ?? []) add(where, inner.label, true);
      }
    });
  }

  for (const [type, components] of Object.entries(manifest.components)) {
    for (const [id, component] of Object.entries(components)) {
      add(`${type} ${id}`, component.label, true);
      add(`${type} ${id}`, component.description);
    }
  }
  for (const group of readCode(manifest.generalCodeFiles.groups)) add('groups', group.label, true);
  for (const file of codeFiles().filter(f => f.key === 'scopeList')) {
    for (const [scope, text] of Object.entries(readCode(file.path))) add(`${file.path} ${scope}`, text);
  }

  // Error messages, connection labels, option labels from RPCs and webhook names.
  for (const file of codeFiles().filter(f => ['communication', 'attach', 'detach', 'base'].includes(f.key))) {
    const spec = readCode(file.path);
    for (const request of isOauthCommunication(spec) ? Object.values(spec) : [spec].flat()) {
      const response = request.response ?? {};
      for (const [status, spec] of Object.entries(response.error ?? {})) {
        add(`${file.path} error ${status}`, typeof spec === 'string' ? spec : spec.message);
      }
      if (response.metadata) add(`${file.path} metadata`, response.metadata.value);
      if (response.valid?.message) add(`${file.path} valid`, response.valid.message);
      if (response.output?.label) add(`${file.path} option label`, response.output.label, true);
      if (typeof request.body?.name === 'string') add(`${file.path} webhook name`, request.body.name);
    }
  }

  add('README.md', readText(manifest.generalCodeFiles.readme));
  return texts;
}

const texts = collect();

test('the words are collected from every kind of visible text', () => {
  assert.ok(texts.filter(t => t.isLabel).length > 500, 'too few labels found');
  assert.ok(texts.some(t => t.where.includes('error 401')));
  assert.ok(texts.some(t => t.text.includes('Cleo Board ended this connection')), 'the OAuth messages are read');
  assert.ok(texts.some(t => t.where.includes('pmt.webhooks')), 'the scope list is read');
  assert.ok(texts.some(t => t.where === 'README.md'));
});

test('no glossary word is put aside: issue, task, state, stage, sprint or user', () => {
  // Task is the name of a sub ticket type, so it may be an option and be named as the one used when none is picked.
  const subTicketType = t =>
    t.where.includes('add-sub-ticket') && t.where.endsWith('subTicketType') && (t.text === 'Task' || t.text === 'What kind of small work it is. Task when empty.');
  const found = texts.filter(t => BANNED.test(t.text) && !subTicketType(t)).map(t => `${t.where}: ${t.text.match(BANNED)[0]}`);
  assert.deepEqual(found, []);
});

test('no long dashes and no semicolons', () => {
  const found = texts.filter(t => DASHES.test(t.text) || t.text.includes(';')).map(t => `${t.where}: ${t.text}`);
  assert.deepEqual(found, []);
});

test('labels are in sentence case', () => {
  const found = [];
  for (const { where, text, isLabel } of texts) {
    if (!isLabel) continue;
    const words = text.trim().split(/\s+/);
    if (/^[a-z]/.test(words[0])) found.push(`${where}: ${text}`);
    for (const word of words.slice(1)) {
      const bare = word.replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, '');
      if (/^[A-Z]/.test(bare) && !CAPITALISED.has(bare)) found.push(`${where}: ${text}`);
    }
  }
  assert.deepEqual([...new Set(found)], []);
});

test('help text and descriptions are sentences that end with a full stop', () => {
  const found = [];
  for (const list of parameterLists()) {
    eachParam(list.params, (param, path) => {
      if (param.help && !/[.]$/.test(param.help.trim())) found.push(`${list.path} ${[...path, param.name].join('.')}`);
    });
  }
  for (const [id, module] of Object.entries(manifest.components.module)) {
    if (!/[.]$/.test(module.description)) found.push(`module ${id}`);
  }
  assert.deepEqual(found, []);
});

test('the setup page and the readme name every module, as Make shows it', () => {
  const page = readFileSync(join(appDir, '..', '..', 'docs', 'make-setup.html'), 'utf8');
  const readme = readText(manifest.generalCodeFiles.readme).replace(/\s+/g, ' ');
  const cells = [...page.matchAll(/<tr><td>((?:Watch|Get|Create|Update|Move|Add|Report|Search|Make) [^<]*)<\/td>/g)];
  const listed = cells.flatMap(([, cell]) => cell.split(/, | and (?=Watch )/));
  const labels = Object.values(manifest.components.module).map(m => m.label);
  assert.deepEqual([...listed].sort(), [...labels].sort());
  for (const label of labels) assert.ok(readme.includes(`**${label}**`), `the readme leaves out ${label}`);
});
