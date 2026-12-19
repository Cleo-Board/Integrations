'use strict';

// Custom fields as Zapier input fields. Where Cleo Board can list a ticket's custom fields, each becomes its own field,
// keyed cf_{fieldType}_{id} so perform knows how to write its value. Otherwise one key and value field takes custom
// field ids and values.

const { call } = require('./api');
const { SUB_TYPES, TICKET_TYPES, has, isOn } = require('./words');

const KEY = /^cf_([A-Za-z]+)_(.+)$/;

const FALLBACK_FIELD = {
  key: 'customFields',
  label: 'Custom fields',
  dict: true,
  required: false,
  helpText:
    "Each custom field's id, and its value written as text, such as 12.5, true, 2026-12-15 or one of its options. " +
    'Pick a team and a ticket type to get each custom field as a field of its own instead.',
};

function inputFieldFor(field, { required }) {
  const input = {
    key: `cf_${field.fieldType}_${field.id}`,
    label: field.name,
    required: Boolean(required && field.isRequired),
  };
  if (field.description) {
    input.helpText = field.description.slice(0, 1000);
  }
  switch (field.fieldType) {
    case 'DropDown':
    case 'RadioButtons':
      if (field.options && field.options.length > 0) {
        input.choices = field.options;
      } else {
        input.type = 'string';
      }
      break;
    case 'Checkbox':
      input.type = 'boolean';
      break;
    case 'Date':
    case 'DateTime':
      input.type = 'datetime';
      break;
    case 'Number':
      input.type = 'number';
      break;
    case 'AreaText':
    case 'Html':
      input.type = 'text';
      break;
    default:
      input.type = 'string';
  }
  return input;
}

function knownTicketType(value) {
  return TICKET_TYPES.some(t => t.value === value);
}

/**
 * The custom fields a ticket on this team with this ticket type carries, as input fields, or the key and value field
 * when Cleo Board cannot list them, such as when the team is mapped from an earlier step.
 */
async function customFieldInputs(z, { team, ticketType, subType, required }) {
  if (!has(team) || !knownTicketType(ticketType) || (SUB_TYPES[ticketType] && !has(subType))) {
    return [FALLBACK_FIELD];
  }
  const params = { ticketType };
  if (SUB_TYPES[ticketType]) {
    params.subType = subType;
  }
  const response = await call(z, 'listCustomFields', { path: { team }, params, allow: [400, 404] });
  if (response.status >= 400) {
    return [FALLBACK_FIELD];
  }
  return ((response.data && response.data.items) || []).map(field => inputFieldFor(field, { required }));
}

/** A value written the way its field type is, always as text. */
function textFor(value, fieldType) {
  if (fieldType === 'Checkbox') {
    return isOn(value) ? 'true' : 'false';
  }
  if (Array.isArray(value)) {
    return value.map(String).join(', ');
  }
  const text = String(value).trim();
  if (fieldType === 'Date' && /^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.slice(0, 10);
  }
  return text;
}

/** The customFields to send, from the cf_ fields and the key and value field. Empty values are left out. */
function customFieldValues(inputData) {
  const values = [];
  for (const [key, value] of Object.entries(inputData || {})) {
    const match = KEY.exec(key);
    if (match && has(value)) {
      values.push({ fieldId: match[2], value: textFor(value, match[1]) });
    }
  }
  const pairs = inputData && inputData.customFields;
  if (pairs && typeof pairs === 'object' && !Array.isArray(pairs)) {
    for (const [fieldId, value] of Object.entries(pairs)) {
      if (has(fieldId) && has(value)) {
        values.push({ fieldId: fieldId.trim(), value: textFor(value) });
      }
    }
  }
  return values;
}

module.exports = { FALLBACK_FIELD, customFieldInputs, customFieldValues, inputFieldFor, knownTicketType, textFor };
