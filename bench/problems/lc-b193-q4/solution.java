import java.util.*;

class Solution {
    // ---------- Trie ----------
    private static final int ALPH = 10;          // 'a' .. 'j'
    private static class Node {
        Node[] child = new Node[ALPH];
        int idx = -1;                            // word index, -1 if none
    }

    // ---------- result of a subtree ----------
    private static class Info {
        long inv;                // minimal inversions inside this subtree
        int[] posList;           // sorted array of positions (pos values)
        Info(long inv, int[] posList) {
            this.inv = inv;
            this.posList = posList;
        }
    }

    private int[] pos;            // pos[i] = position of i in target

    public int minInversions(String[] words, int[] target) {
        int n = words.length;
        pos = new int[n];
        for (int i = 0; i < n; ++i) pos[target[i]] = i;

        Node root = new Node();
        for (int i = 0; i < n; ++i) {
            String w = words[i];
            Node cur = root;
            for (int j = 0; j < w.length(); ++j) {
                int c = w.charAt(j) - 'a';
                if (cur.child[c] == null) cur.child[c] = new Node();
                cur = cur.child[c];
            }
            cur.idx = i;                     // mark word end
        }

        Info ans = dfs(root);
        return (int) ans.inv;               // fits into int ( ≤ n*(n-1)/2 )
    }

    // ---------- depth‑first processing ----------
    private Info dfs(Node node) {
        long inv = 0;
        List<int[]> childLists = new ArrayList<>();

        // process children
        for (int c = 0; c < ALPH; ++c) {
            Node ch = node.child[c];
            if (ch != null) {
                Info ci = dfs(ch);
                inv += ci.inv;
                childLists.add(ci.posList);
            }
        }

        // block of the node itself (if marked)
        int[] selfList = null;
        if (node.idx != -1) {
            int p = pos[node.idx];
            // inversions caused by node being before each child
            for (int[] lst : childLists) {
                inv += countSmaller(lst, p);
            }
            selfList = new int[]{p};
        }

        // optimal ordering of the children
        int k = childLists.size();
        if (k > 0) {
            // pre‑compute w[i][j]
            long[][] w = new long[k][k];
            for (int i = 0; i < k; ++i) {
                for (int j = i + 1; j < k; ++j) {
                    long wij = countPairsGreater(childLists.get(i), childLists.get(j));
                    w[i][j] = wij;
                    w[j][i] = (long) childLists.get(i).length * childLists.get(j).length - wij;
                }
            }

            // DP over subsets
            int full = 1 << k;
            long[] dp = new long[full];
            Arrays.fill(dp, Long.MAX_VALUE / 4);
            dp[0] = 0;
            for (int mask = 0; mask < full; ++mask) {
                if (dp[mask] == Long.MAX_VALUE / 4) continue;
                for (int nxt = 0; nxt < k; ++nxt) if ((mask & (1 << nxt)) == 0) {
                    long add = 0;
                    for (int prev = 0; prev < k; ++prev) if ((mask & (1 << prev)) != 0) {
                        add += w[prev][nxt];
                    }
                    int nmask = mask | (1 << nxt);
                    long cand = dp[mask] + add;
                    if (cand < dp[nmask]) dp[nmask] = cand;
                }
            }
            inv += dp[full - 1];
        }

        // merge all sorted lists (selfList first, order inside children irrelevant)
        int totalSize = (selfList == null ? 0 : 1);
        for (int[] lst : childLists) totalSize += lst.length;
        int[] merged = new int[totalSize];
        int idx = 0;
        if (selfList != null) {
            merged[idx++] = selfList[0];
        }
        // merge children lists one by one (they are already sorted)
        for (int[] lst : childLists) {
            for (int v : lst) merged[idx++] = v;
        }
        Arrays.sort(merged);   // final order does not matter for parent, only sortedness

        return new Info(inv, merged);
    }

    // count elements in sorted array a that are < value
    private static long countSmaller(int[] a, int value) {
        int lo = 0, hi = a.length;
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (a[mid] < value) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }

    // count pairs (x in a, y in b) with x > y ; both arrays sorted
    private static long countPairsGreater(int[] a, int[] b) {
        long cnt = 0;
        int j = 0;
        for (int x : a) {
            while (j < b.length && b[j] < x) ++j;
            cnt += j;
        }
        return cnt;
    }
}
