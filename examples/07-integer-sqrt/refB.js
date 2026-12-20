// Reference B: BigInt binary search that keeps the largest r with r*r <= x.
function solve(x) {
  const X = BigInt(x);
  let lo = 0n, hi = X + 1n; // answer in [lo, hi)
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (mid * mid <= X) lo = mid; else hi = mid;
  }
  return Number(lo);
}
