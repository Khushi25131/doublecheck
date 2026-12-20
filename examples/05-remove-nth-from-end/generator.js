function edgeCases() {
  return [[[1], 1], [[0], 1], [[1, 2], 1], [[1, 2], 2], [[1, 2, 3], 3], [[1, 2, 3], 1], [[100, 0, 100], 2],
    [[5, 5, 5, 5], 4], [Array.from({ length: 30 }, (_, i) => i), 30], [Array.from({ length: 30 }, (_, i) => i), 1]];
}
function generate(rng, size) {
  const len = rng.int(1, Math.min(30, size));
  const list = rng.array(len, () => rng.int(0, rng.pick([3, 100])));
  return [list, rng.int(1, len)];
}
function validate(input) {
  if (!Array.isArray(input) || input.length !== 2) return false;
  const [list, n] = input;
  return Array.isArray(list) && list.length >= 1 && list.length <= 30 &&
    list.every((v) => Number.isInteger(v) && v >= 0 && v <= 100) &&
    Number.isInteger(n) && n >= 1 && n <= list.length;
}
function maxCase(rng) {
  return [rng.array(30, () => rng.int(0, 100)), rng.int(1, 30)];
}
