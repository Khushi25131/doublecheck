import java.util.*;

class Solution {
    public long countValidSubstrings(String s) {
        int n = s.length();
        long answer = 0L;

        int lastA = -1;          // last position of 'a'
        int maxNearestA = -1;    // max nearestA among seen 'b'
        int invalidPos = -1;     // leftmost index that cannot be used

        for (int i = 0; i < n; i++) {
            char ch = s.charAt(i);
            if (ch == 'a') {
                lastA = i;
            } else if (ch == 'b') {
                if (lastA != -1) {
                    // this b has an a before it
                    maxNearestA = Math.max(maxNearestA, lastA);
                }
            } else { // ch == 'c'
                if (maxNearestA != -1) {
                    invalidPos = Math.max(invalidPos, maxNearestA);
                }
            }
            int left = invalidPos + 1;          // earliest allowed start
            answer += (long) (i - left + 1);    // number of valid substrings ending at i
        }
        return answer;
    }
}
