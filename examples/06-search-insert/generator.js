function fmt(a, t) { return a.length + '\n' + a.join(' ') + '\n' + t + '\n'; }
function edgeCases() {
  return [fmt([1], 0), fmt([1], 1), fmt([1], 2), fmt([1, 3], 4), fmt([1, 3], 0), fmt([1, 3], 2),
    fmt([-10000], 10000), fmt([10000], -10000), fmt([1, 3, 5, 6], 7), fmt([1, 3, 5, 6], 0)];
}
function generate(rng, size) {
  const n = rng.int(1, size);
  const span = rng.pick([20, 100, 20000]);
  const lo = rng.int(-10000, 10000 - Math.min(span, 20000));
  const a = rng.distinctInts(n, lo, Math.min(10000, lo + Math.max(span, n))).sort((x, y) => x - y);
  const kind = rng.int(0, 3);
  let t;
  if (kind === 0) t = rng.pick(a);
  else if (kind === 1) t = Math.min(10000, a[a.length - 1] + rng.int(1, 5));
  else if (kind === 2) t = Math.max(-10000, a[0] - rng.int(1, 5));
  else t = rng.int(Math.max(-10000, a[0] - 2), Math.min(10000, a[a.length - 1] + 2));
  return fmt(a, t);
}
function validate(input) {
  if (typeof input !== 'string') return false;
  const lines = input.trim().split('\n');
  if (lines.length !== 3) return false;
  const n = Number(lines[0]);
  if (!Number.isInteger(n) || n < 1 || n > 100000) return false;
  const a = lines[1].trim().split(/\s+/).map(Number);
  if (a.length !== n || !a.every((x) => Number.isInteger(x) && x >= -10000 && x <= 10000)) return false;
  for (let i = 1; i < n; i++) if (a[i] <= a[i - 1]) return false;
  const t = Number(lines[2]);
  return Number.isInteger(t) && t >= -10000 && t <= 10000;
}
function maxCase(rng) {
  const a = [];
  for (let v = -10000; v <= 10000 && a.length < 20001; v++) a.push(v);
  return fmt(a, rng.int(-10000, 10000));
}
