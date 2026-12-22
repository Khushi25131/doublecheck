import java.util.*;

class Solution {
    public int longestSubarray(int[] nums, int k) {
        int n = nums.length;
        int best = 0;

        for (int l = 0; l < n; l++) {
            long sum = 0;
            // store (2*value) % k for elements in current window [l..r]
            Set<Integer> mods = new HashSet<>();
            for (int r = l; r < n; r++) {
                sum += nums[r];
                int sumMod = (int) ((sum % k + k) % k);

                // add current element's contribution for possible negation
                int curMod = (int) ((2L * nums[r]) % k);
                if (curMod < 0) curMod += k;
                mods.add(curMod);

                // check if subarray [l..r] is valid
                if (sumMod == 0 || mods.contains(sumMod)) {
                    best = Math.max(best, r - l + 1);
                }
            }
        }
        return best;
    }
}
