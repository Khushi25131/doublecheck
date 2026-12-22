import java.util.*;

class Solution {
    public int minOperations(int[] nums) {
        int n = nums.length;
        if (n < 3) return -1;                     // no possible peak

        long[] leftCost = new long[n];
        int[] leftVal = new int[n];

        long prevCost = 0;
        int prev = 0; // value at previous position
        for (int i = 0; i < n; i++) {
            int cur = Math.max(prev + 1, 1);
            long add = Math.abs((long) cur - nums[i]);
            prevCost += add;
            leftCost[i] = prevCost;
            leftVal[i] = cur;
            prev = cur;
        }

        long[] rightCost = new long[n];
        int[] rightVal = new int[n];

        long nextCost = 0;
        int next = 0; // value at next (to the right) position
        for (int i = n - 1; i >= 0; i--) {
            int cur = Math.max(next + 1, 1);
            long add = Math.abs((long) cur - nums[i]);
            nextCost += add;
            rightCost[i] = nextCost;
            rightVal[i] = cur;
            next = cur;
        }

        long answer = Long.MAX_VALUE;

        for (int peak = 1; peak <= n - 2; peak++) {
            long leftC = leftCost[peak];
            int L = leftVal[peak];

            long rightC = rightCost[peak + 1];
            int R = rightVal[peak + 1];

            long total;
            if (L > R) {
                total = leftC + rightC;
            } else {
                long oldPeakCost = Math.abs((long) L - nums[peak]);
                long newPeakCost = Math.abs((long) (R + 1) - nums[peak]);
                total = leftC + rightC + (newPeakCost - oldPeakCost);
            }
            if (total < answer) answer = total;
        }

        return (int) answer;   // answer fits into int because constraints are small
    }
}
