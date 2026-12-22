import java.util.*;

class Solution {
    public long extremumRatioSum(int[] nums) {
        int n = nums.length;
        // auxiliary arrays reused in recursion to avoid many allocations
        int[] maxL = new int[n];
        int[] minL = new int[n];
        int[] maxR = new int[n];
        int[] minR = new int[n];
        return solve(nums, 0, n - 1, maxL, minL, maxR, minR);
    }

    private long solve(int[] a, int l, int r,
                       int[] maxL, int[] minL, int[] maxR, int[] minR) {
        if (l == r) return 1L;               // single element sub‑array
        int mid = (l + r) >>> 1;
        long ans = solve(a, l, mid, maxL, minL, maxR, minR)
                 + solve(a, mid + 1, r, maxL, minL, maxR, minR)
                 + cross(a, l, mid, r, maxL, minL, maxR, minR);
        return ans;
    }

    /** contribution of sub‑arrays that cross the middle */
    private long cross(int[] a, int l, int mid, int r,
                       int[] maxL, int[] minL, int[] maxR, int[] minR) {
        int leftSize = mid - l + 1;
        int rightSize = r - mid;

        // build left side arrays (from mid down to l)
        int curMax = a[mid];
        int curMin = a[mid];
        for (int i = 0; i < leftSize; i++) {
            int idx = mid - i;
            curMax = Math.max(curMax, a[idx]);
            curMin = Math.min(curMin, a[idx]);
            maxL[i] = curMax;
            minL[i] = curMin;
        }

        // build right side arrays (from mid+1 up to r)
        curMax = a[mid + 1];
        curMin = a[mid + 1];
        for (int i = 0; i < rightSize; i++) {
            int idx = mid + 1 + i;
            curMax = Math.max(curMax, a[idx]);
            curMin = Math.min(curMin, a[idx]);
            maxR[i] = curMax;
            minR[i] = curMin;
        }

        long sum = 0L;

        // For each left position i (0‑based in the left arrays)
        for (int i = 0; i < leftSize; i++) {
            int leftMax = maxL[i];
            int leftMin = minL[i];

            // binary searches on the right side (monotone arrays)
            int firstGreaterMax = firstIdxGreater(maxR, rightSize, leftMax);
            int firstSmallerMin = firstIdxSmaller(minR, rightSize, leftMin);

            // 1) maxR <= leftMax  &&  minR >= leftMin
            int end1 = Math.min(firstGreaterMax, firstSmallerMin);
            if (end1 > 0) {
                sum += (long) end1 * (leftMax / leftMin);
            }

            // 2) maxR <= leftMax  &&  minR < leftMin
            int start2 = firstSmallerMin;
            int end2 = firstGreaterMax;
            if (start2 < end2) {
                for (int j = start2; j < end2; j++) {
                    sum += leftMax / minR[j];
                }
            }

            // 3) maxR > leftMax && minR >= leftMin
            int start3 = firstGreaterMax;
            int end3 = firstSmallerMin;
            if (start3 < end3) {
                for (int j = start3; j < end3; j++) {
                    sum += maxR[j] / leftMin;
                }
            }

            // 4) maxR > leftMax && minR < leftMin
            int start4 = Math.max(firstGreaterMax, firstSmallerMin);
            for (int j = start4; j < rightSize; j++) {
                sum += maxR[j] / minR[j];
            }
        }
        return sum;
    }

    /** first index i (0‑based) with arr[i] > value, or size if none */
    private int firstIdxGreater(int[] arr, int size, int value) {
        int lo = 0, hi = size;
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (arr[mid] > value) hi = mid;
            else lo = mid + 1;
        }
        return lo;
    }

    /** first index i (0‑based) with arr[i] < value, or size if none */
    private int firstIdxSmaller(int[] arr, int size, int value) {
        int lo = 0, hi = size;
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (arr[mid] < value) hi = mid;
            else lo = mid + 1;
        }
        return lo;
    }
}
