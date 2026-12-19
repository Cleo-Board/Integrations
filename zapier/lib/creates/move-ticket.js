'use strict';

const { call } = require('../api');
const { DISCARD_REASONS, TICKET_KEY_HELP, WORKFLOW_STATUSES, has } = require('../words');
const sample = require('../samples/ticket');

/** Discard reason and note: required for Discarded, left out for the other workflow statuses. */
function discardFields(z, bundle) {
  const workflowStatus = bundle.inputData && bundle.inputData.workflowStatus;
  const known = WORKFLOW_STATUSES.some(s => s.value === workflowStatus);
  if (known && workflowStatus !== 'Discarded') {
    return [];
  }
  return [
    {
      key: 'discardReason',
      label: 'Discard reason',
      required: workflowStatus === 'Discarded',
      choices: DISCARD_REASONS,
      helpText: 'Why the work will not happen. Needed to move a ticket to Discarded.',
    },
    {
      key: 'discardNote',
      label: 'Discard note',
      required: false,
      type: 'text',
      helpText: 'More about why the ticket is discarded, as plain text.',
    },
  ];
}

async function perform(z, bundle) {
  const input = bundle.inputData;
  const body = { workflowStatus: input.workflowStatus };
  if (has(input.customStatus)) {
    body.customStatus = input.customStatus;
  }
  if (input.workflowStatus === 'Discarded') {
    if (!has(input.discardReason)) {
      throw new z.errors.Error('Pick a discard reason to move a ticket to Discarded.', 'InvalidInput', 400);
    }
    body.discardReason = input.discardReason;
    if (has(input.discardNote)) {
      body.discardNote = input.discardNote;
    }
  }
  const response = await call(z, 'moveTicket', { path: { ticket: input.ticket }, body });
  return response.data;
}

module.exports = {
  key: 'move_ticket',
  noun: 'Ticket',
  display: {
    label: 'Move Ticket',
    description: 'Moves a ticket to another workflow status, under the same rules as a move on its board.',
  },
  operation: {
    inputFields: [
      { key: 'ticket', label: 'Ticket key', required: true, type: 'string', helpText: TICKET_KEY_HELP },
      {
        key: 'workflowStatus',
        label: 'Workflow status',
        required: true,
        choices: WORKFLOW_STATUSES,
        altersDynamicFields: true,
        helpText: 'Where to move the ticket. A blocked ticket, a full column or an open sub ticket can refuse the move.',
      },
      {
        key: 'customStatus',
        label: 'Custom status',
        required: false,
        type: 'string',
        helpText: "One of the team's own columns inside that workflow status, by its label. Leave empty for the first one.",
      },
      discardFields,
    ],
    perform,
    sample,
  },
};
