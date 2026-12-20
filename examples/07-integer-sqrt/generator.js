function edgeCases() {
  return [[0], [1], [2], [3], [4], [8], [9], [15], [16], [24], [25], [2147395599], [2147395600], [2147483647]];
}
function generate(rng, size) {
  const kind = rng.int(0, 2);
  if (kind === 0) return [rng.int(0, size * size)];
  if (kind === 1) { const r = rng.int(0, 46340); return [Math.max(0, r * r + rng.int(-1, 1))]; }
  return [rng.intEdge(0, 2147483647)];
}
function validate(input) {
  return Array.isArray(input) && input.length === 1 && Number.isInteger(input[0]) && input[0] >= 0 && input[0] <= 2147483647;
}
function maxCase(rng) {
  return [2147483647];
}
