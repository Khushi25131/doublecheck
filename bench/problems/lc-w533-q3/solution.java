import java.util.*;

class Solution {
    private static final int MOD = 1_000_000_007;
    public int countGoodArrays(int[] nums) {
        int n = nums.length;
        // maximum possible value per constraints
        final int MAX = 100;
        long[] prev = new long[MAX + 2]; // 1‑based, extra slot for safety
        long[] cur = new long[MAX + 2];

        // initialization for the first element
        for (int v = 1; v <= nums[0]; v++) {
            prev[v] = 1;
        }

        // DP transition
        for (int i = 1; i < n; i++) {
            Arrays.fill(cur, 0);
            int limitPrev = nums[i - 1];
            int limitCur = nums[i];
            for (int v = 1; v <= limitCur; v++) {
                long sum = 0;
                // u = v-1
                if (v - 1 >= 1 && v - 1 <= limitPrev) sum += prev[v - 1];
                // u = v
                if (v <= limitPrev) sum += prev[v];
                // u = v+1
                if (v + 1 <= limitPrev) sum += prev[v + 1];
                cur[v] = sum % MOD;
            }
            // swap arrays for next iteration
            long[] tmp = prev;
            prev = cur;
            cur = tmp;
        }

        // sum up the ways for the last position
        long ans = 0;
        for (int v = 1; v <= nums[n - 1]; v++) {
            ans += prev[v];
        }
        ans %= MOD;
        return (int) ans;
    }
}
