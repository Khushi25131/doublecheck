import java.util.*;

class Solution {
    // Merge‑Sort Segment Tree
    static class MergeSortTree {
        int n;
        int[][] tree; // each node stores sorted values

        MergeSortTree(int[] arr) {
            n = arr.length;
            tree = new int[4 * n][];
            build(1, 0, n - 1, arr);
        }

        private void build(int node, int l, int r, int[] arr) {
            if (l == r) {
                tree[node] = new int[]{arr[l]};
                return;
            }
            int mid = (l + r) >>> 1;
            build(node << 1, l, mid, arr);
            build(node << 1 | 1, mid + 1, r, arr);
            tree[node] = merge(tree[node << 1], tree[node << 1 | 1]);
        }

        private int[] merge(int[] a, int[] b) {
            int[] c = new int[a.length + b.length];
            int i = 0, j = 0, k = 0;
            while (i < a.length && j < b.length) {
                if (a[i] <= b[j]) c[k++] = a[i++];
                else c[k++] = b[j++];
            }
            while (i < a.length) c[k++] = a[i++];
            while (j < b.length) c[k++] = b[j++];
            return c;
        }

        // count of numbers > val in [ql,qr]
        int query(int ql, int qr, int val) {
            return query(1, 0, n - 1, ql, qr, val);
        }

        private int query(int node, int l, int r, int ql, int qr, int val) {
            if (qr < l || r < ql) return 0;
            if (ql <= l && r <= qr) {
                int[] arr = tree[node];
                // first index > val
                int idx = upperBound(arr, val);
                return arr.length - idx;
            }
            int mid = (l + r) >>> 1;
            return query(node << 1, l, mid, ql, qr, val) +
                   query(node << 1 | 1, mid + 1, r, ql, qr, val);
        }

        // first position > target
        private int upperBound(int[] a, int target) {
            int lo = 0, hi = a.length;
            while (lo < hi) {
                int mid = (lo + hi) >>> 1;
                if (a[mid] <= target) lo = mid + 1;
                else hi = mid;
            }
            return lo;
        }
    }

    public long shadowPairs(int[] nums) {
        int n = nums.length;
        // next smaller element to the right
        int[] nextSmaller = new int[n];
        Arrays.fill(nextSmaller, n);
        Deque<Integer> stack = new ArrayDeque<>();
        for (int i = 0; i < n; i++) {
            while (!stack.isEmpty() && nums[i] < nums[stack.peek()]) {
                nextSmaller[stack.pop()] = i;
            }
            stack.push(i);
        }

        MergeSortTree mst = new MergeSortTree(nums);
        long ans = 0L;
        for (int i = 0; i < n; i++) {
            int r = nextSmaller[i] - 1;
            if (i + 1 <= r) {
                ans += mst.query(i + 1, r, nums[i]);
            }
        }
        return ans;
    }
}
