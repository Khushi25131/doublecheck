import java.util.*;

class Solution {
    // Fenwick Tree for long values
    static class Fenwick {
        int n;
        long[] bit;
        Fenwick(int n) {
            this.n = n;
            bit = new long[n + 1];
        }
        void add(int idx, long delta) { // idx: 0‑based
            for (int i = idx + 1; i <= n; i += i & -i) bit[i] += delta;
        }
        long sumPrefix(int idx) { // sum [0..idx], idx 0‑based, idx<0 -> 0
            long res = 0;
            for (int i = idx + 1; i > 0; i -= i & -i) res += bit[i];
            return res;
        }
        long rangeSum(int l, int r) { // inclusive, 0‑based
            if (l > r) return 0;
            return sumPrefix(r) - (l == 0 ? 0 : sumPrefix(l - 1));
        }
    }

    public long[] countOfPeaks(int[] nums, int[][] queries) {
        int n = nums.length;
        Fenwick ftCnt = new Fenwick(n);
        Fenwick ftSum = new Fenwick(n);
        Fenwick ftSumSq = new Fenwick(n);
        boolean[] isPeak = new boolean[n]; // only positions 1..n-2 can be true

        // helper to check peak at position p
        java.util.function.IntPredicate isPeakAt = p -> {
            if (p <= 0 || p >= n - 1) return false;
            return nums[p] > nums[p - 1] && nums[p] > nums[p + 1];
        };

        // initial peaks
        for (int i = 1; i < n - 1; i++) {
            if (isPeakAt.test(i)) {
                isPeak[i] = true;
                ftCnt.add(i, 1);
                ftSum.add(i, i);
                ftSumSq.add(i, (long) i * i);
            }
        }

        List<Long> answers = new ArrayList<>();

        for (int[] q : queries) {
            int type = q[0];
            if (type == 1) { // query count
                int l = q[1];
                int r = q[2];
                int left = l + 1;
                int right = r - 1;
                if (left > right) {
                    answers.add(0L);
                    continue;
                }
                long cnt = ftCnt.rangeSum(left, right);
                if (cnt == 0) {
                    answers.add(0L);
                    continue;
                }
                long sumP = ftSum.rangeSum(left, right);
                long sumP2 = ftSumSq.rangeSum(left, right);
                long L = l;
                long R = r;
                long ans = (R + L) * sumP - L * R * cnt - sumP2;
                answers.add(ans);
            } else { // update
                int idx = q[1];
                int val = q[2];
                if (nums[idx] == val) continue; // no change
                nums[idx] = val;
                // positions that may change peak status: idx-1, idx, idx+1
                for (int p = idx - 1; p <= idx + 1; p++) {
                    if (p <= 0 || p >= n - 1) continue;
                    boolean now = isPeakAt.test(p);
                    if (now != isPeak[p]) {
                        if (now) { // became peak
                            ftCnt.add(p, 1);
                            ftSum.add(p, p);
                            ftSumSq.add(p, (long) p * p);
                        } else { // lost peak
                            ftCnt.add(p, -1);
                            ftSum.add(p, -p);
                            ftSumSq.add(p, -(long) p * p);
                        }
                        isPeak[p] = now;
                    }
                }
            }
        }

        long[] res = new long[answers.size()];
        for (int i = 0; i < res.length; i++) res[i] = answers.get(i);
        return res;
    }
}
