// Reference B: reverse, remove the (n-1)-th element from the front, reverse back.
function solve(head, n) {
  const r = head.slice().reverse();
  r.splice(n - 1, 1);
  return r.reverse();
}
