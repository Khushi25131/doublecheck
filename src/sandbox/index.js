'use strict';
/**
 * Host side of the sandbox. Writes a job folder and runs sandbox/run-job.js
 * either inside a locked-down Docker container (default when the image
 * exists) or as a local child process (development fallback).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const SANDBOX_DIR = path.resolve(__dirname, '..', '..', 'sandbox');

class Sandbox {
  constructor(opts = {}) {
    this.mode = opts.mode || 'auto';
    this.image = opts.image || 'doublecheck-sandbox';
    this.memMb = opts.memMb || 384;
    this.cpus = opts.cpus || 1.5;
    this.kind = null;
    this.reason = '';
  }

  init() {
    if (this.kind) return this;
    const dockerOk = () => {
      try {
        const r = spawnSync('docker', ['image', 'inspect', this.image], { stdio: 'ignore', timeout: 15000 });
        return r.status === 0;
      } catch (e) {
        return false;
      }
    };
    if (this.mode === 'docker') {
      if (!dockerOk()) throw new Error(`SANDBOX=docker but the image "${this.image}" was not found. Run: npm run sandbox:build`);
      this.kind = 'docker';
    } else if (this.mode === 'local') {
      this.kind = 'local';
      this.reason = 'SANDBOX=local';
    } else if (dockerOk()) {
      this.kind = 'docker';
    } else {
      this.kind = 'local';
      this.reason = `Docker image "${this.image}" not found, using local processes (not isolated). Run "npm run sandbox:build" for the secure sandbox.`;
    }
    return this;
  }

  describe() {
    this.init();
    return {
      kind: this.kind,
      isolated: this.kind === 'docker',
      image: this.kind === 'docker' ? this.image : null,
      note: this.reason,
      limits: { memMbPerProcess: this.memMb, cpus: this.kind === 'docker' ? this.cpus : null, network: this.kind === 'docker' ? 'none' : 'host' },
    };
  }

  /**
   * @param {object} job   job.json content ({steps, memMb})
   * @param {object} files map of relative path -> file content
   * @param {object} opts  {onProgress, timeoutMs}
   */
  async run(job, files, opts = {}) {
    this.init();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-job-'));
    try {
      fs.chmodSync(dir, 0o755);
      for (const [rel, content] of Object.entries(files)) {
        const full = path.join(dir, rel);
        if (!full.startsWith(dir + path.sep)) throw new Error('bad job file path ' + rel);
        fs.mkdirSync(path.dirname(full), { recursive: true, mode: 0o755 });
        fs.writeFileSync(full, content, { mode: 0o644 });
      }
      fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify(Object.assign({ memMb: this.memMb }, job)), { mode: 0o644 });
      const timeoutMs = opts.timeoutMs || 10 * 60 * 1000;
      return this.kind === 'docker' ? await this._docker(dir, timeoutMs, opts) : await this._local(dir, timeoutMs, opts);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    }
  }

  _local(dir, timeoutMs, opts) {
    const env = {};
    for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR', 'JAVA_HOME', 'LANG']) {
      if (process.env[k] !== undefined) env[k] = process.env[k];
    }
    return collect(spawn(process.execPath, [path.join(SANDBOX_DIR, 'run-job.js'), dir], { env, windowsHide: true }), timeoutMs, opts, () => {});
  }

  _docker(dir, timeoutMs, opts) {
    const name = 'dc-' + crypto.randomBytes(6).toString('hex');
    const containerMem = this.memMb * 2 + 384;
    const args = [
      'run', '--rm', '-i', '--name', name,
      '--network', 'none',
      '--memory', containerMem + 'm', '--memory-swap', containerMem + 'm',
      '--cpus', String(this.cpus),
      '--pids-limit', '256',
      '--read-only',
      '--tmpfs', '/tmp:rw,size=512m,mode=1777',
      '--user', '65534:65534',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '-e', 'DC_PREBUILT_CLASSES=/opt/dc-classes',
      '-v', `${dir}:/job:ro`,
      '-v', `${SANDBOX_DIR}:/opt/dc:ro`,
      this.image,
      'node', '/opt/dc/run-job.js', '/job',
    ];
    const child = spawn('docker', args, { windowsHide: true });
    return collect(child, timeoutMs, opts, () => {
      spawnSync('docker', ['kill', name], { stdio: 'ignore', timeout: 15000 });
    });
  }
}

function collect(child, timeoutMs, opts, onTimeout) {
  return new Promise((resolve, reject) => {
    let buf = '';
    let stderr = '';
    let result = null;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { onTimeout(); } catch (e) { /* ignore */ }
      try { child.kill('SIGKILL'); } catch (e) { /* ignore */ }
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        if (line.startsWith('@@DCPROGRESS ')) {
          if (opts.onProgress) {
            try { opts.onProgress(JSON.parse(line.slice(13))); } catch (e) { /* ignore */ }
          }
        } else if (line.startsWith('@@DCRESULT ')) {
          try { result = JSON.parse(line.slice(11)); } catch (e) { result = { ok: false, error: 'unreadable sandbox result' }; }
        }
      }
    });
    child.stderr.on('data', (d) => { if (stderr.length < 8000) stderr += d.toString('utf8'); });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', () => {
      clearTimeout(timer);
      if (buf.startsWith('@@DCRESULT ')) {
        try { result = JSON.parse(buf.slice(11)); } catch (e) { /* ignore */ }
      }
      if (timedOut) return reject(new Error('The sandbox job exceeded its time budget and was stopped.'));
      if (!result) return reject(new Error('The sandbox exited without a result. ' + stderr.trim().slice(-1500)));
      if (!result.ok) return reject(new Error('Sandbox error: ' + result.error));
      resolve(result.steps);
    });
  });
}

module.exports = { Sandbox, SANDBOX_DIR };
