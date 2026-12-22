class Solution {
    public int longestSubarray(int[] nums, int k) {
        int n = nums.length;
        int[] pref = new int[n + 1];
        for (int i = 0; i < n; i++) {
            pref[i + 1] = (int) ((pref[i] + (long) nums[i]) % k);
            if (pref[i + 1] < 0) pref[i + 1] += k;
        }

        // earliest occurrence of each modulo for normal case
        int[] first = new int[k];
        java.util.Arrays.fill(first, -1);
        first[0] = 0;
        int ans = 0;

        // earliest occurrence of each (pref + 2*nums[i]) % k for negation at position i
        int[] firstNeg = new int[k];
        java.util.Arrays.fill(firstNeg, -1);

        for (int i = 0; i <= n; i++) {
            int cur = pref[i];

            // case 1: sum divisible by k
            if (first[cur] != -1) {
                ans = Math.max(ans, i - first[cur]);
            } else {
                first[cur] = i;
            }

            // case 2: subarray where the first element is negated
            if (i < n) {
                int v = (int) ((2L * nums[i]) % k);
                if (v < 0) v += k;
                int key = cur + v;
                if (key >= k) key -= k;
                if (firstNeg[key] == -1) firstNeg[key] = i;
            }

            // case 3: subarray where some earlier element was negated
            if (firstNeg[cur] != -1) {
                ans = Math.max(ans, i - firstNeg[cur]);
            }
        }
        return ans;
    }
}
