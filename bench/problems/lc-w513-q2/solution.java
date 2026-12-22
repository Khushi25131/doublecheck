import java.util.*;

class Solution {
    public int countRatioSubarrays(int[] nums, int a, int b) {
        int n = nums.length;
        long ans = 0;
        for (int i = 0; i < n; i++) {
            int even = 0, odd = 0;
            for (int j = i; j < n; j++) {
                if ((nums[j] & 1) == 0) even++;
                else odd++;
                if (odd > 0 && (long) even * b <= (long) a * odd) {
                    ans++;
                }
            }
        }
        return (int) ans;
    }
}
