// Reference A: count upwards while (r+1)^2 <= x (at most ~46341 steps).
function solve(x) {
  let r = 0;
  while ((r + 1) * (r + 1) <= x) r++;
  return r;
}
