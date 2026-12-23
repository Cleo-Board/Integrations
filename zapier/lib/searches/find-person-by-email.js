'use strict';

const { call } = require('../api');
const { required } = require('../words');
const sample = require('../samples/person');

async function perform(z, bundle) {
  const email = required(z, bundle.inputData.email, 'Give the email address the person signs in with.');
  const response = await call(z, 'listPeople', { params: { email } });
  return response.data.items;
}

module.exports = {
  key: 'find_person_by_email',
  noun: 'Person',
  display: {
    label: 'Find Person By Email',
    description: 'Finds the person who signs in to Cleo Board with an email address, such as to assign a ticket to them.',
  },
  operation: {
    inputFields: [
      {
        key: 'email',
        label: 'Email',
        required: true,
        type: 'string',
        helpText:
          'The whole email address the person signs in with. The person who connected Cleo Board needs the View accounts permission.',
      },
    ],
    perform,
    sample,
  },
};
