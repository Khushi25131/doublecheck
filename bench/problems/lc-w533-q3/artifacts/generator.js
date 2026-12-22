function edgeCases() {
  return [
    [[1]],
    [[5]],
    [[1, 1]],
    [[1, 2]],
    [[2, 1]],
    [[3, 3, 3]],
    [[10, 10, 10]],
    [[1, 100, 3]],
    [[100, 1, 2]],
    [[2, 100, 2]],
    [[1, 5, 1, 5]],
    [[5, 1, 5, 1]],
    [[100, 100, 100, 100]]
  ];
}

function generate(rng, size) {
  const n = rng.int(1, Math.min(size, 12));
  const maxVal = rng.intEdge(1, 100);
  const nums = rng.array(n, () => rng.intEdge(1, maxVal));
  return [nums];
}

function validate(input) {
  if (!Array.isArray(input) || input.length !== 1) return false;
  const nums = input[0];
  if (!Array.isArray(nums)) return false;
  const n = nums.length;
  if (n < 1 || n > 100000) return false;
  for (let i = 0; i < n; i++) {
    if (typeof nums[i] !== 'number' || !Number.isInteger(nums[i])) return false;
    if (nums[i] < 1 || nums[i] > 100) return false;
  }
  return true;
}

function maxCase(rng) {
  const n = 100000;
  const nums = new Array(n);
  for (let i = 0; i < n; i++) {
    nums[i] = rng.intEdge(1, 100);
  }
  return [nums];
}
