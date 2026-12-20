// Reference A: test every substring with a Set.
function solve(s) {
  let best = 0;
  for (let i = 0; i < s.length; i++) {
    for (let j = i; j < s.length; j++) {
      const sub = s.slice(i, j + 1);
      if (new Set(sub).size === sub.length && sub.length > best) best = sub.length;
    }
  }
  return best;
}
