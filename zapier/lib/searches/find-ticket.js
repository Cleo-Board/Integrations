'use strict';

const { call } = require('../api');
const { TICKET_KEY_HELP } = require('../words');
const sample = require('../samples/ticket');

async function perform(z, bundle) {
  // 404 is "no ticket found", which Zapier shows as a search that found nothing, not an error.
  const response = await call(z, 'getTicket', { path: { ticket: bundle.inputData.ticket }, allow: [404] });
  return response.status === 404 ? [] : [response.data];
}

module.exports = {
  key: 'find_ticket',
  noun: 'Ticket',
  display: {
    label: 'Find Ticket',
    description: 'Finds a ticket by its ticket key or id.',
  },
  operation: {
    inputFields: [{ key: 'ticket', label: 'Ticket key or id', required: true, type: 'string', helpText: TICKET_KEY_HELP }],
    perform,
    sample,
  },
};
