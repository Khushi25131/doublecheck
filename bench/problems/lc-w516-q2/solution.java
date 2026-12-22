import java.util.*;

class Solution {
    public List<List<Integer>> findDisappearedNumbers(int[] nums, int lower, int upper) {
        // Sort a copy of the array
        int[] copy = Arrays.copyOf(nums, nums.length);
        Arrays.sort(copy);

        List<List<Integer>> res = new ArrayList<>();

        int prev = lower - 1; // the last number we have seen (or lower-1 initially)

        int i = 0;
        while (i < copy.length) {
            int val = copy[i];

            // skip values outside the [lower, upper] range
            if (val < lower) {
                // move to next distinct value
                while (i < copy.length && copy[i] == val) i++;
                continue;
            }
            if (val > upper) break; // all further values are > upper because array is sorted

            // skip duplicates
            while (i + 1 < copy.length && copy[i + 1] == val) i++;

            // now val is a distinct number within range
            if (val > prev + 1) {
                // there is a missing interval from prev+1 to val-1
                List<Integer> range = new ArrayList<>(2);
                range.add(prev + 1);
                range.add(val - 1);
                res.add(range);
            }
            prev = val;
            i++;
        }

        // handle tail interval after the last seen number
        if (prev < upper) {
            List<Integer> range = new ArrayList<>(2);
            range.add(prev + 1);
            range.add(upper);
            res.add(range);
        }

        return res;
    }
}
