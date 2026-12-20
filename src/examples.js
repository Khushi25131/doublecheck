'use strict';
/**
 * Built-in examples. Each folder holds a problem, an AI-style solution with a
 * realistic bug (or a correct one), and pre-generated reference programs and
 * test generator so the demo runs fully offline, without an API key.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.resolve(__dirname, '..', 'examples');

function read(p) {
  return fs.readFileSync(p, 'utf8');
}

function loadExample(slug) {
  if (!/^[\w-]+$/.test(slug)) return null;
  const dir = path.join(DIR, slug);
  if (!fs.existsSync(path.join(dir, 'meta.json'))) return null;
  const meta = JSON.parse(read(path.join(dir, 'meta.json')));
  const solFile = fs.existsSync(path.join(dir, 'solution.java')) ? 'solution.java' : 'solution.js';
  return {
    slug,
    title: meta.title,
    language: meta.language,
    style: meta.style,
    expect: meta.expect,
    bug: meta.bug,
    teaches: meta.teaches,
    problem: read(path.join(dir, 'problem.md')),
    code: read(path.join(dir, solFile)),
    preset: {
      spec: JSON.parse(read(path.join(dir, 'spec.json'))),
      refA: read(path.join(dir, 'refA.js')),
      refB: read(path.join(dir, 'refB.js')),
      generator: read(path.join(dir, 'generator.js')),
    },
  };
}

function listExamples() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR)
    .filter((d) => fs.existsSync(path.join(DIR, d, 'meta.json')))
    .sort()
    .map((slug) => {
      const e = loadExample(slug);
      return { slug, title: e.title, language: e.language, style: e.style, expect: e.expect, teaches: e.teaches };
    });
}

/** The preset is used only when the user did not edit the example. */
function presetFor(slug, problem, code) {
  const e = loadExample(slug);
  if (!e) return null;
  const norm = (s) => String(s || '').replace(/\r\n/g, '\n').trim();
  if (norm(e.problem) !== norm(problem) || norm(e.code) !== norm(code)) return null;
  return e.preset;
}

module.exports = { loadExample, listExamples, presetFor, EXAMPLES_DIR: DIR };
