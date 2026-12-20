/**
 * @param {string} s
 * @return {number}
 */
var lengthOfLongestSubstring = function(s) {
    const last = new Map();   // character -> last index where we saw it
    let left = 0, best = 0;
    for (let right = 0; right < s.length; right++) {
        const c = s[right];
        if (last.has(c)) {
            left = last.get(c) + 1;   // jump past the previous occurrence
        }
        last.set(c, right);
        best = Math.max(best, right - left + 1);
    }
    return best;
};
