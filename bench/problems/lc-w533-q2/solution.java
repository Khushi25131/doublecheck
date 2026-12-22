import java.util.*;

class Solution {
    public long extremumRatioSum(int[] nums) {
        long ans = 0;
        int n = nums.length;
        int i = 0;
        while (i < n) {
            int j = i;
            while (j + 1 < n && nums[j + 1] == nums[i]) {
                j++;
            }
            long len = j - i + 1;
            ans += len * (len + 1) / 2; // all subarrays inside this equal segment have min==max
            i = j + 1;
        }
        return ans;
    }
}
