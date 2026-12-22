import java.util.*;

class Solution {
    public int resilientSubarray(int[] nums, int k) {
        int n = nums.length;
        int maxLen = 1; // at least length 1 is always resilient
        int i = 0;
        while (i < n) {
            int r = ((nums[i] % k) + k) % k; // residue in [0,k-1]
            int j = i;
            while (j < n && ((nums[j] % k) + k) % k == r) {
                j++;
            }
            int blockLen = j - i; // length of contiguous segment with same residue r

            int candidate;
            if (r == 0) {
                // (len-1)*0 == 0 always true
                candidate = blockLen;
            } else {
                int g = gcd(r, k);
                int step = k / g;                 // minimal positive t such that (t * r) % k == 0
                // we need length L = 1 + m * step, L <= blockLen, maximize L
                int m = (blockLen - 1) / step;    // integer division, may be 0
                candidate = 1 + m * step;
            }
            if (candidate > maxLen) maxLen = candidate;

            i = j; // move to next block
        }
        return maxLen;
    }

    private int gcd(int a, int b) {
        while (b != 0) {
            int tmp = a % b;
            a = b;
            b = tmp;
        }
        return a;
    }
}
