import java.util.*;

class Solution {
    // Euclidean algorithm
    private int gcd(int a, int b) {
        while (b != 0) {
            int t = a % b;
            a = b;
            b = t;
        }
        return a;
    }

    // count valid split positions in given list
    private int countScore(int[] arr) {
        int m = arr.length;
        if (m <= 1) return 0;
        int[] pref = new int[m];
        int[] suff = new int[m];
        pref[0] = arr[0];
        for (int i = 1; i < m; i++) {
            pref[i] = gcd(pref[i - 1], arr[i]);
        }
        suff[m - 1] = arr[m - 1];
        for (int i = m - 2; i >= 0; i--) {
            suff[i] = gcd(suff[i + 1], arr[i]);
        }
        int score = 0;
        for (int i = 0; i < m - 1; i++) {
            if (pref[i] == suff[i + 1]) score++;
        }
        return score;
    }

    public int maxValidSplits(int[] nums) {
        int n = nums.length;
        int best = 0;

        // r = -1 means no removal
        for (int r = -1; r < n; r++) {
            // build array without element r
            int[] arr = new int[n - (r == -1 ? 0 : 1)];
            int idx = 0;
            for (int i = 0; i < n; i++) {
                if (i == r) continue;
                arr[idx++] = nums[i];
            }
            int cur = countScore(arr);
            if (cur > best) best = cur;
        }
        return best;
    }
}
