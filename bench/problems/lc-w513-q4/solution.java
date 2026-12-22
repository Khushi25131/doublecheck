import java.util.*;
import java.io.*;

class Solution {
    // Fenwick Tree for counting
    private static class Fenwick {
        int n;
        long[] bit;
        Fenwick(int n) {
            this.n = n;
            bit = new long[n + 1];
        }
        void add(int idx, long delta) {
            for (int i = idx; i <= n; i += i & -i) bit[i] += delta;
        }
        long sum(int idx) {
            long res = 0;
            for (int i = idx; i > 0; i -= i & -i) res += bit[i];
            return res;
        }
        long total() { return sum(n); }
    }

    public long countRatioSubarrays(int[] nums, int a, int b) {
        int n = nums.length;
        long[] V = new long[n + 1];
        int[] oddCnt = new int[n + 1];
        // prefix computation
        long even = 0, odd = 0;
        for (int i = 1; i <= n; ++i) {
            if ((nums[i - 1] & 1) == 0) even++;
            else odd++;
            oddCnt[i] = (int) odd;
            V[i] = b * even - (long) a * odd;
        }
        V[0] = 0; // empty prefix

        // positions of each odd (1‑based prefix index)
        int totalOdds = (int) odd;
        int[] oddPos = new int[totalOdds + 1]; // 1 … totalOdds
        int cur = 0;
        for (int i = 1; i <= n; ++i) {
            if ((nums[i - 1] & 1) == 1) {
                ++cur;
                oddPos[cur] = i;
            }
        }

        // coordinate compression of V values
        long[] all = V.clone();
        Arrays.sort(all);
        int m = 1;
        for (int i = 1; i < all.length; ++i) {
            if (all[i] != all[i - 1]) all[m++] = all[i];
        }
        long[] uniq = Arrays.copyOf(all, m);
        // map V -> compressed index (1‑based)
        int[] comp = new int[n + 1];
        for (int i = 0; i <= n; ++i) {
            int idx = Arrays.binarySearch(uniq, V[i]);
            comp[i] = idx + 1; // Fenwick is 1‑based
        }

        Fenwick bit = new Fenwick(m);
        long answer = 0;
        // insert prefix 0
        bit.add(comp[0], 1);
        long inserted = 1; // number of prefixes already in the tree
        int ptr = 0; // highest inserted prefix index

        for (int j = 1; j <= n; ++j) {
            int t = oddCnt[j];
            if (t == 0) continue; // y would be 0
            int limit = oddPos[t - 1]; // maximal i allowed
            while (ptr < limit) {
                ++ptr;
                bit.add(comp[ptr], 1);
                ++inserted;
            }
            // count prefixes with V >= V[j]
            long less = bit.sum(comp[j] - 1);
            long cnt = inserted - less;
            answer += cnt;
        }
        return answer;
    }
}
