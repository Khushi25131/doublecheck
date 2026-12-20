const data = require('fs').readFileSync(0, 'utf8').trim().split(/\s+/).map(Number);
const n = data[0];
const a = data.slice(1, 1 + n);
const target = data[1 + n];

// binary search for the first index with a[i] >= target
let lo = 0, hi = n - 1;
while (lo < hi) {
  const mid = (lo + hi) >> 1;
  if (a[mid] < target) lo = mid + 1;
  else hi = mid;
}
console.log(lo);
