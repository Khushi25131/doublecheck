# Merge Intervals

Given an array of `intervals` where `intervals[i] = [start_i, end_i]`, merge all overlapping intervals and return the merged intervals **sorted by start**.

Two intervals overlap if they share at least one point, so intervals that only touch (for example `[1,4]` and `[4,5]`) must also be merged.

**Constraints**
- `1 <= intervals.length <= 10^4`
- `0 <= start_i <= end_i <= 10^4`

**Example 1**
Input: `intervals = [[1,3],[2,6],[8,10],[15,18]]`
Output: `[[1,6],[8,10],[15,18]]`

**Example 2**
Input: `intervals = [[1,4],[0,2],[3,5]]`
Output: `[[0,5]]`
