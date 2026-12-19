'use strict';

const { call } = require('../api');
const { TICKET_KEY_HELP, has } = require('../words');
const sample = require('../samples/comment');

async function perform(z, bundle) {
  const input = bundle.inputData;
  const body = { contentHtml: input.contentHtml };
  if (has(input.section)) {
    body.section = input.section;
  }
  if (has(input.replyToCommentId)) {
    body.replyToCommentId = String(input.replyToCommentId).trim();
  }
  const response = await call(z, 'addComment', { path: { ticket: input.ticket }, body });
  return response.data;
}

module.exports = {
  key: 'add_comment',
  noun: 'Comment',
  display: {
    label: 'Add Comment',
    description: 'Adds a comment to a ticket.',
  },
  operation: {
    inputFields: [
      { key: 'ticket', label: 'Ticket key', required: true, type: 'string', helpText: TICKET_KEY_HELP },
      {
        key: 'contentHtml',
        label: 'Comment',
        required: true,
        type: 'text',
        helpText: 'The comment as HTML, such as `<p>Deployed to staging.</p>`. Anything unsafe is taken out.',
      },
      {
        key: 'section',
        label: 'Discussion section',
        required: false,
        type: 'string',
        helpText: 'The discussion section to comment in, such as RAG. General when empty.',
      },
      {
        key: 'replyToCommentId',
        label: 'Reply to comment id',
        required: false,
        type: 'string',
        helpText: 'The id of the comment to reply to. Leave empty to start a new thread.',
      },
    ],
    perform,
    sample,
  },
};
