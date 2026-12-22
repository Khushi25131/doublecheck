import java.util.*;

class Solution {
    private static final int MAX_N = 50;
    private static final int MAX_VAL = 20;
    private static final int SHIFT = MAX_VAL * MAX_N;          // 1000
    private static final int RANGE = SHIFT * 2 + 1;            // -1000 … 1000

    public int longestMirrorSubsequence(int[] nums) {
        int n = nums.length;

        // leftBest[i][s] – prefix 0..i-1
        int[][] leftBest = new int[n + 1][RANGE];
        for (int[] row : leftBest) Arrays.fill(row, -1);
        leftBest[0][SHIFT] = 0; // sum 0, length 0

        for (int i = 0; i < n; i++) {
            int[] prev = leftBest[i];
            int[] cur = leftBest[i + 1];
            // copy previous values
            System.arraycopy(prev, 0, cur, 0, RANGE);
            int x = nums[i];
            for (int s = 0; s < RANGE; s++) {
                if (prev[s] >= 0) {
                    int ns = s + x;
                    if (ns >= 0 && ns < RANGE) {
                        cur[ns] = Math.max(cur[ns], prev[s] + 1);
                    }
                }
            }
        }

        // rightBest[i][s] – suffix i..n-1
        int[][] rightBest = new int[n + 1][RANGE];
        for (int[] row : rightBest) Arrays.fill(row, -1);
        rightBest[n][SHIFT] = 0;

        for (int i = n - 1; i >= 0; i--) {
            int[] prev = rightBest[i + 1];
            int[] cur = rightBest[i];
            System.arraycopy(prev, 0, cur, 0, RANGE);
            int x = nums[i];
            for (int s = 0; s < RANGE; s++) {
                if (prev[s] >= 0) {
                    int ns = s + x;
                    if (ns >= 0 && ns < RANGE) {
                        cur[ns] = Math.max(cur[ns], prev[s] + 1);
                    }
                }
            }
        }

        int answer = 1; // single element is always valid

        // even length, split between positions
        for (int split = 0; split <= n; split++) {
            int[] left = leftBest[split];
            int[] right = rightBest[split];
            for (int s = 0; s < RANGE; s++) {
                int l = left[s];
                int r = right[s];
                if (l >= 0 && r >= 0) {
                    int cand = 2 * Math.min(l, r);
                    if (cand > answer) answer = cand;
                }
            }
        }

        // odd length, choose a middle element
        for (int mid = 0; mid < n; mid++) {
            int[] left = leftBest[mid];
            int[] right = rightBest[mid + 1];
            for (int s = 0; s < RANGE; s++) {
                int l = left[s];
                int r = right[s];
                if (l >= 0 && r >= 0) {
                    int cand = 2 * Math.min(l, r) + 1;
                    if (cand > answer) answer = cand;
                }
            }
        }

        return answer;
    }
}
