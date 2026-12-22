import java.util.*;

class Solution {
    public boolean[] transformStr(String s, String[] strs) {
        int n = s.length();
        int[] prefOnesS = new int[n];
        int cnt1S = 0;
        for (int i = 0; i < n; i++) {
            if (s.charAt(i) == '1') cnt1S++;
            prefOnesS[i] = cnt1S;
        }
        int total1S = cnt1S;
        int total0S = n - total1S;

        boolean[] ans = new boolean[strs.length];

        for (int idx = 0; idx < strs.length; idx++) {
            String t = strs[idx];
            int fixed1 = 0, fixed0 = 0, totalQ = 0;
            for (int i = 0; i < n; i++) {
                char c = t.charAt(i);
                if (c == '1') fixed1++;
                else if (c == '0') fixed0++;
                else totalQ++;
            }
            int need1 = total1S - fixed1;
            int need0 = total0S - fixed0;
            // basic count check
            if (need1 < 0 || need0 < 0 || need1 + need0 != totalQ) {
                ans[idx] = false;
                continue;
            }

            boolean ok = true;
            int prefFixed1 = 0;
            int prefQ = 0;
            for (int i = 0; i < n; i++) {
                char c = t.charAt(i);
                if (c == '1') prefFixed1++;
                else if (c == '?') prefQ++;

                int maxOnesUpToI = prefOnesS[i] - prefFixed1; // capacity of ones among '?' up to i
                if (maxOnesUpToI < 0) { // already exceeded original ones
                    ok = false;
                    break;
                }
                int remQ = totalQ - prefQ;
                int minOnesNeededUpToI = Math.max(0, need1 - remQ); // we must have placed at least this many ones by now
                if (minOnesNeededUpToI > maxOnesUpToI) {
                    ok = false;
                    break;
                }
            }
            ans[idx] = ok;
        }
        return ans;
    }
}
