// Reference A: sum every subarray directly.
function solve(nums, k) {
  let count = 0;
  for (let i = 0; i < nums.length; i++) {
    for (let j = i; j < nums.length; j++) {
      let s = 0;
      for (let t = i; t <= j; t++) s += nums[t];
      if (s === k) count++;
    }
  }
  return count;
}
