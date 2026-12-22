// Test generator for Problem: Sum of Subarray Extremum Ratios III
// Constraints: 
// 1 <= nums.length <= 10^5
// 1 <= nums[i] <= 10^9

function edgeCases() {
  return [
    [[1]],
    [[1, 1]],
    [[1, 2]],
    [[2, 1]],
    [[1, 2, 3]],
    [[3, 2, 1]],
    [[2, 2, 5]],
    [[4, 8]],
    [[10, 1, 10]],
    [[1, 1000000000]],
    [[1000000000, 1]],
    [[1000000000]],
    [[5, 5, 5, 5]],
    [[1, 3, 2, 4]],
    [[10, 20, 30, 40, 50]]
  ];
}

function generate(rng, size) {
  // size is 1 to 10
  const len = rng.int(1, Math.min(size, 12));
  
  // Decide value range strategy to test collisions, duplicates, or extremes
  const mode = rng.int(0, 3);
  let minV = 1;
  let maxV = 10;
  if (mode === 0) {
    minV = 1;
    maxV = 5; // many duplicates
  } else if (mode === 1) {
    minV = 1;
    maxV = 1000;
  } else if (mode === 2) {
    minV = 100000000;
    maxV = 1000000000; // large numbers
  } else {
    minV = 1;
    maxV = 1000000000; // wide range
  }

  const nums = [];
  for (let i = 0; i < len; i++) {
    nums.push(rng.intEdge(minV, maxV));
  }
  return [nums];
}

function validate(input) {
  if (!Array.isArray(input) || input.length !== 1) return false;
  const nums = input[0];
  if (!Array.isArray(nums)) return false;
  if (nums.length < 1 || nums.length > 100000) return false;
  for (let i = 0; i < nums.length; i++) {
    const v = nums[i];
    if (typeof v !== 'number' || !Number.isInteger(v)) return false;
    if (v < 1 || v > 1000000000) return false;
  }
  return true;
}

function maxCase(rng) {
  // Maximum size allowed: length 10^5, values up to 10^9
  const len = 100000;
  const nums = new Array(len);
  for (let i = 0; i < len; i++) {
    // Generate interesting large-scale patterns (e.g. oscillating or random-ish)
    nums[i] = rng.int(1, 1000000000);
  }
  return [nums];
}
