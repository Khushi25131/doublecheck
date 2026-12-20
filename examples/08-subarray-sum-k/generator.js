function edgeCases() {
  return [[[0], 0], [[1], 1], [[1], 0], [[-1], -1], [[0, 0, 0], 0], [[1, -1, 1, -1], 0], [[1000, -1000], 0],
    [[-1000], 10000000], [[1, 2, 3], 6], [[3, 4, 7, 2, -3, 1, 4, 2], 7]];
}
function generate(rng, size) {
  const n = rng.int(1, size);
  const range = rng.pick([[-2, 2], [-1000, 1000], [0, 3], [-5, 5]]);
  const nums = rng.array(n, () => rng.intEdge(range[0], range[1]));
  let k;
  if (rng.bool(0.7)) {
    const i = rng.int(0, n - 1), j = rng.int(i, n - 1);
    k = nums.slice(i, j + 1).reduce((a, b) => a + b, 0);
  } else k = rng.int(-10, 10);
  return [nums, k];
}
function validate(input) {
  if (!Array.isArray(input) || input.length !== 2) return false;
  const [nums, k] = input;
  return Array.isArray(nums) && nums.length >= 1 && nums.length <= 20000 &&
    nums.every((x) => Number.isInteger(x) && x >= -1000 && x <= 1000) &&
    Number.isInteger(k) && k >= -10000000 && k <= 10000000;
}
function maxCase(rng) {
  return [rng.array(20000, () => rng.int(-1000, 1000)), rng.int(-100, 100)];
}
