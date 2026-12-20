/* DoubleCheck front end. No framework, no build step. All user/LLM text is inserted with textContent. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const t = (k, v) => window.I18N.t(k, v);
  const STAGES = ['read', 'spec', 'genai', 'tests', 'run', 'verify', 'judge', 'shrink', 'explain'];

  const state = { exampleSlug: null, health: null, run: null, xlang: null, es: null, stageState: {}, counter: null, pollTimer: null };

  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      n.appendChild(typeof kid === 'string' || typeof kid === 'number' ? document.createTextNode(String(kid)) : kid);
    }
    return n;
  }
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };

  async function api(path, opts) {
    const res = await fetch(path, opts);
    let body = null;
    try { body = await res.json(); } catch (e) { /* not json */ }
    if (!res.ok) throw new Error((body && body.error) || ('HTTP ' + res.status));
    return body;
  }

  // ------------------------------------------------------------ status line
  async function loadHealth() {
    try {
      state.health = await api('/api/health');
    } catch (e) {
      state.health = null;
    }
    renderStatus();
  }
  function renderStatus() {
    const s = clear($('#status'));
    const h = state.health;
    if (!h) { s.textContent = t('errNetwork'); return; }
    const sbOk = h.sandbox && h.sandbox.isolated;
    s.append(el('span', { class: 'dot' + (sbOk ? '' : ' warn'), 'aria-hidden': 'true' }), sbOk ? t('status_docker') : t('status_local'));
    s.append(document.createTextNode('. '));
    s.append(h.llm && h.llm.configured ? t('status_llm', { p: h.llm.provider, m: h.llm.model }) : t('status_nollm'));
    s.append(document.createTextNode('.'));
  }

  // ------------------------------------------------------------ examples
  let examples = [];
  async function loadExamples() {
    try { examples = await api('/api/examples'); } catch (e) { examples = []; }
    const box = clear($('#examples'));
    for (const ex of examples) {
      box.append(el('button', {
        type: 'button', class: 'example', 'data-slug': ex.slug, 'aria-pressed': 'false',
        onclick: () => pickExample(ex.slug),
      }, el('span', { class: 'ex-title', text: ex.title.replace(/ \(correct solution\)$/, '') }), el('span', { class: 'ex-meta', text: `${ex.language === 'java' ? 'Java' : 'JavaScript'}, ${ex.teaches}` })));
    }
  }
  async function pickExample(slug) {
    try {
      const ex = await api('/api/examples/' + encodeURIComponent(slug));
      $('#problem').value = ex.problem;
      $('#code').value = ex.code;
      $('#language').value = ex.language;
      $('#functionName').value = '';
      state.exampleSlug = slug;
      document.querySelectorAll('.example').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slug === slug)));
      hideError();
      $('#run').focus();
    } catch (e) {
      showError(e.message);
    }
  }

  // ------------------------------------------------------------ form
  function showError(msg) { const e = $('#form-error'); e.textContent = msg; e.hidden = false; }
  function hideError() { $('#form-error').hidden = true; }

  async function submit(ev) {
    ev.preventDefault();
    hideError();
    const problem = $('#problem').value;
    const code = $('#code').value;
    if (!code.trim()) { showError(t('errNoCode')); $('#code').focus(); return; }
    if (!problem.trim()) { showError(t('errNoProblem')); $('#problem').focus(); return; }
    const body = {
      problem, code,
      language: $('#language').value,
      tests: Number($('#tests').value) || undefined,
      seed: $('#seed').value === '' ? undefined : Number($('#seed').value),
      functionName: $('#functionName').value.trim() || undefined,
      exampleSlug: state.exampleSlug || undefined,
    };
    setBusy(true);
    startProgress();
    try {
      const { id } = await api('/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      listen(id);
    } catch (e) {
      setBusy(false);
      $('#progress').hidden = true;
      showError(e.message === 'Failed to fetch' ? t('errNetwork') : e.message);
    }
  }

  function setBusy(b) {
    const btn = $('#run');
    btn.disabled = b;
    btn.textContent = b ? t('running') : t('runButton');
  }

  // ------------------------------------------------------------ progress
  function startProgress() {
    state.stageState = {};
    state.counter = null;
    $('#result').hidden = true;
    $('#progress').hidden = false;
    renderStages();
    $('#counter').textContent = '';
    $('#progress').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  function renderStages() {
    const ol = clear($('#stages'));
    for (const s of STAGES) {
      const st = state.stageState[s] || {};
      ol.append(el('li', { class: st.status || '', 'aria-current': st.status === 'active' ? 'step' : null },
        t('st_' + s), st.ms !== undefined ? el('span', { class: 'ms', text: (st.ms / 1000).toFixed(1) + ' s' }) : null));
    }
  }
  function renderCounter() {
    const c = state.counter;
    if (!c) { $('#counter').textContent = ''; return; }
    if (c.queued) { $('#counter').textContent = t('queued'); return; }
    $('#counter').textContent = t('runningTests', { done: c.done, total: c.total, step: t('step_' + c.step) });
  }

  function listen(id) {
    if (state.es) state.es.close();
    let finished = false;
    const es = new EventSource('/api/runs/' + id + '/events');
    state.es = es;
    es.onmessage = (m) => {
      let ev;
      try { ev = JSON.parse(m.data); } catch (e) { return; }
      if (ev.type === 'queued') { state.counter = ev.position > 0 ? { queued: true } : null; renderCounter(); }
      else if (ev.type === 'started') { state.counter = null; renderCounter(); }
      else if (ev.type === 'stage') {
        state.stageState[ev.stage] = { status: ev.status === 'start' ? 'active' : ev.status === 'done' ? 'done' : 'error', ms: ev.ms };
        if (ev.stage === 'run' && ev.status !== 'start') { state.counter = null; renderCounter(); }
        renderStages();
      } else if (ev.type === 'progress') {
        state.counter = { done: ev.done, total: ev.total, step: ev.step };
        renderCounter();
      } else if (ev.type === 'done' || ev.type === 'error' || ev.type === 'gone') {
        finished = true;
        es.close();
        loadRun(id, true);
      }
    };
    es.onerror = () => {
      if (finished) return;
      es.close();
      poll(id);
    };
  }

  function poll(id) {
    clearTimeout(state.pollTimer);
    state.pollTimer = setTimeout(async () => {
      try {
        const run = await api('/api/runs/' + id);
        if (run.status === 'done' || run.status === 'error') { showRun(run, true); return; }
      } catch (e) { /* keep polling */ }
      poll(id);
    }, 1500);
  }

  async function loadRun(id, fresh) {
    try {
      const run = await api('/api/runs/' + id);
      if (run.status === 'queued' || run.status === 'running') { startProgress(); setBusy(true); listen(id); return; }
      showRun(run, fresh);
    } catch (e) {
      setBusy(false);
      showError(e.message);
    }
  }

  function showRun(run, fresh) {
    setBusy(false);
    state.run = run;
    if (run.status === 'error') {
      for (const s of STAGES) if (state.stageState[s] && state.stageState[s].status === 'active') state.stageState[s].status = 'error';
      renderStages();
      showError(run.error || 'Error');
      return;
    }
    $('#progress').hidden = true;
    if (location.hash !== '#run=' + run._id) history.replaceState(null, '', '#run=' + run._id);
    renderResult();
    loadHistory();
    if (fresh) {
      const r = $('#result');
      r.focus({ preventScroll: true });
      r.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }
  }

  // ------------------------------------------------------------ result
  function renderResult() {
    const run = state.run;
    if (!run || !run.result) return;
    const r = run.result;
    $('#result').hidden = false;
    $('#result-title').textContent = run.title || '';
    const stamp = $('#stamp');
    const vline = $('#verdict-title');
    const f = r.failures && r.failures[0];
    const evidence = clear($('#evidence'));
    const more = clear($('#more'));
    const facts = clear($('#facts'));
    $('#explain').hidden = true;

    if (r.verdict === 'BUG_FOUND') {
      stamp.className = 'stamp bad'; stamp.textContent = t('stampBug');
      vline.textContent = f && f.failsSample ? t('verdictBugSample') : t('verdictBug');
    } else if (r.verdict === 'NO_BUG_FOUND') {
      stamp.className = 'stamp good'; stamp.textContent = t('stampOk');
      vline.textContent = t('verdictOk', { n: r.stats.compared });
      evidence.append(el('p', { class: 'note', text: t('verdictOkNote') }));
    } else if (r.verdict === 'COMPILE_ERROR') {
      stamp.className = 'stamp bad'; stamp.textContent = t('stampCompile');
      vline.textContent = t('verdictCompile');
      evidence.append(el('pre', { class: 'compile-error', text: r.compileError || '' }));
    } else {
      stamp.className = 'stamp unsure'; stamp.textContent = t('stampUnsure');
      vline.textContent = t('verdictUnsure');
    }

    if (f) {
      const badges = [];
      if (f.failsSample) badges.push(el('span', { class: 'badge', text: t('fromStatement') }));
      if (f.minimized) badges.push(el('span', { class: 'badge min', text: t('shrunk') }));
      evidence.append(el('div', { class: 'cell input' }, el('h3', null, t('input'), badges), el('pre', { text: f.inputText }), f.minimized ? el('p', { class: 'note', text: t('shrunkFrom') }) : null));
      if (f.expected !== undefined) evidence.append(el('div', { class: 'cell expected' }, el('h3', { text: t('expected') }), el('pre', { text: f.expected === '' ? '(empty)' : f.expected })));
      if (f.status === 'WA') {
        evidence.append(el('div', { class: 'cell actual' }, el('h3', { text: t('got') }), el('pre', { text: f.actual === '' ? '(empty)' : f.actual })));
      } else if (f.status === 'RE') {
        evidence.append(el('div', { class: 'cell actual' }, el('h3', { text: t('gotError') }), el('pre', { class: 'no-strike', text: (f.error || 'runtime error') + (f.line ? `\n(line ${f.line})` : '') })));
      } else if (f.status === 'TLE') {
        evidence.append(el('div', { class: 'cell actual' }, el('h3', { text: t('gotTle') }), el('pre', { class: 'no-strike', text: t('tleText', { ms: f.ms || 2000 }) })));
      } else {
        evidence.append(el('div', { class: 'cell actual' }, el('h3', { text: f.status }), el('pre', { class: 'no-strike', text: f.error || f.status })));
      }
      const line = (r.explanation && r.explanation.suspectLine) || f.line;
      const code = run.input && run.input.code;
      if (line && code && code !== '(not stored)') {
        const lines = code.split('\n');
        if (line >= 1 && line <= lines.length) {
          const pre = el('pre', { class: 'code-lines' });
          for (let k = Math.max(1, line - 2); k <= Math.min(lines.length, line + 2); k++) {
            pre.append(el('span', { class: k === line ? 'hit' : null }, el('span', { class: 'ln', text: String(k) }), lines[k - 1]));
          }
          evidence.append(el('div', { class: 'suspect' }, el('h3', { text: t('suspectTitle', { n: line }) }), pre));
        }
      }
    }
    if (r.explanation) { $('#explain').hidden = false; renderExplanation(); }

    // facts
    const st = r.stats || {};
    const addFact = (label, value) => facts.append(el('div', null, el('dt', { text: label }), el('dd', { text: value })));
    if (st.tests) addFact(t('f_tests'), String(st.tests.total + (st.maxTests || 0)));
    if (st.compared !== undefined) addFact(t('f_compared'), String(st.compared));
    if (st.failed !== undefined) addFact(t('f_failed'), String(r.failureCount || st.failed));
    if (r.references && r.references.agreement !== null && r.references.agreement !== undefined) addFact(t('f_agree'), (r.references.agreement * 100).toFixed(1) + '%');
    if (r.totalMs) addFact(t('f_time'), (r.totalMs / 1000).toFixed(1) + ' s');

    // more details
    if (r.failures && r.failures.length > 1) {
      const tbody = el('tbody');
      for (const x of r.failures.slice(1, 12)) {
        tbody.append(el('tr', null,
          el('td', { text: x.testId }),
          el('td', { text: x.status }),
          el('td', null, el('code', { text: x.inputText.length > 120 ? x.inputText.slice(0, 120) + '…' : x.inputText })),
          el('td', null, el('code', { text: x.expected || '' })),
          el('td', null, el('code', { text: x.actual !== undefined ? x.actual : (x.error || x.status) }))));
      }
      more.append(el('details', null, el('summary', { text: t('moreFailures', { n: r.failureCount }) }),
        el('table', null, el('thead', null, el('tr', null, ['table_test', 'table_status', 'table_input', 'table_expected', 'table_got'].map((k) => el('th', { scope: 'col', text: t(k) })))), tbody)));
    }
    if (r.speed && r.speed.checked) {
      const d = el('details', r.speed.findings.length ? { open: true } : null, el('summary', { text: t('speedTitle') }));
      if (!r.speed.findings.length) d.append(el('p', { class: 'muted', text: t('speedOk', { limit: r.speed.limitMs, ms: r.speed.maxMs }) }));
      for (const s of r.speed.findings) d.append(el('p', { class: 'muted', text: s.message }));
      more.append(d);
    }
    if (r.notes && r.notes.length) {
      more.append(el('details', null, el('summary', { text: t('notesTitle') }), el('ul', null, r.notes.map((n) => el('li', { text: n })))));
    }
    if (r.artifacts) {
      const refs = r.references || { A: {}, B: {} };
      const d = el('details', null, el('summary', { text: t('machineryTitle') }));
      if (r.llm && r.llm.preset) d.append(el('p', { class: 'muted', text: t('presetNote') }));
      if (refs.A && refs.A.status) d.append(el('p', { class: 'muted', text: t('refStatus', { a: t('rs_' + refs.A.status), b: t('rs_' + refs.B.status) }) }));
      d.append(el('h4', { text: t('refA') }), el('pre', { text: r.artifacts.refA || '' }));
      d.append(el('h4', { text: t('refB') }), el('pre', { text: r.artifacts.refB || '' }));
      d.append(el('h4', { text: t('generator') }), el('pre', { text: r.artifacts.generator || '' }));
      if (r.spec) d.append(el('h4', { text: t('spec') }), el('pre', { text: JSON.stringify(r.spec, null, 2) }));
      more.append(d);
    }
    $('#dl-md').href = '/api/runs/' + run._id + '/report.md';
    $('#dl-json').href = '/api/runs/' + run._id + '/report.json';
  }

  function renderExplanation() {
    const r = state.run && state.run.result;
    if (!r || !r.explanation) return;
    const lang = state.xlang || window.I18N.lang;
    const x = r.explanation[lang] || r.explanation.en;
    document.querySelectorAll('.explain-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.xlang === lang)));
    const body = clear($('#explain-body'));
    body.setAttribute('aria-labelledby', 'tab-' + lang);
    body.lang = lang;
    body.append(el('p', { class: 'summary', text: x.summary }));
    if (x.why) body.append(el('p', { text: x.why }));
    if (x.fix) body.append(el('p', { text: x.fix }));
    body.append(el('p', { class: 'source', text: r.explanation.source === 'llm' ? t('explainSource', { model: r.explanation.model || 'GenAI' }) : t('explainTemplate') }));
  }

  // ------------------------------------------------------------ history
  async function loadHistory() {
    let list = [];
    try { list = await api('/api/runs'); } catch (e) { list = []; }
    const ul = clear($('#history'));
    const items = list.filter((x) => x.status === 'done');
    if (!items.length) { ul.append(el('li', { class: 'history-empty', text: t('historyEmpty') })); return; }
    for (const x of items.slice(0, 12)) {
      const cls = x.verdict === 'BUG_FOUND' || x.verdict === 'COMPILE_ERROR' ? 'bad' : x.verdict === 'NO_BUG_FOUND' ? 'good' : 'unsure';
      const label = x.verdict === 'BUG_FOUND' ? t('stampBug') : x.verdict === 'NO_BUG_FOUND' ? t('stampOk') : x.verdict === 'COMPILE_ERROR' ? t('stampCompile') : t('stampUnsure');
      ul.append(el('li', null, el('a', { href: '#run=' + x.id }, el('span', { class: 'v ' + cls, text: label }), el('span', { text: x.title || x.id }), el('span', { class: 'when', text: when(x.createdAt) }))));
    }
  }
  function when(d) {
    const dt = new Date(d);
    if (Date.now() - dt.getTime() < 60000) return t('justNow');
    return dt.toLocaleString(window.I18N.lang === 'hi' ? 'hi-IN' : undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  // ------------------------------------------------------------ editor niceties
  function bindEditor() {
    const ta = $('#code');
    let escaped = false;
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { escaped = true; return; }
      if (e.key === 'Tab' && !e.shiftKey && !escaped && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const s = ta.selectionStart, en = ta.selectionEnd;
        ta.setRangeText('    ', s, en, 'end');
        return;
      }
      escaped = false;
    });
    for (const id of ['#code', '#problem']) {
      $(id).addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#form').requestSubmit(); }
      });
    }
  }

  function routeFromHash() {
    const m = /^#run=([a-f0-9]+)$/.exec(location.hash);
    if (m && (!state.run || state.run._id !== m[1])) loadRun(m[1], true);
  }

  function init() {
    window.I18N.apply();
    state.xlang = window.I18N.lang;
    document.querySelectorAll('.lang-switch button').forEach((b) => b.addEventListener('click', () => window.I18N.setLang(b.dataset.lang)));
    document.querySelectorAll('.explain-tabs button').forEach((b) => b.addEventListener('click', () => { state.xlang = b.dataset.xlang; renderExplanation(); }));
    document.querySelector('.explain-tabs').addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      state.xlang = state.xlang === 'en' ? 'hi' : 'en';
      renderExplanation();
      $('#tab-' + state.xlang).focus();
    });
    document.addEventListener('dc:lang', (e) => {
      state.xlang = e.detail;
      renderStatus();
      renderStages();
      renderCounter();
      if (!$('#run').disabled) $('#run').textContent = t('runButton');
      if (state.run) renderResult();
      loadHistory();
    });
    $('#form').addEventListener('submit', submit);
    $('#copy-link').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(location.href); $('#copy-link').textContent = t('copied'); setTimeout(() => { $('#copy-link').textContent = t('copyLink'); }, 1800); } catch (e) { /* clipboard blocked */ }
    });
    bindEditor();
    loadHealth();
    loadExamples();
    loadHistory();
    window.addEventListener('hashchange', routeFromHash);
    routeFromHash();
  }

  init();
})();
