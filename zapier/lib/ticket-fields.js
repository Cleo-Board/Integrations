'use strict';

// Input fields shared by Create ticket and Update ticket.

const { SUB_TYPES, TICKET_TYPES, allSubTypes } = require('./words');
const { knownTicketType } = require('./custom-fields');

function ticketTypeField({ required }) {
  return {
    key: 'ticketType',
    label: 'Ticket type',
    required,
    choices: TICKET_TYPES,
    altersDynamicFields: true,
    helpText: 'Why the ticket exists.',
  };
}

/** Sub-type, offered with the sub-types of the ticket type picked, none when it takes none, or all when it is mapped. */
function subTypeField({ required }) {
  return (z, bundle) => {
    const ticketType = bundle.inputData && bundle.inputData.ticketType;
    if (SUB_TYPES[ticketType]) {
      const label = TICKET_TYPES.find(t => t.value === ticketType).label;
      return [
        {
          key: 'subType',
          label: 'Sub-type',
          required,
          choices: SUB_TYPES[ticketType],
          altersDynamicFields: true,
          helpText: `The kind of ${label} ticket.`,
        },
      ];
    }
    if (knownTicketType(ticketType)) {
      return [];
    }
    return [
      {
        key: 'subType',
        label: 'Sub-type',
        required: false,
        choices: allSubTypes(),
        altersDynamicFields: true,
        helpText: 'Product quality, Feature and Technical tickets need one. The other ticket types take none.',
      },
    ];
  };
}

const assigneesField = ({ replaces }) => ({
  key: 'assigneeIds',
  label: 'Assignees',
  required: false,
  list: true,
  dynamic: 'person_list.id.label',
  search: 'find_person_by_email.id',
  helpText: replaces
    ? 'Everybody the ticket is assigned to from now on. People left out are unassigned. Leave empty to keep the assignees as they are.'
    : 'The people to assign the ticket to.',
});

module.exports = { assigneesField, subTypeField, ticketTypeField };
