function edgeCases() {
  return [
    [[[0, 0]]], [[[1, 4], [4, 5]]], [[[1, 2], [3, 4]]], [[[5, 5], [5, 5]]], [[[0, 10000]]],
    [[[1, 10], [2, 3]]], [[[2, 3], [1, 10]]], [[[1, 2], [2, 3], [3, 4]]], [[[0, 0], [1, 1]]],
    [[[10000, 10000], [0, 0]]], [[[1, 3], [2, 6], [8, 10], [15, 18]]], [[[3, 5], [1, 3]]],
  ];
}
function generate(rng, size) {
  const n = rng.int(1, size);
  const hi = rng.pick([5, 10, 20, 10000]);
  return [rng.array(n, () => {
    const s = rng.int(0, hi);
    const e = rng.int(s, Math.min(hi, s + rng.pick([0, 1, 2, 3, 5])));
    return [s, e];
  })];
}
function validate(input) {
  if (!Array.isArray(input) || input.length !== 1) return false;
  const a = input[0];
  if (!Array.isArray(a) || a.length < 1 || a.length > 10000) return false;
  return a.every((p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1]) &&
    p[0] >= 0 && p[0] <= p[1] && p[1] <= 10000);
}
function maxCase(rng) {
  return [rng.array(10000, () => { const s = rng.int(0, 10000); return [s, rng.int(s, Math.min(10000, s + 3))]; })];
}
