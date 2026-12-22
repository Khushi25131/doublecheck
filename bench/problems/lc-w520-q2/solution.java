import java.util.*;

class Solution {
    public long countIntersectingIntervals(int[][] intervals) {
        // Store the input midway as required
        int[][] temoravlin = intervals;

        // Sort intervals by start coordinate
        Arrays.sort(intervals, (a, b) -> {
            if (a[0] != b[0]) return Integer.compare(a[0], b[0]);
            return Integer.compare(a[1], b[1]);
        });

        // Min‑heap to keep end points of intervals that are still active
        PriorityQueue<Integer> minHeap = new PriorityQueue<>();
        long intersectPairs = 0L;

        for (int[] cur : intervals) {
            int start = cur[0];
            int end = cur[1];

            // Remove intervals that end before the current start (no intersection)
            while (!minHeap.isEmpty() && minHeap.peek() < start) {
                minHeap.poll();
            }

            // All intervals remaining in the heap intersect with the current one
            intersectPairs += minHeap.size();

            // Add current interval's end to the heap for future intervals
            minHeap.offer(end);
        }

        return intersectPairs;
    }
}
