import java.util.*;

class Solution {
    private static final int MAX = 100_000;
    private static final int[] spf = new int[MAX + 1]; // smallest prime factor

    // build smallest prime factor table once
    static {
        for (int i = 2; i <= MAX; i++) {
            if (spf[i] == 0) {               // i is prime
                for (int j = i; j <= MAX; j += i) {
                    if (spf[j] == 0) spf[j] = i;
                }
            }
        }
    }

    // return list of distinct prime factors of x (x >= 2)
    private static List<Integer> factor(int x) {
        List<Integer> res = new ArrayList<>();
        while (x > 1) {
            int p = spf[x];
            res.add(p);
            while (x % p == 0) x /= p;
        }
        return res;
    }

    public int longestSubarray(int[] nums, int k) {
        if (k == 0) return 0; // impossible, every number has at least one prime

        int n = nums.length;
        // map prime -> how many numbers in current window contain it
        HashMap<Integer, Integer> cnt = new HashMap<>();
        int distinct = 0;
        int left = 0;
        int best = 0;

        for (int right = 0; right < n; right++) {
            // add nums[right]
            for (int p : factor(nums[right])) {
                int newVal = cnt.getOrDefault(p, 0) + 1;
                cnt.put(p, newVal);
                if (newVal == 1) distinct++; // first occurrence in window
            }

            // shrink while invalid
            while (distinct > k) {
                for (int p : factor(nums[left])) {
                    int newVal = cnt.get(p) - 1;
                    if (newVal == 0) {
                        cnt.remove(p);
                        distinct--;
                    } else {
                        cnt.put(p, newVal);
                    }
                }
                left++;
            }

            // now window [left .. right] is valid
            best = Math.max(best, right - left + 1);
        }

        return best;
    }
}
