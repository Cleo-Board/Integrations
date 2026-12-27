'use strict';

// The Cleo Board app for Zapier. docs/design.md in this repo sets out what it offers and why.

const { version } = require('./package.json');
const { version: platformVersion } = require('zapier-platform-core');

const { authentication } = require('./lib/authentication');
const { addPublicApiAddressAndToken, raiseRefusals } = require('./lib/api');
const { hookTriggers } = require('./lib/triggers/webhooks');
const { teamList, projectList, personList } = require('./lib/triggers/lists');
const createTicket = require('./lib/creates/create-ticket');
const updateTicket = require('./lib/creates/update-ticket');
const moveTicket = require('./lib/creates/move-ticket');
const addComment = require('./lib/creates/add-comment');
const addSubTicket = require('./lib/creates/add-sub-ticket');
const reportRepositoryDeployment = require('./lib/creates/report-repository-deployment');
const findTicket = require('./lib/searches/find-ticket');
const findTicketByText = require('./lib/searches/find-ticket-by-text');
const findPersonByEmail = require('./lib/searches/find-person-by-email');
const findTeam = require('./lib/searches/find-team');

const byKey = items => Object.fromEntries(items.map(item => [item.key, item]));

module.exports = {
  version,
  platformVersion,

  authentication,
  beforeRequest: [addPublicApiAddressAndToken],
  afterResponse: [raiseRefusals],

  flags: {
    // Let raiseRefusals see a 429, so the ThrottledError carries Cleo Board's message as well as Retry-After.
    throwForThrottlingEarly: false,
    // Input reaches perform as Zapier has it, and the app leaves out empty values itself (words.has, words.listOf).
    cleanInputData: false,
  },

  triggers: byKey([...hookTriggers, teamList, projectList, personList]),
  creates: byKey([createTicket, updateTicket, moveTicket, addComment, addSubTicket, reportRepositoryDeployment]),
  searches: byKey([findTicket, findTicketByText, findPersonByEmail, findTeam]),
};
