function edgeCases() {
  return [
    [[-1]], [[0]], [[1]], [[10000]], [[-10000]],
    [[-3, -1, -2]], [[-5, -5, -5, -5]], [[1, -1]], [[-1, 1]], [[0, 0, 0]],
    [[-10000, -10000, -10000]], [[10000, -10000, 10000]], [[2, -1, 2, -1, 2]],
    [[-2, 1, -3, 4, -1, 2, 1, -5, 4]],
  ];
}
function generate(rng, size) {
  const n = rng.int(1, size);
  const range = rng.pick([[-3, 3], [-10, 0], [-10000, 10000], [-5, 5], [-10000, -1]]);
  return [rng.array(n, () => rng.intEdge(range[0], range[1]))];
}
function validate(input) {
  if (!Array.isArray(input) || input.length !== 1) return false;
  const a = input[0];
  return Array.isArray(a) && a.length >= 1 && a.length <= 100000 &&
    a.every((x) => Number.isInteger(x) && x >= -10000 && x <= 10000);
}
function maxCase(rng) {
  return [rng.array(100000, () => rng.int(-10000, 10000))];
}
