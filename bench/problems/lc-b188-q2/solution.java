import java.util.*;

class Solution {
    public int maximumWidth(int[] planks) {
        int n = planks.length;

        // 1. frequency map
        Map<Long, Integer> cnt = new HashMap<>();
        for (int v : planks) {
            long key = v;
            cnt.put(key, cnt.getOrDefault(key, 0) + 1);
        }

        // distinct values sorted
        long[] values = new long[cnt.size()];
        int idx = 0;
        for (long v : cnt.keySet()) values[idx++] = v;
        Arrays.sort(values);
        int m = values.length;

        // 2. collect all candidate heights
        HashSet<Long> candidates = new HashSet<>();
        // single heights
        for (long v : values) candidates.add(v);
        // sums of two different planks
        for (int i = 0; i < n; ++i) {
            for (int j = i + 1; j < n; ++j) {
                candidates.add((long) planks[i] + (long) planks[j]);
            }
        }

        int best = 0;

        // 3. evaluate each candidate
        for (long H : candidates) {
            int single = cnt.getOrDefault(H, 0);
            int pairs = 0;

            for (int i = 0; i < m; ++i) {
                long v = values[i];
                if (v > H) break;               // complement would be negative
                long u = H - v;
                if (u < v) break;               // already processed this unordered pair
                Integer cntV = cnt.get(v);
                Integer cntU = cnt.get(u);
                if (cntU == null) continue;

                if (v == u) {
                    pairs += cntV / 2;
                } else {
                    pairs += Math.min(cntV, cntU);
                }
            }

            best = Math.max(best, single + pairs);
        }

        return best;
    }
}
