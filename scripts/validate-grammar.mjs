#!/usr/bin/env node
// Checks every Grammar Academy lesson in src/grammar/content against the schema in
// src/grammar/types.ts: all the lesson's theory parts present and well-formed.
// The exercises live on the server and are checked there:
//   cd backend && .venv/bin/python manage.py load_grammar --check
// Run: npm run validate:grammar
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'grammar');
const ROOT = join(SRC, 'content');

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const FORM_KINDS = ['positive', 'negative', 'question', 'short-answer', 'other'];
const MIN = { explanationUz: 2, rules: 3, formulas: 1, examples: 6, mistakes: 3 };

const errors = [];
const ids = new Set();
let count = 0;
const perLevel = Object.fromEntries(LEVELS.map((l) => [l, 0]));

const str = (v) => typeof v === 'string' && v.trim().length > 0;
const strList = (v) => Array.isArray(v) && v.length > 0 && v.every(str);

function checkExample(e, where, err) {
  if (!e || !str(e.en) || !str(e.uz)) err(`${where}: example needs "en" and "uz"`);
}

for (const levelDir of readdirSync(ROOT).sort()) {
  const dir = join(ROOT, levelDir);
  if (!statSync(dir).isDirectory()) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const where = `${levelDir}/${file}`;
    const err = (m) => errors.push(`${where} — ${m}`);
    let lesson;
    try {
      lesson = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    } catch (e) {
      err(`invalid JSON: ${e.message}`);
      continue;
    }
    count++;
    const m = lesson.meta ?? {};
    const id = basename(file, '.json');
    if (m.id !== id) err(`meta.id "${m.id}" must equal the file name "${id}"`);
    if (!/^(a1|a2|b1|b2|c1|c2)-[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) err('id must look like "b1-present-perfect"');
    if (!LEVELS.includes(m.level) || m.level.toLowerCase() !== levelDir || !id.startsWith(levelDir + '-')) err('level, folder and id prefix must agree');
    if (ids.has(id)) err('duplicate id');
    ids.add(id);
    if (LEVELS.includes(m.level)) perLevel[m.level]++;
    for (const k of ['title', 'titleUz', 'summary']) if (!str(m[k])) err(`meta.${k} missing`);
    if (!Number.isInteger(m.order) || m.order < 1) err('meta.order must be a positive integer');
    if (!Number.isInteger(m.minutes) || m.minutes < 1) err('meta.minutes must be a positive integer');
    if (!strList(m.tags)) err('meta.tags missing');

    if (!str(lesson.intro?.en) || !str(lesson.intro?.uz)) err('intro needs "en" and "uz"');
    if (!strList(lesson.explanationUz) || lesson.explanationUz.length < MIN.explanationUz) err(`explanationUz needs ${MIN.explanationUz}+ paragraphs`);
    if (!strList(lesson.rules) || lesson.rules.length < MIN.rules) err(`rules needs ${MIN.rules}+ items`);
    if (!Array.isArray(lesson.formulas) || lesson.formulas.length < MIN.formulas || !lesson.formulas.every((f) => str(f.label) && str(f.pattern)))
      err('formulas need label and pattern');
    if (!Array.isArray(lesson.forms)) err('forms must be a list (empty when not applicable)');
    else lesson.forms.forEach((f, i) => {
      if (!FORM_KINDS.includes(f.kind) || !str(f.label) || !str(f.pattern) || !Array.isArray(f.examples) || !f.examples.length) err(`forms[${i}] incomplete`);
      else f.examples.forEach((e, j) => checkExample(e, `forms[${i}].examples[${j}]`, err));
    });
    if (!Array.isArray(lesson.examples) || lesson.examples.length < MIN.examples) err(`examples needs ${MIN.examples}+`);
    else lesson.examples.forEach((e, i) => checkExample(e, `examples[${i}]`, err));
    if (!Array.isArray(lesson.mistakes) || lesson.mistakes.length < MIN.mistakes || !lesson.mistakes.every((x) => str(x.wrong) && str(x.right) && str(x.whyUz)))
      err(`mistakes needs ${MIN.mistakes}+ with wrong/right/whyUz`);
    for (const part of ['practice', 'assessment'])
      if (part in lesson) err(`"${part}" does not belong here: exercises live on the server (backend/apps/grammar/content)`);
  }
}

// Tracks (src/grammar/tracks/*.json) only order existing lessons
const TRACKS = join(SRC, 'tracks');
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
let trackCount = 0;
for (const file of readdirSync(TRACKS).filter((f) => f.endsWith('.json'))) {
  const where = `tracks/${file}`;
  const err = (m) => errors.push(`${where} — ${m}`);
  let track;
  try {
    track = JSON.parse(readFileSync(join(TRACKS, file), 'utf8'));
  } catch (e) {
    err(`invalid JSON: ${e.message}`);
    continue;
  }
  trackCount++;
  for (const k of ['id', 'title', 'titleUz', 'introUz']) if (!nonEmpty(track[k])) err(`missing ${k}`);
  if (!Array.isArray(track.tipsUz) || !track.tipsUz.every(nonEmpty)) err('tipsUz must be a list of strings');
  if (!Array.isArray(track.stages) || !track.stages.length) {
    err('needs at least one stage');
    continue;
  }
  const used = new Set();
  track.stages.forEach((stage, si) => {
    for (const k of ['id', 'title', 'titleUz']) if (!nonEmpty(stage[k])) err(`stages[${si}] missing ${k}`);
    if (!Array.isArray(stage.steps) || !stage.steps.length) return err(`stages[${si}] has no steps`);
    stage.steps.forEach((step, i) => {
      const at = `stages[${si}].steps[${i}]`;
      if (!ids.has(step.lessonId)) err(`${at}: unknown lesson "${step.lessonId}"`);
      if (used.has(step.lessonId)) err(`${at}: lesson "${step.lessonId}" is listed twice`);
      used.add(step.lessonId);
      if (!nonEmpty(step.whyUz)) err(`${at}: missing whyUz`);
      if (!nonEmpty(step.taskUz)) err(`${at}: missing taskUz`);
      if (!Array.isArray(step.phrases) || step.phrases.length < 2 || !step.phrases.every((p) => nonEmpty(p?.en) && nonEmpty(p?.uz)))
        err(`${at}: needs 2+ phrases, each with en and uz`);
    });
  });
}

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\n${errors.length} problem(s) in ${count} lesson(s).`);
  process.exit(1);
}
console.log(`Grammar content OK: ${count} lessons (${LEVELS.map((l) => `${l} ${perLevel[l]}`).join(', ')}), ${trackCount} track(s).`);
