import java.util.*;

class Solution {
    public int[] largestPower(int[] nums) {
        int n = nums.length;
        int[] power = new int[15];
        // work on a copy because we will reorder it
        int[] arr = Arrays.copyOf(nums, n);
        int len = n;                     // size of the current front block

        for (int bit = 14; bit >= 0; --bit) {
            int cnt = 0;
            for (int i = 0; i < len; ++i) {
                if (((arr[i] >> bit) & 1) == 1) cnt++;
            }
            power[14 - bit] = cnt;       // store answer for this bit

            // stable partition: first all with the bit, then the rest
            int[] tmp = new int[len];
            int p = 0;
            for (int i = 0; i < len; ++i) {
                if (((arr[i] >> bit) & 1) == 1) {
                    tmp[p++] = arr[i];
                }
            }
            for (int i = 0; i < len; ++i) {
                if (((arr[i] >> bit) & 1) == 0) {
                    tmp[p++] = arr[i];
                }
            }
            // copy back
            System.arraycopy(tmp, 0, arr, 0, len);

            len = cnt;                    // next iteration works on the new front block
        }
        return power;
    }
}
