'use strict';

const { call } = require('../api');
const { customFieldInputs, customFieldValues, knownTicketType } = require('../custom-fields');
const { assigneesField, subTypeField, ticketTypeField } = require('../ticket-fields');
const { SUB_TYPES, has, listOf } = require('../words');
const sample = require('../samples/ticket');

async function perform(z, bundle) {
  const input = bundle.inputData;
  const body = {
    team: String(input.team).trim(),
    title: input.title,
    ticketType: input.ticketType,
  };
  // A sub-type goes only with a ticket type that takes one, or one Zapier mapped and the app cannot know.
  if (has(input.subType) && (SUB_TYPES[input.ticketType] || !knownTicketType(input.ticketType))) {
    body.subType = input.subType;
  }
  if (has(input.summary)) {
    body.summary = input.summary;
  }
  if (has(input.descriptionHtml)) {
    body.descriptionHtml = input.descriptionHtml;
  }
  const assigneeIds = listOf(input.assigneeIds);
  if (assigneeIds.length > 0) {
    body.assigneeIds = assigneeIds;
  }
  const customFields = customFieldValues(input);
  if (customFields.length > 0) {
    body.customFields = customFields;
  }
  const response = await call(z, 'createTicket', { body });
  return response.data;
}

module.exports = {
  key: 'create_ticket',
  noun: 'Ticket',
  display: {
    label: 'Create Ticket',
    description: "Creates a ticket in a team's Triage.",
  },
  operation: {
    inputFields: [
      {
        key: 'team',
        label: 'Team',
        required: true,
        dynamic: 'team_list.value.label',
        altersDynamicFields: true,
        helpText: 'The team that will own the ticket.',
      },
      {
        key: 'title',
        label: 'Title',
        required: true,
        type: 'string',
        helpText: 'What the ticket delivers, in a few words.',
      },
      ticketTypeField({ required: true }),
      subTypeField({ required: true }),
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
        helpText: 'The description as HTML, such as `<p>Guest checkout</p>`. Anything unsafe is taken out.',
      },
      assigneesField({ replaces: false }),
      (z, bundle) =>
        customFieldInputs(z, {
          team: bundle.inputData.team,
          ticketType: bundle.inputData.ticketType,
          subType: bundle.inputData.subType,
          required: true,
        }),
    ],
    perform,
    sample,
  },
};
