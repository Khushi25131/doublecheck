# Search Insert Position

You are given a sorted array of `n` **distinct** integers and a `target`. Print the index (0-based) of `target` if it is present; otherwise print the index where it would be inserted to keep the array sorted.

**Input**
- Line 1: `n` (`1 <= n <= 10^5`)
- Line 2: `n` distinct integers in increasing order (`-10^4 <= a[i] <= 10^4`)
- Line 3: `target` (`-10^4 <= target <= 10^4`)

**Output**
One integer: the index.

**Example 1**
```
4
1 3 5 6
5
```
Output: `2`

**Example 2**
```
4
1 3 5 6
2
```
Output: `1`
