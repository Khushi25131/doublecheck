import java.util.*;
import java.io.*;

class Solution {
    private static class Query {
        int l, r, idx, block;
        Query(int l, int r, int idx, int blockSize) {
            this.l = l;
            this.r = r;
            this.idx = idx;
            this.block = l / blockSize;
        }
    }

    public boolean[] validSubarrays(int[] nums, int k, int[][] queries) {
        int n = nums.length;
        int q = queries.length;
        int blockSize = (int) Math.sqrt(n) + 1;

        Query[] qs = new Query[q];
        for (int i = 0; i < q; i++) {
            qs[i] = new Query(queries[i][0], queries[i][1], i, blockSize);
        }

        Arrays.sort(qs, (a, b) -> {
            if (a.block != b.block) return Integer.compare(a.block, b.block);
            // optional optimisation: alternating order of r
            if ((a.block & 1) == 0) return Integer.compare(a.r, b.r);
            else return Integer.compare(b.r, a.r);
        });

        // maximum value of nums[i] is 1e5, allocate a bit more
        int maxVal = 100_000;
        int[] cnt = new int[maxVal + 1];
        int distinct = 0;
        int odd = 0;

        boolean[] ans = new boolean[q];
        int curL = 0, curR = -1; // empty interval

        for (Query qu : qs) {
            while (curL > qu.l) {
                curL--;
                int v = nums[curL];
                if (cnt[v] == 0) distinct++;
                if ((cnt[v] & 1) == 1) odd--; else odd++;
                cnt[v]++;
            }
            while (curR < qu.r) {
                curR++;
                int v = nums[curR];
                if (cnt[v] == 0) distinct++;
                if ((cnt[v] & 1) == 1) odd--; else odd++;
                cnt[v]++;
            }
            while (curL < qu.l) {
                int v = nums[curL];
                if ((cnt[v] & 1) == 1) odd--; else odd++;
                cnt[v]--;
                if (cnt[v] == 0) distinct--;
                curL++;
            }
            while (curR > qu.r) {
                int v = nums[curR];
                if ((cnt[v] & 1) == 1) odd--; else odd++;
                cnt[v]--;
                if (cnt[v] == 0) distinct--;
                curR--;
            }

            ans[qu.idx] = (distinct == k && odd == 0);
        }

        return ans;
    }
}
