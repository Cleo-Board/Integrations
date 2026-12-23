'use strict';

const { call } = require('../api');
const { has, required } = require('../words');
const sample = require('../samples/ticket');

// Zapier uses the first ticket, or every one of them when the person asks for several results.
const MOST_RESULTS = 25;

async function perform(z, bundle) {
  const input = bundle.inputData;
  const params = { search: required(z, input.text, 'Give the text to look for.'), limit: MOST_RESULTS };
  if (has(input.team)) {
    params.team = String(input.team).trim();
  }
  const response = await call(z, 'listTickets', { params });
  return response.data.items;
}

module.exports = {
  key: 'find_ticket_by_text',
  noun: 'Ticket',
  display: {
    label: 'Find Ticket By Text',
    description: 'Finds tickets by words in their title, summary or ticket key, the last changed first.',
  },
  operation: {
    inputFields: [
      {
        key: 'text',
        label: 'Text',
        required: true,
        type: 'string',
        helpText: 'The title, summary or ticket key must hold this text as it is written here. Capitals do not matter.',
      },
      {
        key: 'team',
        label: 'Team',
        required: false,
        dynamic: 'team_list.value.label',
        helpText: 'Look only at the tickets of this team. Every team when empty.',
      },
    ],
    perform,
    sample,
  },
};
