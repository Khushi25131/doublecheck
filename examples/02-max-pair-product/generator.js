function fmt(a) { return a.length + '\n' + a.join(' ') + '\n'; }
function edgeCases() {
  const B = 1000000000;
  return [
    [1, 2], [-1, -2], [0, 0], [B, B], [-B, -B], [B, -B], [-B, B, 0],
    [B, B - 1, 3], [-B, -B + 1, 5], [0, -5, 7], [1, 1, 1], [-1, 0, 1], [70000, 70000],
  ].map(fmt);
}
function generate(rng, size) {
  const n = rng.int(2, Math.max(2, size));
  const range = rng.pick([[-5, 5], [-1000000000, 1000000000], [40000, 100000], [-100000, -40000], [-20, 20]]);
  return fmt(rng.array(n, () => rng.intEdge(range[0], range[1])));
}
function validate(input) {
  if (typeof input !== 'string') return false;
  const lines = input.split('\n');
  if (lines.length < 2) return false;
  if (!/^\d+$/.test(lines[0].trim())) return false;
  const n = Number(lines[0].trim());
  if (n < 2 || n > 200000) return false;
  const t = lines[1].trim().split(/\s+/);
  if (t.length !== n) return false;
  return t.every((x) => /^-?\d+$/.test(x) && Math.abs(Number(x)) <= 1000000000);
}
function maxCase(rng) {
  return fmt(rng.array(200000, () => rng.int(-1000000000, 1000000000)));
}
