import java.util.*;

class Solution {
    private static final int INF = 1_000_000_000;

    public int minOperations(int[] nums, int sum) {
        int n = nums.length;
        int[] dp = new int[sum + 1];
        Arrays.fill(dp, INF);
        dp[0] = 0;                       // empty subset

        for (int a : nums) {
            // ---- 1. BFS for this element ----
            int[] best = new int[sum + 1];
            Arrays.fill(best, INF);
            Queue<Integer> q = new ArrayDeque<>();

            if (a <= sum) {
                best[a] = 0;
                q.add(a);
            }

            while (!q.isEmpty()) {
                int cur = q.poll();
                int curDist = best[cur];

                // operation: multiply by 2
                long mul = (long) cur * 2;
                if (mul <= sum && best[(int) mul] == INF) {
                    best[(int) mul] = curDist + 1;
                    q.add((int) mul);
                }

                // operation: floor divide by 2
                int div = cur / 2;
                if (div > 0 && best[div] == INF) {
                    best[div] = curDist + 1;
                    q.add(div);
                }
            }

            // collect reachable (value, cost) pairs, ignore value 0
            List<int[]> options = new ArrayList<>();
            for (int v = 1; v <= sum; ++v) {
                if (best[v] != INF) {
                    options.add(new int[]{v, best[v]});
                }
            }

            // ---- 2. DP transition ----
            int[] next = dp.clone();   // skipping the element is allowed
            for (int[] opt : options) {
                int val = opt[0];
                int cost = opt[1];
                for (int t = 0; t + val <= sum; ++t) {
                    if (dp[t] == INF) continue;
                    int newCost = dp[t] + cost;
                    if (newCost < next[t + val]) {
                        next[t + val] = newCost;
                    }
                }
            }
            dp = next;
        }

        return dp[sum] == INF ? -1 : dp[sum];
    }
}
