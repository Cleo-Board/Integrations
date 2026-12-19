'use strict';

// The copies of the contract the app runs with, made by scripts/copy-contract.mjs, because a pushed app cannot read
// outside its own folder.

const events = require('./contract/events.json');
const samples = require('./contract/samples.json');

module.exports = { events, samples };
