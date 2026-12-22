function solve(nums) {
  // Pure recursive reference solution (recursion over subarray endpoints instead of nested loops)
  function expandRight(j, mx, mn) {
    if (j === nums.length) return 0n;
    const val = BigInt(nums[j]);
    const nextMx = val > mx ? val : mx;
    const nextMn = val < mn ? val : mn;
    const ratio = nextMx / nextMn;
    return ratio + expandRight(j + 1, nextMx, nextMn);
  }

  function sumFrom(i) {
    if (i === nums.length) return 0n;
    const val = BigInt(nums[i]);
    // 1n is the ratio for subarray nums[i..i] where max = min = nums[i]
    return 1n + expandRight(i + 1, val, val) + sumFrom(i + 1);
  }

  return Number(sumFrom(0));
}
