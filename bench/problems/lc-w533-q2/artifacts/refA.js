function solve(nums) {
  // Parameters: nums: int[]
  // Return: the answer (long/BigInt)
  //
  // Brute force simulation of the problem statement:
  // Iterate over all possible subarrays, find their minimum and maximum,
  // compute floor(min / max), and sum them up using BigInt.
  
  let totalSum = 0n;
  const n = nums.length;
  
  for (let i = 0; i < n; i++) {
    let mn = nums[i];
    let mx = nums[i];
    for (let j = i; j < n; j++) {
      if (nums[j] < mn) mn = nums[j];
      if (nums[j] > mx) mx = nums[j];
      
      const ratio = Math.floor(mn / mx);
      totalSum += BigInt(ratio);
    }
  }
  
  return totalSum;
}
