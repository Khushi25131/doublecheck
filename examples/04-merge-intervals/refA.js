// Reference A: paint every covered point on a doubled number line, then read off the runs.
// Doubling keeps [1,2] and [3,4] apart (there is a gap at 2.5) while [1,4] and [4,5] join.
function solve(intervals) {
  let maxEnd = 0;
  for (const [, e] of intervals) maxEnd = Math.max(maxEnd, e);
  const covered = new Array(2 * maxEnd + 2).fill(false);
  for (const [s, e] of intervals) for (let p = 2 * s; p <= 2 * e; p++) covered[p] = true;
  const out = [];
  let p = 0;
  while (p < covered.length) {
    if (!covered[p]) { p++; continue; }
    const start = p;
    while (p + 1 < covered.length && covered[p + 1]) p++;
    out.push([start / 2, p / 2]);
    p++;
  }
  return out;
}
