// Reference B: for each element, multiply it by the max and the min of the OTHER elements.
function solve(input) {
  const t = input.trim().split(/\s+/);
  const n = Number(t[0]);
  const a = t.slice(1, 1 + n).map((x) => BigInt(x));
  let best = null;
  for (let i = 0; i < n; i++) {
    const others = a.filter((_, k) => k !== i);
    let mx = others[0], mn = others[0];
    for (const v of others) { if (v > mx) mx = v; if (v < mn) mn = v; }
    for (const p of [a[i] * mx, a[i] * mn]) if (best === null || p > best) best = p;
  }
  return String(best);
}
