function edgeCases() {
  return [
    [[1]],
    [[2, 10]],
    [[2, 5, 3]],
    [[10, 5, 1]],
    [[1, 2, 3, 4, 5]],
    [[5, 4, 3, 2, 1]],
    [[100000, 1]],
    [[1, 100000]],
    [[10, 1, 100, 5, 50]],
    [[50, 5, 100, 1, 10]]
  ];
}

function generate(rng, size) {
  const n = rng.int(1, Math.min(size, 12));
  const maxVal = rng.intEdge ? rng.intEdge(1, 100000) : rng.int(1, 100000);
  
  // To keep values distinct, we generate distinct integers within a controlled range.
  // The range depends on maxVal and n.
  const lo = 1;
  const hi = Math.min(100000, Math.max(lo + n - 1, maxVal));
  
  let nums = [];
  if (rng.distinctInts) {
    nums = rng.distinctInts(n, lo, hi);
  } else {
    const set = new Set();
    while (set.size < n) {
      set.add(rng.int(lo, Math.min(100000, lo + n * 5)));
    }
    nums = Array.from(set);
  }
  
  if (rng.bool(0.3)) {
    rng.shuffle(nums);
  } else if (rng.bool(0.3)) {
    nums.sort((a, b) => a - b);
  } else if (rng.bool(0.3)) {
    nums.sort((a, b) => b - a);
  }
  
  return [nums];
}

function validate(input) {
  if (!Array.isArray(input) || input.length !== 1) return false;
  const nums = input[0];
  if (!Array.isArray(nums)) return false;
  
  const n = nums.length;
  if (n < 1 || n > 100000) return false;
  
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const x = nums[i];
    if (typeof x !== 'number' || !Number.isInteger(x)) return false;
    if (x < 1 || x > 100000) return false;
    if (seen.has(x)) return false;
    seen.add(x);
  }
  
  return true;
}

function maxCase(rng) {
  const n = 100000;
  // Generate a max-size permutation or sorted array to test performance
  const nums = new Array(n);
  for (let i = 0; i < n; i++) {
    nums[i] = i + 1;
  }
  rng.shuffle(nums);
  return [nums];
}
