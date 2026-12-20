// Reference B: for every length, slide over all windows and sum them from scratch.
function solve(nums) {
  let best = null;
  for (let len = 1; len <= nums.length; len++) {
    for (let start = 0; start + len <= nums.length; start++) {
      const s = nums.slice(start, start + len).reduce((a, b) => a + b, 0);
      if (best === null || s > best) best = s;
    }
  }
  return best;
}
