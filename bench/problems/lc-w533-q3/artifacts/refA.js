function solve(nums) {
  // parameters: nums: int[]
  // return: the answer (int)
  //
  // Reference solution: Since the prompt asks for a slow but obviously-correct 
  // reference solution for tiny inputs, we can use a direct recursive enumeration 
  // with memoization or a straightforward DP/DFS to count all valid good arrays.
  // Although n can be up to 10^5 in the real problem, for the test-generator 
  // comparing against tiny random inputs (<= 10 elements), this simple state-transition
  // approach is extremely clear and correct.
  //
  // State at index i: we choose a value v from 1 to nums[i].
  // To form a good array, the previous value prev must satisfy |v - prev| <= 1.
  
  const MOD = 1000000007n;
  
  // Since n is small in the test-generator context (<= 10 elements),
  // we can use a recursive function with memoization.
  // dp(i, prev) returns the number of valid suffixes from index i given the previous element prev.
  // But wait, the values of nums[i] can be up to 100, so `prev` ranges from 1 to 100.
  
  const memo = new Map();

  function count(i, prev) {
    if (i === nums.length) {
      return 1n;
    }
    const key = `${i},${prev}`;
    if (memo.has(key)) {
      return memo.get(key);
    }

    let total = 0n;
    const limit = nums[i];
    for (let v = 1; v <= limit; v++) {
      if (prev === 0 || Math.abs(v - prev) <= 1) {
        total = (total + count(i + 1, v)) % MOD;
      }
    }

    memo.set(key, total);
    return total;
  }

  // Start with prev = 0 indicating no previous element chosen yet.
  return Number(count(0, 0));
}
