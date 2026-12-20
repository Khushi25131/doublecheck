// Reference A: the list arrives as an array; drop index (length - n).
function solve(head, n) {
  const k = head.length - n;
  return head.filter((_, i) => i !== k);
}
