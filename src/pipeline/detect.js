'use strict';
/**
 * Deterministic code inspection: language, I/O mode, Java class layout,
 * JS function names. No LLM involved, so this never hallucinates.
 */

/** Replace comments and string/char literal contents with spaces (keeps offsets and line numbers). */
function stripComments(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const c = code[i];
    const d = code[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && code[i] !== '\n') { out += ' '; i++; }
    } else if (c === '/' && d === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) { out += code[i] === '\n' ? '\n' : ' '; i++; }
      if (i < n) { out += '  '; i += 2; }
    } else if (c === '"' || c === "'" || c === '`') {
      const q = c;
      out += q;
      i++;
      while (i < n && code[i] !== q) {
        if (code[i] === '\\') { out += '  '; i += 2; continue; }
        if (code[i] === '\n' && q !== '`') break;
        out += code[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < n) { out += q; i++; }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function detectLanguage(code) {
  const s = stripComments(code);
  const javaSignals = [
    /\bimport\s+java\./, /\bSystem\.out\./, /\bpublic\s+static\s+void\s+main\s*\(/, /\bclass\s+\w+\s*\{[\s\S]*\b(public|private|protected)\s+[\w<>\[\],\s]+\s+\w+\s*\(/,
    /\bint\[\]\s+\w+/, /\bnew\s+int\s*\[/, /\bString\[\]/, /\bList<\w+>/, /\bHashMap</,
  ];
  const jsSignals = [/\bfunction\b/, /=>/, /\bconst\s+\w+\s*=/, /\blet\s+\w+\s*=/, /\bconsole\.log\(/, /\brequire\(/, /\bvar\s+\w+\s*=\s*function/];
  const j = javaSignals.filter((r) => r.test(s)).length;
  const k = jsSignals.filter((r) => r.test(s)).length;
  return j > k ? 'java' : 'javascript';
}

/** Walk Java source and report every class with its nesting path and brace span. */
function javaClasses(stripped) {
  const classes = [];
  const stack = [];
  let pending = null;
  let depth = 0;
  const re = /\b(class|interface|enum|record)\s+([A-Za-z_]\w*)|[{}]/g;
  let m;
  while ((m = re.exec(stripped))) {
    if (m[1]) {
      // ignore ".class" literals
      if (stripped[m.index - 1] === '.') continue;
      const before = stripped.slice(Math.max(0, m.index - 60), m.index);
      pending = { name: m[2], kind: m[1], isPublic: /\bpublic\s+(?:static\s+|final\s+|abstract\s+)*$/.test(before), start: m.index };
    } else if (m[0] === '{') {
      depth++;
      if (pending) {
        const path = stack.map((c) => c.name).concat(pending.name);
        const cls = Object.assign(pending, { depth, path, binaryName: path.join('$'), topLevel: stack.length === 0, bodyStart: m.index, bodyEnd: -1 });
        classes.push(cls);
        stack.push(cls);
        pending = null;
      }
    } else {
      if (stack.length && stack[stack.length - 1].depth === depth) {
        stack.pop().bodyEnd = m.index;
      }
      depth--;
    }
  }
  return classes;
}

function enclosingClass(classes, pos) {
  let best = null;
  for (const c of classes) {
    if (c.bodyStart < pos && (c.bodyEnd === -1 || c.bodyEnd > pos)) {
      if (!best || c.depth > best.depth) best = c;
    }
  }
  return best;
}

const JAVA_IMPORTS = 'import java.util.*;import java.util.function.*;import java.util.stream.*;import java.io.*;import java.math.*;';

function javaInfo(code, preferredMethod) {
  const s = stripComments(code);
  const classes = javaClasses(s);
  const mainMatch = /\bpublic\s+static\s+void\s+main\s*\(|\bstatic\s+public\s+void\s+main\s*\(/.exec(s);
  const publicTop = classes.find((c) => c.topLevel && c.isPublic);
  const usesListNode = /\bListNode\b/.test(s);
  const usesTreeNode = /\bTreeNode\b/.test(s);
  const definesListNode = classes.some((c) => c.name === 'ListNode');
  const definesTreeNode = classes.some((c) => c.name === 'TreeNode');
  const info = {
    hasMain: !!mainMatch,
    classes: classes.map((c) => ({ name: c.name, binaryName: c.binaryName, topLevel: c.topLevel, isPublic: c.isPublic })),
    publicClass: publicTop ? publicTop.name : null,
    usesListNode, usesTreeNode, definesListNode, definesTreeNode,
    methods: [],
    mainClass: null,
    solutionClass: null,
  };
  if (mainMatch) {
    const enc = enclosingClass(classes, mainMatch.index);
    info.mainClass = enc ? enc.binaryName : (publicTop ? publicTop.name : 'Main');
  }
  const sol = classes.find((c) => c.topLevel && c.name === 'Solution') || classes.find((c) => c.name === 'Solution');
  const target = sol || classes.find((c) => c.topLevel && c.name !== 'ListNode' && c.name !== 'TreeNode');
  if (target) {
    info.solutionClass = target.binaryName;
    const body = s.slice(target.bodyStart, target.bodyEnd === -1 ? s.length : target.bodyEnd);
    const mre = /(?:^|[;{}\s])(public|private|protected)?\s*(static\s+)?(?:final\s+)?([\w<>\[\],.?\s]+?)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:throws\s+[\w.,\s]+)?\{/g;
    let mm;
    while ((mm = mre.exec(body))) {
      const name = mm[4];
      const ret = mm[3].trim();
      if (['if', 'for', 'while', 'switch', 'catch', 'return', 'new', 'else', 'synchronized', 'try'].includes(name) || name === target.name) continue;
      if (/\b(return|new|else|throw)\b/.test(ret)) continue;
      // only direct members of the target class
      const abs = target.bodyStart + mm.index;
      const enc = enclosingClass(classes, abs + mm[0].length - 1);
      if (enc && enc.binaryName !== target.binaryName) continue;
      const head = mm[0].slice(0, mm[0].indexOf(name + ''));
      const cleanRet = ret.replace(/\b(public|private|protected|static|final|synchronized|abstract)\b/g, '').trim();
      if (!cleanRet) continue;
      info.methods.push({ name, isPublic: /\bpublic\b/.test(head), isStatic: /\bstatic\b/.test(head), returnType: cleanRet, params: mm[5].trim() });
    }
  }
  if (preferredMethod && info.methods.some((m) => m.name === preferredMethod)) info.method = preferredMethod;
  else {
    const pub = info.methods.find((m) => m.isPublic && m.name !== 'main');
    info.method = pub ? pub.name : (info.methods[0] ? info.methods[0].name : null);
  }
  return info;
}

/**
 * Prepare Java source for compilation without shifting line numbers:
 * drop the package line and prepend common imports on line 1 (LeetCode
 * auto-imports java.util, so AI code often omits them).
 */
function prepareJava(code, mode, preferredMethod) {
  let src = code.replace(/\r\n/g, '\n');
  src = src.replace(/^\s*package\s+[\w.]+\s*;/m, (m) => ' '.repeat(m.length));
  const lines = src.split('\n');
  lines[0] = JAVA_IMPORTS + lines[0];
  src = lines.join('\n');
  const info = javaInfo(code, preferredMethod);
  const className = mode === 'stdin' ? info.mainClass : info.solutionClass;
  const topName = (className || 'Main').split('$')[0];
  const fileName = (info.publicClass || topName) + '.java';
  const extraSources = [];
  if (info.usesListNode && !info.definesListNode) extraSources.push('ListNode.java');
  if (info.usesTreeNode && !info.definesTreeNode) extraSources.push('TreeNode.java');
  return { source: src, fileName, className, method: info.method, extraSources, info };
}

function jsInfo(code) {
  const s = stripComments(code);
  const readsStdin = /readFileSync\s*\(\s*(0|['"`]\/dev\/stdin['"`]|process\.stdin\.fd)/.test(code) || /process\.stdin/.test(s) || /require\(\s*['"`](node:)?readline['"`]\s*\)/.test(code);
  const functions = [];
  const re = /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(|\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g;
  let m;
  while ((m = re.exec(s))) {
    const name = m[1] || m[2];
    // top level only: count braces before the match
    const before = s.slice(0, m.index);
    const depth = (before.match(/\{/g) || []).length - (before.match(/\}/g) || []).length;
    if (depth === 0 && !functions.includes(name)) functions.push(name);
  }
  const hasSolutionClass = /\bclass\s+Solution\b/.test(s);
  return { readsStdin, functions, hasSolutionClass };
}

function detectMode(language, code) {
  if (language === 'java') return javaInfo(code).hasMain ? 'stdin' : 'fn';
  return jsInfo(code).readsStdin ? 'stdin' : 'fn';
}

/** Count parameters in a JS function declaration by name (best effort). */
function jsParamCount(code, name) {
  const s = stripComments(code);
  const esc = name.replace(/\$/g, '\\$');
  const m = new RegExp('function\\s+' + esc + '\\s*\\(([^)]*)\\)|' + esc + '\\s*=\\s*(?:async\\s+)?(?:function\\s*\\(([^)]*)\\)|\\(([^)]*)\\)\\s*=>)').exec(s);
  if (!m) return null;
  const p = (m[1] ?? m[2] ?? m[3] ?? '').trim();
  return p ? p.split(',').length : 0;
}

module.exports = { stripComments, detectLanguage, javaInfo, prepareJava, jsInfo, detectMode, jsParamCount, JAVA_IMPORTS };
