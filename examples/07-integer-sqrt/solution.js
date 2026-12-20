/**
 * @param {number} x
 * @return {number}
 */
var mySqrt = function(x) {
    let lo = 0, hi = x;
    while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (mid * mid <= x) {
            lo = mid;          // mid is still a valid answer
        } else {
            hi = mid - 1;
        }
    }
    return lo;
};
