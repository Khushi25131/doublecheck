import java.util.*;

class Solution {
    private static final long MOD = 1_000_000_007L;

    public int minAdjacentSwaps(int[] nums, int a, int b) {
        long inversions = 0;
        long cnt0 = 0, cnt1 = 0, cnt2 = 0; // counts of types seen so far

        for (int num : nums) {
            int type;
            if (num < a) {
                type = 0;
            } else if (num <= b) {
                type = 1;
            } else {
                type = 2;
            }

            if (type == 0) {
                inversions += cnt1 + cnt2;
            } else if (type == 1) {
                inversions += cnt2;
            } // type 2 adds nothing

            // keep modulo to avoid overflow
            if (inversions >= MOD) inversions %= MOD;

            // update counters
            if (type == 0) cnt0++;
            else if (type == 1) cnt1++;
            else cnt2++;
        }

        return (int) (inversions % MOD);
    }
}
