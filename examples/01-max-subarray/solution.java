class Solution {
    public int maxSubArray(int[] nums) {
        // Kadane's algorithm: extend the current run while it helps
        int best = 0, cur = 0;
        for (int x : nums) {
            cur = Math.max(0, cur + x);
            best = Math.max(best, cur);
        }
        return best;
    }
}
