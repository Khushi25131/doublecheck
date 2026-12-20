// Reference B: walk from the left until we reach an element >= target (or the end).
function solve(input) {
  const t = input.trim().split(/\s+/).map(Number);
  const n = t[0];
  const a = t.slice(1, 1 + n);
  const target = t[1 + n];
  let i = 0;
  while (i < n && a[i] < target) i++;
  return String(i);
}
