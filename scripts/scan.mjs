#!/usr/bin/env node
// Leak scanner. Run directly (`npm run scan`) to scan the repo, or used by
// sanitize.mjs and the pre-commit hook. Exits 1 if anything suspicious is found.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const PATTERNS = [
  ['Stripe secret/restricted key', /\b[sr]k_(live|test)_[A-Za-z0-9]{10,}/],
  ['Stripe webhook secret', /\bwhsec_[A-Za-z0-9]{10,}/],
  ['OpenAI-style key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{30,}/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Airtable token', /\bpat[A-Za-z0-9]{10,}\.[A-Za-z0-9]{20,}/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Bearer token', /Bearer\s+(?!REPLACE)[A-Za-z0-9._~+\/=-]{20,}/],
  ['Airtable base id', /\bapp(?!endAttribution\b)[A-Za-z0-9]{14}\b/],
  ['Airtable table id', /\btbl[A-Za-z0-9]{14}\b/],
  ['Slack channel id', /"(?:value|channelId)"\s*:\s*"C[A-Z0-9]{8,}"/],
  ['Stripe price id', /\bprice_[A-Za-z0-9]{10,}/],
  ['Railway / n8n cloud URL', /https?:\/\/[A-Za-z0-9.-]+\.(?:up\.railway\.app|app\.n8n\.cloud)/],
  ['Credential id block', /"credentials"\s*:\s*\{/],
  ['Real e-mail address', /\b[A-Za-z0-9._%+-]+@(?!example\.(?:com|org)\b)(?!group\.calendar)[A-Za-z0-9-]+\.[A-Za-z]{2,}\b/],
  ['Personal Calendly link', /calendly\.com\/(?!YOUR-LINK)[A-Za-z0-9_\/-]+/],
  ['Vapi assistant/phone id', /"(?:assistantId|phoneNumberId)"\s*:\s*"(?!REPLACE|=)[0-9a-fA-F-]{20,}"/],
  ['Hard-coded secret assignment', /(?:api[_-]?key|secret|password|token)["']?\s*[:=]\s*["'][A-Za-z0-9._\/+=-]{16,}["']/i],
];

export function scanText(text) {
  const hits = [];
  for (const [label, re] of PATTERNS) {
    const m = text.match(re);
    if (m) hits.push(`${label}: ${m[0].slice(0, 6)}… (redacted)`);
  }
  return hits;
}

const SKIP_DIRS = new Set(['.git', 'node_modules', 'raw']);
const SKIP_FILES = new Set(['scan.mjs', 'sanitize.mjs', 'package-lock.json']);

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (!SKIP_FILES.has(name)) acc.push(p);
  }
  return acc;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  let bad = 0;
  for (const file of walk(root)) {
    if (!/\.(json|md|mjs|js|ts|txt|yml|yaml|env|sh)$/i.test(file) && !file.endsWith('pre-commit')) continue;
    const hits = scanText(readFileSync(file, 'utf8'));
    if (hits.length) {
      bad++;
      console.error(`\n[LEAK?] ${relative(root, file)}`);
      hits.forEach((h) => console.error(`  - ${h}`));
    }
  }
  if (bad) {
    console.error(`\n${bad} file(s) look sensitive. Do NOT commit until fixed.`);
    process.exit(1);
  }
  console.log('Scan clean: no secrets or personal identifiers found.');
}
