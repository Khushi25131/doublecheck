// Reference A: the answer is the number of elements smaller than target.
function solve(input) {
  const t = input.trim().split(/\s+/).map(Number);
  const n = t[0];
  const a = t.slice(1, 1 + n);
  const target = t[1 + n];
  return String(a.filter((x) => x < target).length);
}
