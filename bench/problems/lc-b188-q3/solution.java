import java.util.*;

class Solution {
    public long minInitialStrength(int[] monsters, int[][] boosts) {
        int n = monsters.length;
        long[] bonus = new long[n];
        // difference array for range additions
        long[] diff = new long[n + 1];
        for (int[] b : boosts) {
            int l = b[0];
            int r = b[1];
            long v = b[2];
            diff[l] += v;
            if (r + 1 < n) diff[r + 1] -= v;
        }
        long curAdd = 0;
        for (int i = 0; i < n; i++) {
            curAdd += diff[i];
            bonus[i] = curAdd;
        }

        // upper bound: sum of all monster strengths (no boosts needed)
        long high = 0;
        for (int m : monsters) high += m;
        long low = 0;

        while (low < high) {
            long mid = (low + high) >>> 1;
            if (can(mid, monsters, bonus)) {
                high = mid;
            } else {
                low = mid + 1;
            }
        }
        return low;
    }

    private boolean can(long init, int[] monsters, long[] bonus) {
        long cur = init;
        for (int i = 0; i < monsters.length; i++) {
            long need = monsters[i];
            if (cur + bonus[i] < need) return false;
            cur -= need;
            if (cur < 0) cur = 0;
        }
        return true;
    }
}
