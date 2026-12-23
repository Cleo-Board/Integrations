import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { appDir } from '../scripts/generate.mjs';
import { manifest, readCode } from './harness/runtime.mjs';

export { appDir, manifest, readCode };

/** Every file in src/, as a path relative to it with forward slashes. */
export function appFiles(dir = appDir, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) appFiles(path, found);
    else found.push(relative(appDir, path).split(sep).join('/'));
  }
  return found.sort();
}

/** Every code file makecomapp.json names: { type, id, key, path }, the general ones with type 'general'. */
export function codeFiles() {
  const files = Object.entries(manifest.generalCodeFiles)
    .filter(([, path]) => path)
    .map(([key, path]) => ({ type: 'general', id: key, key, path }));
  for (const [type, components] of Object.entries(manifest.components)) {
    for (const [id, component] of Object.entries(components)) {
      for (const [key, path] of Object.entries(component.codeFiles)) if (path) files.push({ type, id, key, path });
    }
  }
  return files;
}

/** The directives of an OAuth connection's communication, which hold its requests. */
export const OAUTH_DIRECTIVES = ['preauthorize', 'authorize', 'token', 'refresh', 'info', 'invalidate'];

export const isOauthCommunication = spec =>
  spec !== null && typeof spec === 'object' && !Array.isArray(spec) && OAUTH_DIRECTIVES.some(d => d in spec);

/**
 * Every HTTP request to the public API in the app: { where, method, url, request }. Of Sign in with Cleo Board's,
 * only info calls the public API: authorize, token and refresh go to the OAuth addresses, which oauth.test.mjs checks.
 * The universal module is left out: the person using it types its path, method and body.
 */
export function requests() {
  const found = [];
  for (const file of codeFiles()) {
    if (!['communication', 'attach', 'detach'].includes(file.key)) continue;
    if (file.type === 'webhook' && file.key === 'communication') continue; // a receiver, not a request
    if (file.type === 'module' && manifest.components.module[file.id].moduleType === 'universal') continue;
    const spec = readCode(file.path);
    const list = isOauthCommunication(spec) ? [{ ...spec.info, method: spec.info.method ?? 'GET' }] : [spec].flat();
    for (const request of list) {
      if (request && request.url !== undefined) {
        found.push({ where: `${file.type} ${file.id} ${file.key}`, method: request.method ?? 'GET', url: request.url, request });
      }
    }
  }
  return found;
}

/** A request's path in the public API, with each {{...}} as a {parameter}. */
export function apiPath(url) {
  const path = url.replace(/\{\{[\s\S]*?\}\}/g, '{p}');
  const at = path.indexOf('/api/public/v1');
  return at >= 0 ? path.slice(at + '/api/public/v1'.length) : path;
}

/** Every parameter list in the app, with where it is. */
export function parameterLists() {
  return codeFiles()
    .filter(f => ['params', 'staticParams', 'mappableParams', 'interface'].includes(f.key))
    .map(f => ({ ...f, params: readCode(f.path) }));
}

export function eachParam(params, visit, path = []) {
  if (!Array.isArray(params)) return;
  for (const param of params) {
    if (!param || typeof param !== 'object') continue;
    visit(param, path);
    if (Array.isArray(param.spec)) eachParam(param.spec, visit, [...path, param.name]);
    else if (param.spec && typeof param.spec === 'object') {
      visit(param.spec, [...path, param.name]);
      if (Array.isArray(param.spec.spec)) eachParam(param.spec.spec, visit, [...path, param.name]);
    }
    const options = Array.isArray(param.options) ? param.options : param.options?.store;
    if (Array.isArray(options)) {
      for (const option of options) {
        if (Array.isArray(option.nested)) eachParam(option.nested, visit, [...path, param.name]);
        if (Array.isArray(option.options)) for (const o of option.options) if (Array.isArray(o.nested)) eachParam(o.nested, visit, path);
      }
    }
    if (Array.isArray(param.options?.nested)) eachParam(param.options.nested, visit, [...path, param.name]);
  }
}

export function readText(path) {
  return readFileSync(join(appDir, path), 'utf8');
}
