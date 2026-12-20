// Reference B: from every start, extend until a character repeats.
function solve(s) {
  let best = 0;
  for (let start = 0; start < s.length; start++) {
    const seen = {};
    let len = 0;
    for (let k = start; k < s.length; k++) {
      if (seen[s[k]]) break;
      seen[s[k]] = true;
      len++;
    }
    best = Math.max(best, len);
  }
  return best;
}
