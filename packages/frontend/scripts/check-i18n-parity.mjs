#!/usr/bin/env node
/**
 * Fails when the `uk` locale chunks and the `en` chunks do not hold the same files and keys.
 * `en` and `uk` are always written together; every other locale comes from Crowdin.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHUNKS = path.join(ROOT, 'src/i18n/locales/chunks');
const BASE = 'en';
const TARGET = 'uk';

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
};

const flatten = (obj, prefix, out) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out.add(key);
  }
  return out;
};

// Map of chunk file (relative to the locale dir) to its set of flattened keys.
const load = (locale) => {
  const dir = path.join(CHUNKS, locale);
  const byFile = new Map();
  for (const f of walk(dir)) {
    byFile.set(path.relative(dir, f), flatten(JSON.parse(fs.readFileSync(f, 'utf8')), '', new Set()));
  }
  return byFile;
};

const base = load(BASE);
const target = load(TARGET);
const errors = [];

for (const [file, baseKeys] of base) {
  const targetKeys = target.get(file);
  if (!targetKeys) {
    errors.push(`${TARGET}/${file}  file missing`);
    continue;
  }
  for (const key of baseKeys) if (!targetKeys.has(key)) errors.push(`${TARGET}/${file}  missing key "${key}"`);
  for (const key of targetKeys) if (!baseKeys.has(key)) errors.push(`${TARGET}/${file}  extra key "${key}"`);
}
for (const file of target.keys())
  if (!base.has(file)) errors.push(`${TARGET}/${file}  file has no ${BASE} counterpart`);

if (errors.length) {
  console.error(errors.sort().join('\n'));
  console.error(`\n${errors.length} ${BASE}/${TARGET} parity problem(s). Change both locales together.`);
  process.exit(1);
}
console.log(`i18n ${BASE}/${TARGET} parity OK`);
