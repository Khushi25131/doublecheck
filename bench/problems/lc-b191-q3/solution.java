import java.util.*;
import java.io.*;

class Solution {
    public int minDays(int n) {
        // pre‑compute all possible streak sums
        List<Integer> sums = new ArrayList<>();
        List<Integer> lens = new ArrayList<>();
        for (int k = 1; ; k++) {
            int s = k * (k + 1) / 2;
            if (s > n) break;
            sums.add(s);
            lens.add(k);
        }

        final int INF = 1_000_000_000;
        int[] dp = new int[n + 1];
        Arrays.fill(dp, INF);
        dp[0] = 0;                     // ends with a skip after 0 points

        for (int i = 0; i <= n; i++) {
            if (dp[i] == INF) continue;
            for (int idx = 0; idx < sums.size(); idx++) {
                int s = sums.get(idx);
                int k = lens.get(idx);
                int nxt = i + s;
                if (nxt > n) break;
                dp[nxt] = Math.min(dp[nxt], dp[i] + k + 1); // streak + following skip
            }
        }

        int answer = INF;

        // case: schedule ends with a skip (remove the useless final skip)
        if (dp[n] != INF) answer = Math.min(answer, dp[n] - 1);

        // case: schedule ends without a final skip
        for (int i = 0; i <= n; i++) {
            if (dp[i] == INF) continue;
            for (int idx = 0; idx < sums.size(); idx++) {
                int s = sums.get(idx);
                int k = lens.get(idx);
                if (i + s == n) {
                    answer = Math.min(answer, dp[i] + k);
                } else if (i + s > n) {
                    break;
                }
            }
        }

        return answer;
    }
}
