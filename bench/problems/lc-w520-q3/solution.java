import java.util.*;

class Solution {
    public long maxValue(int[] nums) {
        int n = nums.length;
        // original pulse value
        long original = 0;
        for (int i = 0; i < n; i++) {
            original += ((i & 1) == 0 ? 1L : -1L) * nums[i];
        }
        if (n < 2) return original; // no possible rotation

        // prefix sums of diff[i] = sign[i] * (nums[i+1] - nums[i])
        long[] pref = new long[n];
        pref[0] = 0;
        for (int i = 0; i < n - 1; i++) {
            long sign = ((i & 1) == 0) ? 1L : -1L;
            long diff = sign * ( (long)nums[i + 1] - (long)nums[i] );
            pref[i + 1] = pref[i] + diff;
        }
        // pref[i] = sum_{j=0}^{i-1} diff[j]; pref[0]=0, pref[n-1] is up to n-2

        // minima for each parity of r (even -> sign +1, odd -> sign -1)
        long minEven = Long.MAX_VALUE; // for r even (sign = +1)
        long minOdd  = Long.MAX_VALUE; // for r odd  (sign = -1)

        // initialize with l = 0
        // for future even r: value = pref[l] - (+1)*nums[l]
        minEven = Math.min(minEven, pref[0] - (long)nums[0]);
        // for future odd r: value = pref[l] - (-1)*nums[l] = pref[l] + nums[l]
        minOdd  = Math.min(minOdd,  pref[0] + (long)nums[0]);

        long bestDelta = 0; // we may choose to do nothing

        for (int r = 1; r < n; r++) {
            long signR = ((r & 1) == 0) ? 1L : -1L;
            long cur = pref[r] - signR * (long)nums[r];
            long candidate;
            if ((r & 1) == 0) { // even r
                candidate = cur - minEven;
            } else { // odd r
                candidate = cur - minOdd;
            }
            if (candidate > bestDelta) bestDelta = candidate;

            // now treat current index as possible future l
            // update minima for both parities using this index as l
            long valEven = pref[r] - (long)nums[r];   // sign = +1
            long valOdd  = pref[r] + (long)nums[r];   // sign = -1
            if (valEven < minEven) minEven = valEven;
            if (valOdd  < minOdd)  minOdd  = valOdd;
        }

        return original + bestDelta;
    }
}
