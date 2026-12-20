// Reference A: check every pair, with BigInt so nothing overflows.
function solve(input) {
  const t = input.trim().split(/\s+/);
  const n = Number(t[0]);
  const a = t.slice(1, 1 + n).map((x) => BigInt(x));
  let best = null;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const p = a[i] * a[j];
      if (best === null || p > best) best = p;
    }
  }
  return best.toString();
}
