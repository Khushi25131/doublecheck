function solve(nums) {
  // parameters: nums: int[]
  // return: the answer (long)
  // Brute force simulation of all subarrays to compute the sum of extremum ratios.
  let totalSum = 0n;
  const n = nums.length;
  
  for (let i = 0; i < n; i++) {
    let mx = nums[i];
    let mn = nums[i];
    for (let j = i; j < n; j++) {
      if (nums[j] > mx) mx = nums[j];
      if (nums[j] < mn) mn = nums[j];
      
      const ratio = Math.floor(mx / mn);
      totalSum += BigInt(ratio);
    }
  }
  
  return totalSum;
}
