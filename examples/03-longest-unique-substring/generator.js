function edgeCases() {
  return [[''], ['a'], [' '], ['aa'], ['ab'], ['abba'], ['dvdf'], ['tmmzuxt'], ['aab'], ['abcabcbb'],
    ['bbbbb'], ['pwwkew'], ['a b'], ['  '], ['abcdefghijklmnopqrstuvwxyz'], ['!@#!'], ['0110']];
}
function generate(rng, size) {
  const alphabet = rng.pick(['ab', 'abc', 'abcd', 'xyz ', 'aAbB', 'abcdefghij', '01']);
  return [rng.string(rng.int(0, size), alphabet)];
}
function validate(input) {
  if (!Array.isArray(input) || input.length !== 1 || typeof input[0] !== 'string') return false;
  const s = input[0];
  if (s.length > 50000) return false;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 32 || c > 126) return false; }
  return true;
}
function maxCase(rng) {
  let chars = '';
  for (let c = 32; c <= 126; c++) chars += String.fromCharCode(c);
  return [rng.string(50000, chars)];
}
