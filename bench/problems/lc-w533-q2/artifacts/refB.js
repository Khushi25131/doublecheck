function solve(nums) {
  // Helper to compute extremum ratio for subarray nums[i..j]
  function getRatio(i, j) {
    let mn = BigInt(nums[i]);
    let mx = BigInt(nums[i]);
    for (let k = i; k <= j; k++) {
      const val = BigInt(nums[k]);
      if (val < mn) mn = val;
      if (val > mx) mx = val;
    }
    // Integer division mn / mx rounds down for positive integers
    return mn / mx;
  }

  // Recursive traversal of all subarray bounds (i, j)
  function recurse(i, j) {
    if (i >= nums.length) return 0n;
    if (j >= nums.length) return recurse(i + 1, i + 1);
    return getRatio(i, j) + recurse(i, j + 1);
  }

  return Number(recurse(0, 0));
}
