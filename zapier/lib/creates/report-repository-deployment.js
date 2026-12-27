'use strict';

const { call } = require('../api');
const { REPOSITORY_DEPLOYMENT_STATUSES, has, listOf } = require('../words');
const sample = require('../samples/repository-deployment');

const TEXT_FIELDS = ['team', 'repository', 'commit', 'environment', 'status', 'title', 'url', 'deployedAt'];

/** A live percentage as the number Cleo Board takes, since a mapped one may come as text. */
function percentage(z, value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 100) {
    throw new z.errors.Error('Give the live percentage as a whole number from 0 to 100.', 'InvalidValue', 400);
  }
  return number;
}

async function perform(z, bundle) {
  const input = bundle.inputData;
  const body = {};
  for (const field of TEXT_FIELDS) {
    if (has(input[field])) {
      body[field] = String(input[field]).trim();
    }
  }
  for (const field of ['tickets', 'pullRequests']) {
    const values = listOf(input[field]);
    if (values.length > 0) {
      body[field] = values;
    }
  }
  if (has(input.livePercentage)) {
    body.livePercentage = percentage(z, input.livePercentage);
  }
  const response = await call(z, 'createRepositoryDeployment', { body });
  return response.data;
}

module.exports = {
  key: 'report_repository_deployment',
  noun: 'Repository Deployment',
  display: {
    label: 'Report Repository Deployment',
    description: 'Reports a deployment your own system made, so the completed tickets in it go live.',
  },
  operation: {
    inputFields: [
      {
        key: 'team',
        label: 'Team',
        required: false,
        dynamic: 'team_list.value.label',
        helpText:
          "Only this team's tickets go live. Leave it empty for every team's tickets, which needs Manage inbound " +
          'webhooks in Cleo Board.',
      },
      {
        key: 'repository',
        label: 'Repository',
        required: false,
        type: 'string',
        helpText:
          'The connected repository, such as acme/checkout, or its web address. Needed for a commit, and for pull ' +
          'requests given by number.',
      },
      {
        key: 'commit',
        label: 'Commit',
        required: false,
        type: 'string',
        helpText:
          'The full id of the deployed commit. The completed tickets whose pull requests it contains go live, when a ' +
          'live rule of the repository counts deployments reported by another system.',
      },
      {
        key: 'tickets',
        label: 'Tickets',
        required: false,
        list: true,
        type: 'string',
        helpText: 'The keys of the tickets it carries, such as eng-142. Up to 200.',
      },
      {
        key: 'pullRequests',
        label: 'Pull requests',
        required: false,
        list: true,
        type: 'string',
        helpText: 'The pull requests it carries, by web address, or by number in the repository. Up to 200.',
      },
      {
        key: 'environment',
        label: 'Environment',
        required: false,
        type: 'string',
        helpText: 'Where it was deployed to. Production when empty.',
      },
      {
        key: 'status',
        label: 'Status',
        required: false,
        choices: REPOSITORY_DEPLOYMENT_STATUSES,
        helpText: 'How it went. Success when empty. A failed one changes no ticket.',
      },
      {
        key: 'livePercentage',
        label: 'Live percentage',
        required: false,
        type: 'integer',
        helpText: 'The share of people it reached, from 0 to 100. 100 when empty.',
      },
      {
        key: 'title',
        label: 'Title',
        required: false,
        type: 'string',
        helpText: 'What it is called where it ran, such as a build number.',
      },
      {
        key: 'url',
        label: 'Web address',
        required: false,
        type: 'string',
        helpText: 'Its page where it ran. Kept only when it starts with https.',
      },
      {
        key: 'deployedAt',
        label: 'Deployed at',
        required: false,
        type: 'datetime',
        helpText: 'When it was deployed. Now when empty.',
      },
    ],
    perform,
    sample,
  },
};
