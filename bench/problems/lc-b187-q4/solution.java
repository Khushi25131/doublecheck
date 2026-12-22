import java.util.*;

class Solution {
    public int minCost(String source, String target, List<List<String>> rules, int[] costs) {
        int n = source.length();
        // intervals starting at each position
        @SuppressWarnings("unchecked")
        ArrayList<int[]>[] startAt = new ArrayList[n];
        for (int i = 0; i < n; i++) startAt[i] = new ArrayList<>();

        // pre‑process each rule
        for (int r = 0; r < rules.size(); r++) {
            String pattern = rules.get(r).get(0);
            String repl = rules.get(r).get(1);
            int len = pattern.length();
            int baseCost = costs[r];
            int wild = 0;
            for (char c : pattern.toCharArray()) if (c == '*') wild++;

            // slide over the strings
            for (int l = 0; l + len <= n; l++) {
                // pattern must match source (wildcards allowed)
                boolean ok = true;
                for (int j = 0; j < len; j++) {
                    char pc = pattern.charAt(j);
                    if (pc != '*' && pc != source.charAt(l + j)) {
                        ok = false;
                        break;
                    }
                }
                if (!ok) continue;

                // replacement must equal target substring
                if (!target.regionMatches(l, repl, 0, len)) continue;

                int cost = baseCost + wild;
                int end = l + len;
                startAt[l].add(new int[]{end, cost});
            }
        }

        final int INF = Integer.MAX_VALUE / 4;
        int[] dp = new int[n + 1];
        Arrays.fill(dp, INF);
        dp[0] = 0;

        for (int pos = 0; pos < n; pos++) {
            if (dp[pos] == INF) continue;

            // leave character unchanged if already equal
            if (source.charAt(pos) == target.charAt(pos)) {
                dp[pos + 1] = Math.min(dp[pos + 1], dp[pos]);
            }

            // apply any rule starting here
            for (int[] it : startAt[pos]) {
                int end = it[0];
                int cost = it[1];
                dp[end] = Math.min(dp[end], dp[pos] + cost);
            }
        }

        return dp[n] == INF ? -1 : dp[n];
    }
}
