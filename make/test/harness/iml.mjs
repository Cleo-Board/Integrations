// A small interpreter for the part of Make's IML the app's definitions use, so the tests can run them. It is not
// Make's: it follows Make's documentation for templates, operators and these functions, and nothing more.
//
// A string that is one {{expression}} and nothing else keeps the expression's type (an array stays an array). Any
// other string with {{...}} in it is text.

import { createHash, randomUUID } from 'node:crypto';

export const UNDEFINED = undefined;

const FUNCTIONS = {
  if: (cond, yes, no) => (truthy(cond) ? yes : no),
  ifempty: (value, fallback) => (isEmpty(value) ? fallback : value),
  replace: (text, search, replacement) => {
    if (text === undefined || text === null) return text;
    const regex = /^\/(.*)\/([gimsuy]*)$/s.exec(search);
    const pattern = regex ? new RegExp(regex[1], regex[2]) : search;
    return String(text).replace(pattern, () => replacement ?? '');
  },
  map: (array, key) => (Array.isArray(array) ? array.map(item => get(item, key)) : []),
  contains: (container, value) =>
    Array.isArray(container) ? container.includes(value) : typeof container === 'string' && container.includes(value),
  toCollection: (array, key, value) =>
    Array.isArray(array) ? Object.fromEntries(array.map(item => [get(item, key), get(item, value)])) : undefined,
  first: array => (Array.isArray(array) ? array[0] : undefined),
  join: (array, separator) => (Array.isArray(array) ? array.join(separator) : undefined),
  length: value => (value === undefined || value === null ? 0 : value.length),
  lower: text => (text === undefined || text === null ? text : String(text).toLowerCase()),
  // sha256(text, encoding): hex by default, or base64 or latin1.
  sha256: (text, encoding = 'hex') => createHash('sha256').update(String(text ?? ''), 'utf8').digest(encoding),
  // Make's PKCE example writes base64url(sha256(verifier, 'base64')), so base64url is read as turning base64 into the
  // base64url alphabet with no padding. Make documents no more than that example.
  base64url: text =>
    text === undefined || text === null ? text : String(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  addSeconds: (date, amount) => addTime(date, amount * 1000),
  addMinutes: (date, amount) => addTime(date, amount * 60_000),
  addDays: (date, amount) => addTime(date, amount * 86_400_000),
};

function addTime(date, milliseconds) {
  const time = toTime(date);
  return Number.isNaN(time) ? undefined : new Date(time + milliseconds);
}

/** A date, or text holding one as Make keeps it in a connection's data, as milliseconds. */
function toTime(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') return Date.parse(value);
  return Number.NaN;
}

function compareDates(a, b) {
  return a instanceof Date || b instanceof Date ? [toTime(a), toTime(b)] : [a, b];
}

const KEYWORDS = { true: true, false: false, null: null, undefined: undefined, emptystring: '', emptyarray: [] };

export function isEmpty(value) {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function truthy(value) {
  return !(value === undefined || value === null || value === false || value === '' || value === 0);
}

function get(object, path) {
  return String(path)
    .split('.')
    .reduce((value, key) => (value === undefined || value === null ? undefined : value[key]), object);
}

/** Evaluates every template in a value: strings, and the strings inside arrays and objects. */
export function evaluate(value, context) {
  if (typeof value === 'string') return evaluateString(value, context);
  if (Array.isArray(value)) return value.map(v => evaluate(v, context));
  if (value && typeof value === 'object') {
    // The key {{...}} spreads its collection into the object, as Make documents for its universal module.
    return Object.fromEntries(
      Object.entries(value).flatMap(([k, v]) => (k === '{{...}}' ? Object.entries(evaluate(v, context) ?? {}) : [[k, evaluate(v, context)]])),
    );
  }
  return value;
}

function evaluateString(text, context) {
  const whole = /^\{\{([\s\S]*)\}\}$/.exec(text);
  if (whole && !whole[1].includes('}}')) return evaluateExpression(whole[1], context);
  return text.replace(/\{\{([\s\S]*?)\}\}/g, (_, expression) => {
    const value = evaluateExpression(expression, context);
    if (value === undefined || value === null) return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  });
}

export function evaluateExpression(source, context) {
  const parser = new Parser(tokenize(source));
  const node = parser.expression();
  if (!parser.done()) throw new SyntaxError(`Unexpected ${parser.peek().value} in {{${source}}}`);
  return run(node, context);
}

// ---------------------------------------------------------------------------------------------------------------

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i += 1;
    } else if (ch === "'" || ch === '"') {
      let value = '';
      i += 1;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\') i += 1;
        value += source[i];
        i += 1;
      }
      if (i >= source.length) throw new SyntaxError(`Unterminated string in {{${source}}}`);
      i += 1;
      tokens.push({ type: 'string', value });
    } else if (ch === '`') {
      const end = source.indexOf('`', i + 1);
      tokens.push({ type: 'name', value: source.slice(i + 1, end) });
      i = end + 1;
    } else if (/[0-9]/.test(ch)) {
      const m = /^[0-9]+(\.[0-9]+)?/.exec(source.slice(i));
      tokens.push({ type: 'number', value: Number(m[0]) });
      i += m[0].length;
    } else if (/[A-Za-z_$]/.test(ch)) {
      const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(source.slice(i));
      tokens.push({ type: 'name', value: m[0] });
      i += m[0].length;
    } else {
      const op = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||'].find(o => source.startsWith(o, i)) ?? ch;
      if (!'===!==!=<=>=&&||+-*/%<>!().,='.includes(op)) throw new SyntaxError(`Unexpected ${op} in {{${source}}}`);
      tokens.push({ type: 'op', value: op });
      i += op.length;
    }
  }
  return tokens;
}

const BINARY = [
  ['||'],
  ['&&'],
  ['=', '==', '===', '!=', '!=='],
  ['<', '<=', '>', '>='],
  ['+', '-'],
  ['*', '/', '%'],
];

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.at = 0;
  }
  peek() {
    return this.tokens[this.at];
  }
  done() {
    return this.at >= this.tokens.length;
  }
  take(value) {
    const token = this.peek();
    if (token?.type === 'op' && token.value === value) {
      this.at += 1;
      return true;
    }
    return false;
  }
  expect(value) {
    if (!this.take(value)) throw new SyntaxError(`Expected ${value}`);
  }
  expression(level = 0) {
    if (level === BINARY.length) return this.unary();
    let left = this.expression(level + 1);
    for (;;) {
      const token = this.peek();
      if (token?.type !== 'op' || !BINARY[level].includes(token.value)) return left;
      this.at += 1;
      left = { kind: 'binary', op: token.value, left, right: this.expression(level + 1) };
    }
  }
  unary() {
    if (this.take('!')) return { kind: 'not', operand: this.unary() };
    if (this.take('-')) return { kind: 'negate', operand: this.unary() };
    return this.postfix(this.primary());
  }
  primary() {
    const token = this.tokens[this.at++];
    if (!token) throw new SyntaxError('Unexpected end');
    if (token.type === 'string' || token.type === 'number') return { kind: 'literal', value: token.value };
    if (token.type === 'op' && token.value === '(') {
      const inner = this.expression();
      this.expect(')');
      return inner;
    }
    if (token.type === 'name') {
      if (this.take('(')) {
        const args = [];
        if (!this.take(')')) {
          do args.push(this.expression());
          while (this.take(','));
          this.expect(')');
        }
        return { kind: 'call', name: token.value, args };
      }
      if (Object.hasOwn(KEYWORDS, token.value)) return { kind: 'literal', value: KEYWORDS[token.value] };
      return { kind: 'variable', name: token.value };
    }
    throw new SyntaxError(`Unexpected ${token.value}`);
  }
  postfix(node) {
    while (this.take('.')) {
      const token = this.tokens[this.at++];
      if (token?.type !== 'name') throw new SyntaxError('Expected a name after .');
      node = { kind: 'member', object: node, name: token.value };
    }
    return node;
  }
}

function run(node, context) {
  switch (node.kind) {
    case 'literal':
      return Array.isArray(node.value) ? [] : node.value;
    case 'variable':
      // uuid is a new one each time it is read. now is the context's own when a test sets one.
      if (node.name === 'uuid' && !Object.hasOwn(context, 'uuid')) return randomUUID();
      if (node.name === 'now' && !Object.hasOwn(context, 'now')) return new Date();
      return context[node.name];
    case 'member': {
      const object = run(node.object, context);
      return object === undefined || object === null ? undefined : object[node.name];
    }
    case 'not':
      return !truthy(run(node.operand, context));
    case 'negate':
      return -run(node.operand, context);
    case 'call': {
      const fn = FUNCTIONS[node.name];
      if (!fn) throw new Error(`The test interpreter does not know the IML function ${node.name}().`);
      return fn(...node.args.map(a => run(a, context)));
    }
    case 'binary': {
      if (node.op === '&&') {
        const left = run(node.left, context);
        return truthy(left) ? run(node.right, context) : left;
      }
      if (node.op === '||') {
        const left = run(node.left, context);
        return truthy(left) ? left : run(node.right, context);
      }
      const [a, b] = compareDates(run(node.left, context), run(node.right, context));
      switch (node.op) {
        case '+':
          return typeof a === 'string' || typeof b === 'string' ? `${a ?? ''}${b ?? ''}` : a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          return a / b;
        case '%':
          return a % b;
        case '=':
        case '==':
        case '===':
          return a === b;
        case '!=':
        case '!==':
          return a !== b;
        case '<':
          return a < b;
        case '<=':
          return a <= b;
        case '>':
          return a > b;
        case '>=':
          return a >= b;
      }
    }
  }
  throw new Error(`Cannot run ${node.kind}`);
}

/** Every IML function name a value's templates call, to check the interpreter knows them all. */
export function functionsUsed(value, found = new Set()) {
  if (typeof value === 'string') {
    for (const [, expression] of value.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
      const withoutStrings = expression.replace(/'[^']*'|"[^"]*"/g, "''");
      for (const [, name] of withoutStrings.matchAll(/([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) found.add(name);
    }
  } else if (Array.isArray(value)) value.forEach(v => functionsUsed(v, found));
  else if (value && typeof value === 'object') Object.values(value).forEach(v => functionsUsed(v, found));
  return found;
}

export const knownFunctions = new Set(Object.keys(FUNCTIONS));
