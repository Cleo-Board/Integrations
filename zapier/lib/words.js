'use strict';

// The values Cleo Board takes, with the words shown for them. design.md "Actions" sets these out.

/** A dropdown choice. Zapier still requires sample, the same as value. */
const choice = (value, label) => ({ value, sample: value, label });

const TICKET_TYPES = [
  choice('Investigation', 'Investigation'),
  choice('ProductQuality', 'Product quality'),
  choice('Feature', 'Feature'),
  choice('Technical', 'Technical'),
  choice('ActionItem', 'Action item'),
  choice('Support', 'Support'),
];

/** The sub-types each ticket type takes. A ticket type left out takes none. */
const SUB_TYPES = {
  ProductQuality: [
    choice('Defect', 'Defect'),
    choice('ChangeRequest', 'Change request'),
  ],
  Feature: [
    choice('POC', 'POC'),
    choice('MVP', 'MVP'),
    choice('Improvement', 'Improvement'),
  ],
  Technical: [
    choice('TechOther', 'Tech other'),
    choice('TechFoundations', 'Tech foundations'),
    choice('TechDebt', 'Tech debt'),
    choice('TechInvestment', 'Tech investment'),
  ],
};

/** Every workflow status a ticket can be moved to. Transferring is set by a ticket transfer and never offered. */
const WORKFLOW_STATUSES = [
  choice('ColdStorage', 'Cold Storage'),
  choice('Triage', 'Triage'),
  choice('Backlog', 'Backlog'),
  choice('Selected', 'Selected'),
  choice('InProgress', 'In Progress'),
  choice('Completed', 'Completed'),
  choice('Discarded', 'Discarded'),
];

const DISCARD_REASONS = [
  choice('WontDo', "Won't do"),
  choice('Duplicate', 'Duplicate'),
];

/** Every sub ticket type a person can pick. Suggestion is made by agents only, so it is never offered. */
const SUB_TICKET_TYPES = [
  choice('Task', 'Task'),
  choice('Bug', 'Bug'),
  choice('Development', 'Development'),
  choice('Testing', 'Testing'),
  choice('SolutionDesign', 'Solution design'),
  choice('Documentation', 'Documentation'),
  choice('Collaboration', 'Collaboration'),
  choice('Investigation', 'Investigation'),
  choice('Review', 'Review'),
];

/** How a repository deployment went. */
const REPOSITORY_DEPLOYMENT_STATUSES = [
  choice('Success', 'Success'),
  choice('Failure', 'Failure'),
  choice('RolledBack', 'Rolled back'),
];

const TICKET_KEY_HELP = 'The ticket key, such as eng-142, or the ticket id.';

/** Every sub-type of every ticket type, for when the ticket type is not known yet. */
function allSubTypes() {
  return Object.entries(SUB_TYPES).flatMap(([type, subTypes]) =>
    subTypes.map(s => choice(s.value, `${s.label} (${TICKET_TYPES.find(t => t.value === type).label})`)),
  );
}

/** A switch's value from Zapier, which may come as a boolean or as text. */
function isOn(value) {
  return value === true || ['true', 'yes', 'on', '1'].includes(String(value).trim().toLowerCase());
}

/** Whether Zapier passed a value for a field: not missing and not empty text. */
function has(value) {
  return value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');
}

/** A search's text without the spaces around it. Refuses an empty one, which would find everything. */
function required(z, value, message) {
  if (!has(value)) {
    throw new z.errors.Error(message, 'MissingValue', 400);
  }
  return String(value).trim();
}

/** A list field's values: an array, or text split on commas when a person typed or mapped several into one. */
function listOf(value) {
  if (!has(value)) {
    return [];
  }
  const items = Array.isArray(value) ? value : String(value).split(',');
  return items.map(v => String(v).trim()).filter(v => v !== '');
}

module.exports = {
  choice,
  DISCARD_REASONS,
  REPOSITORY_DEPLOYMENT_STATUSES,
  SUB_TICKET_TYPES,
  SUB_TYPES,
  TICKET_KEY_HELP,
  TICKET_TYPES,
  WORKFLOW_STATUSES,
  allSubTypes,
  has,
  isOn,
  listOf,
  required,
};
