'use strict';

const { listAll } = require('../api');
const { required } = require('../words');
const sample = require('../samples/team');

/** 0 for the team with exactly this key, 1 for exactly this name, 2 for a team that only holds the text. */
function distance(team, text) {
  const same = value => String(value || '').toLowerCase() === text.toLowerCase();
  if (same(team.key)) {
    return 0;
  }
  return same(team.name) ? 1 : 2;
}

async function perform(z, bundle) {
  const search = required(z, bundle.inputData.text, "Give the team's name or key.");
  const teams = await listAll(z, 'listTeams', { params: { search } });
  // Zapier uses the first result, so the closest match goes first.
  return teams.sort((a, b) => distance(a, search) - distance(b, search));
}

module.exports = {
  key: 'find_team',
  noun: 'Team',
  display: {
    label: 'Find Team',
    description: 'Finds teams by their name or key, an exact match first.',
  },
  operation: {
    inputFields: [
      {
        key: 'text',
        label: 'Team name or key',
        required: true,
        type: 'string',
        helpText: 'All or part of the name or key, such as `eng`. Capitals do not matter.',
      },
    ],
    perform,
    sample,
  },
};
