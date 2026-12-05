// Regenerates js/app/queue-seed.js from queue/fission-factory.json.
// Run: node tools/make-queue-seed.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const q = JSON.parse(readFileSync(new URL('../queue/fission-factory.json', import.meta.url), 'utf8'));
writeFileSync(new URL('../js/app/queue-seed.js', import.meta.url),
  `'use strict';\n// Generated from queue/fission-factory.json by tools/make-queue-seed.mjs. Edit the JSON, not this file.\nwindow.PS = window.PS || {};\nwindow.PS.SEED_QUEUE = ${JSON.stringify(q)};\n`);
