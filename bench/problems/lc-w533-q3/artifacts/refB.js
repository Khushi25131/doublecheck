function solve(nums) {
  // Reference solution using top-down recursion with memoization over choices
  const MOD = 1000000007;
  const memo = new Map();

  function dfs(index, prevVal) {
    if (index === nums.length) {
      return 1;
    }
    const key = `${index},${prevVal}`;
    if (memo.has(key)) {
      return memo.get(key);
    }

    let total = 0;
    const minVal = prevVal === null ? 1 : Math.max(1, prevVal - 1);
    const maxVal = prevVal === null ? nums[index] : Math.min(nums[index], prevVal + 1);

    for (let v = minVal; v <= maxVal; v++) {
      total = (total + dfs(index + 1, v)) % MOD;
    }

    memo.set(key, total);
    return total;
  }

  return dfs(0, null);
}
