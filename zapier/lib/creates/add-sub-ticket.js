'use strict';

const { call } = require('../api');
const { SUB_TICKET_TYPES, TICKET_KEY_HELP, has, listOf } = require('../words');
const sample = require('../samples/sub-ticket');

async function perform(z, bundle) {
  const input = bundle.inputData;
  const body = { title: input.title };
  if (has(input.subTicketType)) {
    body.subTicketType = input.subTicketType;
  }
  if (has(input.description)) {
    body.description = input.description;
  }
  const assigneeIds = listOf(input.assigneeIds);
  if (assigneeIds.length > 0) {
    body.assigneeIds = assigneeIds;
  }
  const response = await call(z, 'addSubTicket', { path: { ticket: input.ticket }, body });
  return response.data;
}

module.exports = {
  key: 'add_sub_ticket',
  noun: 'Sub Ticket',
  display: {
    label: 'Add Sub Ticket',
    description: 'Adds a sub ticket to a ticket.',
  },
  operation: {
    inputFields: [
      { key: 'ticket', label: 'Ticket key', required: true, type: 'string', helpText: TICKET_KEY_HELP },
      {
        key: 'title',
        label: 'Title',
        required: true,
        type: 'string',
        helpText: 'What has to be done, in a few words.',
      },
      {
        key: 'subTicketType',
        label: 'Sub ticket type',
        required: false,
        choices: SUB_TICKET_TYPES,
        helpText: 'What kind of small work it is. Task when empty.',
      },
      {
        key: 'description',
        label: 'Description',
        required: false,
        type: 'text',
        helpText: 'More about the work.',
      },
      {
        key: 'assigneeIds',
        label: 'Assignees',
        required: false,
        list: true,
        dynamic: 'person_list.id.label',
        search: 'find_person_by_email.id',
        helpText: 'The people to assign the sub ticket to.',
      },
    ],
    perform,
    sample,
  },
};
