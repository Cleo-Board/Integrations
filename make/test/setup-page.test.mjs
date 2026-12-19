// docs/make-setup.html, the page people at a company follow to connect Cleo Board to Make: one file with nothing
// fetched, the agreed sections in order, the glossary's words, and messages that are the app's own.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { appDir, codeFiles } from './helpers.mjs';

const page = readFileSync(join(appDir, '..', '..', 'docs', 'make-setup.html'), 'utf8');
const visible = page
  .replace(/<style>[\s\S]*?<\/style>/, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&[a-z]+;/g, ' ');

const SECTIONS = [
  'Before you start',
  'Add the Cleo Board app',
  'Connect your account',
  'Your first scenario',
  'Triggers and actions',
  'What you will see in Cleo Board',
  'Turn it off or disconnect',
  'Troubleshooting',
  'Limits',
  'Help',
];

test('it is one standalone page: inline style, light and dark, no scripts and nothing fetched', () => {
  assert.match(page, /^<!DOCTYPE html>/);
  assert.ok(!/<script/i.test(page), 'no scripts');
  assert.ok(!/<link\b/i.test(page) && !/@import|url\(/i.test(page), 'no outside styles or fonts');
  assert.ok(!/<img\b|\bsrc=/i.test(page), 'no images');
  assert.match(page, /@media \(prefers-color-scheme: dark\)/);
  for (const colour of ['#5748c7', '#a78bfa', '#0d0d2b', '#f5f5f9']) assert.ok(page.includes(colour), `brand colour ${colour}`);
  assert.ok(!page.includes('\r'), 'LF');
});

test('the headings are the agreed ones, in order', () => {
  assert.deepEqual([...page.matchAll(/<h1>([^<]*)<\/h1>/g)].map(m => m[1]), ['Connect Cleo Board to Make']);
  assert.deepEqual([...page.matchAll(/<h2>([^<]*)<\/h2>/g)].map(m => m[1]), SECTIONS);
});

test('the words: no long dashes, no semicolons, nothing the glossary puts aside', () => {
  assert.ok(!/[–—]/.test(visible), 'long dash');
  assert.ok(!visible.includes(';'), 'semicolon');
  const banned = visible.match(/\b(issues?|tasks?|states?|stages?|sprints?|users?|cleo board address)\b/gi);
  assert.equal(banned, null, `put aside: ${banned}`);
});

test('the public API address, Sign in with Cleo Board first, and the contacts', () => {
  assert.ok(visible.includes('api.staging.cleoboard.com'));
  assert.ok(!/https:\/\/staging\.cleoboard\.com/.test(page), 'the address people open Cleo Board at is not the public API address');
  assert.ok(visible.indexOf('Sign in with Cleo Board') < visible.indexOf('With a personal access token'));
  assert.ok(page.includes('mailto:support@cleoboard.com'));
  assert.ok(page.includes('https://github.com/Cleo-Board/Integrations'));
});

test('every message in the troubleshooting table is one the app shows', () => {
  const app = codeFiles()
    .filter(f => f.path.endsWith('.jsonc'))
    .map(f => readFileSync(join(appDir, f.path), 'utf8'))
    .join('\n');
  const table = page.slice(page.indexOf('<h2>Troubleshooting</h2>'), page.indexOf('<h2>Limits</h2>'));
  const messages = [...table.matchAll(/<tr><td>([^<]*)<\/td>/g)].map(m => m[1]).filter(m => !m.startsWith('A message'));
  assert.ok(messages.length >= 6, `only ${messages.length} messages`);
  for (const message of messages) assert.ok(app.includes(message.replaceAll('&#39;', "'")), `the app never shows: ${message}`);
});
