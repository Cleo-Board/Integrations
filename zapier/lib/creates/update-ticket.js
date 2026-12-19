'use strict';

const { call } = require('../api');
const { FALLBACK_FIELD, customFieldInputs, customFieldValues, knownTicketType } = require('../custom-fields');
const { assigneesField, subTypeField, ticketTypeField } = require('../ticket-fields');
const { SUB_TYPES, TICKET_KEY_HELP, has, listOf } = require('../words');
const sample = require('../samples/ticket');

/** The ticket's custom fields, read from its team and ticket type when the ticket key is typed rather than mapped. */
async function customFieldsOfTicket(z, bundle) {
  const input = bundle.inputData || {};
  if (!has(input.ticket)) {
    return [FALLBACK_FIELD];
  }
  const response = await call(z, 'getTicket', { path: { ticket: input.ticket }, allow: [400, 404] });
  if (response.status >= 400) {
    return [FALLBACK_FIELD];
  }
  const ticket = response.data;
  const ticketType = knownTicketType(input.ticketType) ? input.ticketType : ticket.ticketType;
  const subType = has(input.subType) ? input.subType : ticketType === ticket.ticketType ? ticket.subType : undefined;
  return customFieldInputs(z, { team: ticket.teamKey || ticket.teamId, ticketType, subType, required: false });
}

async function perform(z, bundle) {
  const input = bundle.inputData;
  const body = {};
  for (const key of ['title', 'summary', 'descriptionHtml']) {
    if (has(input[key])) {
      body[key] = input[key];
    }
  }
  if (has(input.ticketType)) {
    body.ticketType = input.ticketType;
  }
  if (has(input.subType) && (!has(input.ticketType) || SUB_TYPES[input.ticketType] || !knownTicketType(input.ticketType))) {
    body.subType = input.subType;
  }
  const assigneeIds = listOf(input.assigneeIds);
  if (assigneeIds.length > 0) {
    body.assigneeIds = assigneeIds;
  }
  const customFields = customFieldValues(input);
  if (customFields.length > 0) {
    body.customFields = customFields;
  }
  const response = await call(z, 'updateTicket', { path: { ticket: input.ticket }, body });
  return response.data;
}

module.exports = {
  key: 'update_ticket',
  noun: 'Ticket',
  display: {
    label: 'Update Ticket',
    description: 'Changes the ticket fields you fill in, leaving the others as they are.',
  },
  operation: {
    inputFields: [
      {
        key: 'ticket',
        label: 'Ticket key',
        required: true,
        type: 'string',
        helpText: `${TICKET_KEY_HELP} Refresh the fields after typing one to get its custom fields.`,
      },
      { key: 'title', label: 'Title', required: false, type: 'string', helpText: 'What the ticket delivers, in a few words.' },
      {
        key: 'summary',
        label: 'Summary',
        required: false,
        type: 'text',
        helpText: 'A line or two of plain text saying what the ticket is about.',
      },
      {
        key: 'descriptionHtml',
        label: 'Description',
        required: false,
        type: 'text',
        helpText: 'The description as HTML. Anything unsafe is taken out.',
      },
      ticketTypeField({ required: false }),
      subTypeField({ required: false }),
      assigneesField({ replaces: true }),
      customFieldsOfTicket,
    ],
    perform,
    sample,
  },
};
