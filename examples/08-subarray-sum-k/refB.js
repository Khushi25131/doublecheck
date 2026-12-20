// Reference B: prefix sums P, then count pairs i < j with P[j] - P[i] = k.
function solve(nums, k) {
  const P = [0];
  for (const x of nums) P.push(P[P.length - 1] + x);
  let count = 0;
  for (let j = 1; j < P.length; j++) for (let i = 0; i < j; i++) if (P[j] - P[i] === k) count++;
  return count;
}
