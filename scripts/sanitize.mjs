#!/usr/bin/env node
// Sanitizes raw n8n workflow exports so they are safe to publish.
//
//   workflows/raw/*.json   (YOUR exports, git-ignored, never committed)
//        |
//        v   node scripts/sanitize.mjs
//   workflows/*.json       (clean copies, safe to commit)
//
// What it removes or replaces:
//   - credentials blocks (ids + names) on every node
//   - instance/workflow/webhook/version ids, timestamps, pinned test data
//   - Slack channel ids, Airtable base/table/record ids, Stripe keys & price ids
//   - Google Calendar ids, Railway / n8n cloud URLs, e-mail addresses
//   - API keys / bearer tokens / long secret-looking strings
//   - ids that point at other workflows (you re-link them after import)
// It then runs the leak scanner and fails if anything suspicious is left.

import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanText } from './scan.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rawDir = join(root, 'workflows', 'raw');
const outDir = join(root, 'workflows');
const credDoc = join(root, 'docs', 'credentials-required.md');

if (!existsSync(rawDir)) {
  console.error('Missing workflows/raw/. Export your workflows from n8n into that folder first.');
  process.exit(1);
}

// Airtable table ids -> readable labels, so a downloader can tell WHICH table each
// node uses (Leads / Activities / ...). Labels come from n8n's own cachedResultName.
const tableNames = new Map(); // tbl id -> table name (from raw exports)
const tableLabels = new Map(); // tbl id -> LABEL used in placeholders
let unknownTables = 0;

function collectTableNames(value) {
  if (Array.isArray(value)) return value.forEach(collectTableNames);
  if (value && typeof value === 'object') {
    if (typeof value.value === 'string' && /^tbl[A-Za-z0-9]{14}$/.test(value.value) && typeof value.cachedResultName === 'string') {
      tableNames.set(value.value, value.cachedResultName);
    }
    Object.values(value).forEach(collectTableNames);
  }
}

function tableLabel(id) {
  if (tableLabels.has(id)) return tableLabels.get(id);
  const name = tableNames.get(id);
  const label = name ? name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') : `UNKNOWN_${++unknownTables}`;
  tableLabels.set(id, label);
  return label;
}

// Ordered so the most specific patterns win.
const REPLACEMENTS = [
  [/\bsk_(live|test)_[A-Za-z0-9]{10,}\b/g, 'REPLACE_WITH_STRIPE_SECRET_KEY'],
  [/\b(pk|rk)_(live|test)_[A-Za-z0-9]{10,}\b/g, 'REPLACE_WITH_STRIPE_KEY'],
  [/\bwhsec_[A-Za-z0-9]{10,}\b/g, 'REPLACE_WITH_STRIPE_WEBHOOK_SECRET'],
  [/\bprice_[A-Za-z0-9]{10,}\b/g, 'REPLACE_WITH_STRIPE_PRICE_ID'],
  [/\bprod_[A-Za-z0-9]{10,}\b/g, 'REPLACE_WITH_STRIPE_PRODUCT_ID'],
  [/\bsk-[A-Za-z0-9_-]{20,}\b/g, 'REPLACE_WITH_API_KEY'],
  [/\bAIza[0-9A-Za-z_-]{30,}\b/g, 'REPLACE_WITH_API_KEY'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, 'REPLACE_WITH_SLACK_TOKEN'],
  [/\b(pat|key)[A-Za-z0-9]{10,}\.[A-Za-z0-9]{20,}\b/g, 'REPLACE_WITH_AIRTABLE_TOKEN'],
  [/\bghp_[A-Za-z0-9]{30,}\b/g, 'REPLACE_WITH_GITHUB_TOKEN'],
  [/Bearer\s+[A-Za-z0-9._~+\/=-]{12,}/g, 'Bearer REPLACE_WITH_TOKEN'],
  [/\bapp(?!endAttribution\b)[A-Za-z0-9]{14}\b/g, 'REPLACE_WITH_AIRTABLE_BASE_ID'],
  [/\btbl[A-Za-z0-9]{14}\b/g, (m) => `REPLACE_WITH_AIRTABLE_TABLE_ID_${tableLabel(m)}`],
  [/\brec[A-Za-z0-9]{14}\b/g, 'REPLACE_WITH_AIRTABLE_RECORD_ID'],
  [/\bfld[A-Za-z0-9]{14}\b/g, 'REPLACE_WITH_AIRTABLE_FIELD_ID'],
  [/\b[a-f0-9]{40,}@group\.calendar\.google\.com\b/g, 'REPLACE_WITH_CALENDAR_ID@group.calendar.google.com'],
  [/\b[A-Za-z0-9._%+-]+@group\.calendar\.google\.com\b/g, 'REPLACE_WITH_CALENDAR_ID@group.calendar.google.com'],
  [/https?:\/\/[A-Za-z0-9.-]+\.up\.railway\.app/g, 'https://YOUR-N8N-HOST'],
  [/https?:\/\/[A-Za-z0-9.-]+\.app\.n8n\.cloud/g, 'https://YOUR-N8N-HOST'],
  [/\/(?:webhook|webhook-test)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '/webhook/REPLACE_WITH_WEBHOOK_PATH'],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (m) =>
    /^(user|lead|agent|you|name|email)@example\.(com|org)$/i.test(m) || m.endsWith('@group.calendar.google.com')
      ? m
      : 'you@example.com'],
  [/https?:\/\/calendly\.com\/[A-Za-z0-9_\/-]+/g, 'https://calendly.com/YOUR-LINK'],
  [/("?(?:assistantId|phoneNumberId)"?\s*[:=]\s*"?)[0-9a-fA-F-]{20,}/g, (m, p) => p + 'REPLACE_WITH_VAPI_ID'],
  [/\bphone_number_id\b\s*[:=]\s*\d{10,}/g, 'phone_number_id: REPLACE_ME'],
];

const DROP_TOP_LEVEL = [
  'id', 'versionId', 'activeVersionId', 'activeVersion', 'pinData', 'staticData', 'meta',
  'createdAt', 'updatedAt', 'shared', 'homeProject', 'scopes', 'triggerInfo', 'parentFolderId',
  'isArchived', 'active', 'triggerCount', 'nodeCount', 'canExecute', 'tags', 'nodeGroups',
];

const credentialTypes = new Map(); // workflow -> Set(types)

function cleanString(s) {
  let out = s;
  for (const [re, rep] of REPLACEMENTS) out = out.replace(re, rep);
  return out;
}

function walk(value) {
  if (typeof value === 'string') return cleanString(value);
  if (Array.isArray(value)) return value.map(walk);
  if (value && typeof value === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(value)) {
      // Slack channel picker: { channelId: { value: "C0123...", cachedResultName: "name" } }
      if (k === 'channelId' && v && typeof v === 'object' && !Array.isArray(v)) {
        o[k] = { ...v, mode: 'id', value: 'REPLACE_WITH_SLACK_CHANNEL_ID' };
        delete o[k].cachedResultName;
        continue;
      }
      if ((k === 'assistantId' || k === 'phoneNumberId') && typeof v === 'string' && !v.startsWith('=')) {
        o[k] = 'REPLACE_WITH_VAPI_ID';
        continue;
      }
      o[k] = walk(v);
    }
    return o;
  }
  return value;
}

function cleanNode(node, wfName) {
  const n = { ...node };
  if (n.credentials) {
    const set = credentialTypes.get(wfName) ?? new Set();
    for (const type of Object.keys(n.credentials)) set.add(`${type} (${n.type})`);
    credentialTypes.set(wfName, set);
    delete n.credentials; // you pick your own credential after import
  }
  delete n.webhookId;
  // Links to other workflows must be re-pointed after import.
  if (n.type === 'n8n-nodes-base.executeWorkflow' && n.parameters?.workflowId) {
    const wid = n.parameters.workflowId;
    n.parameters = {
      ...n.parameters,
      workflowId:
        typeof wid === 'object'
          ? { __rl: true, mode: 'list', value: 'REPLACE_WITH_WORKFLOW_ID', cachedResultName: wid.cachedResultName ?? '' }
          : 'REPLACE_WITH_WORKFLOW_ID',
    };
  }
  return walk(n);
}

function cleanWorkflow(wf) {
  const name = wf.name ?? 'workflow';
  const out = {};
  for (const [k, v] of Object.entries(wf)) {
    if (DROP_TOP_LEVEL.includes(k)) continue;
    if (k === 'nodes') out.nodes = v.map((n) => cleanNode(n, name));
    else out[k] = walk(v);
  }
  // Error-workflow pointer is an internal id; user re-links it.
  if (out.settings?.errorWorkflow) out.settings.errorWorkflow = 'REPLACE_WITH_ERROR_WORKFLOW_ID';
  if (out.settings?.timezone === undefined && wf.settings?.timezone) out.settings.timezone = wf.settings.timezone;
  return out;
}

mkdirSync(outDir, { recursive: true });
const files = readdirSync(rawDir).filter((f) => f.endsWith('.json') && f !== 'table-names.json');
if (!files.length) {
  console.error('workflows/raw/ has no .json files. Export your workflows from n8n first.');
  process.exit(1);
}

// Optional: workflows/raw/table-names.json  { "tblXXXXXXXXXXXXXX": "Appointments", ... }
// n8n only stores a table's name on some nodes. This file (git-ignored, lives in raw/) names the rest
// WITHOUT putting real ids in the repo.
const namesFile = join(rawDir, 'table-names.json');
if (existsSync(namesFile)) {
  for (const [id, name] of Object.entries(JSON.parse(readFileSync(namesFile, 'utf8')))) tableNames.set(id, name);
}

// Pass 1: learn which table id is which table, across ALL exports.
for (const file of files) collectTableNames(JSON.parse(readFileSync(join(rawDir, file), 'utf8')));

let failed = false;
for (const file of files) {
  const parsed = JSON.parse(readFileSync(join(rawDir, file), 'utf8'));
  const list = Array.isArray(parsed) ? parsed : [parsed.workflow ?? parsed];
  list.forEach((wf, i) => {
    const clean = cleanWorkflow(wf);
    const text = JSON.stringify(clean, null, 2) + '\n';
    const findings = scanText(text);
    const outName = list.length > 1 ? `${basename(file, '.json')}-${i + 1}.json` : file;
    if (findings.length) {
      failed = true;
      console.error(`\n[BLOCKED] ${outName} still looks sensitive:`);
      findings.forEach((f) => console.error(`  - ${f}`));
      return; // do NOT write a dirty file
    }
    writeFileSync(join(outDir, outName), text);
    console.log(`[ok] ${outName}`);
  });
}

// Auto-generate the list of credentials a user must create.
const lines = [
  '# Credentials you need to create',
  '',
  'Auto-generated by `scripts/sanitize.mjs`. The workflows ship with **no** credentials. After importing, open each node that shows a red credential warning and select (or create) your own.',
  '',
];
for (const [wf, set] of credentialTypes) {
  lines.push(`## ${wf}`, '');
  [...set].sort().forEach((t) => lines.push(`- ${t}`));
  lines.push('');
}
writeFileSync(credDoc, lines.join('\n'));

// Auto-generate a find-and-replace guide from the placeholders that are actually present.
const counts = new Map();
for (const f of readdirSync(outDir).filter((x) => x.endsWith('.json'))) {
  const text = readFileSync(join(outDir, f), 'utf8');
  for (const m of text.match(/REPLACE_[A-Z0-9_]+|YOUR-N8N-HOST|YOUR-LINK/g) ?? []) counts.set(m, (counts.get(m) ?? 0) + 1);
}
const ph = [
  '# Placeholders to replace',
  '',
  'Auto-generated by `scripts/sanitize.mjs`. Fastest way: open each file in `workflows/` in a text editor (VS Code: **Ctrl+Shift+H** to replace across all files), replace each placeholder below with your own value, **then** import into n8n. Do not commit your filled-in copies.',
  '',
  '| Placeholder | Occurrences | Replace with |',
  '|---|---|---|',
];
const hint = (p) =>
  p === 'REPLACE_WITH_AIRTABLE_BASE_ID' ? 'Your Airtable base id (starts with `app`)'
  : p.startsWith('REPLACE_WITH_AIRTABLE_TABLE_ID_') ? `The id of your **${p.replace('REPLACE_WITH_AIRTABLE_TABLE_ID_', '').replace(/_/g, ' ')}** table (starts with `+'`tbl`'+`)`
  : p === 'REPLACE_WITH_SLACK_CHANNEL_ID' ? 'Your Slack channel id'
  : p === 'REPLACE_WITH_STRIPE_PRICE_ID' ? 'Your Stripe test-mode Price id'
  : p.startsWith('REPLACE_WITH_CALENDAR_ID') ? 'Your Google Calendar id'
  : p === 'REPLACE_WITH_WORKFLOW_ID' ? 'Leave. Re-select the target workflow in n8n after import'
  : p === 'REPLACE_WITH_ERROR_WORKFLOW_ID' ? 'Leave. Set Settings, Error workflow, to Engine 8 after import'
  : p === 'REPLACE_WITH_VAPI_ID' ? 'Ignore (parked, disabled Vapi node)'
  : p === 'YOUR-N8N-HOST' ? 'Your public n8n URL (no trailing slash)'
  : p === 'YOUR-LINK' ? 'Your Calendly link path'
  : 'See README';
for (const [p, c] of [...counts].sort()) ph.push(`| \`${p}\` | ${c} | ${hint(p)} |`);
ph.push('', '> Airtable table placeholders are named after the table each node used, so you can tell them apart. Get the ids from Airtable: open the table and copy the `tbl...` part of the URL.', '');
writeFileSync(join(root, 'docs', 'placeholders.md'), ph.join('\n'));

if (failed) {
  console.error('\nSome files were blocked. Fix the raw export or extend the patterns in scripts/sanitize.mjs, then re-run.');
  process.exit(1);
}
console.log('\nDone. Review workflows/*.json, then commit.');
