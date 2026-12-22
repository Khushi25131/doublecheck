import java.util.HashMap;
import java.util.Map;

class Solution {
    private static class State {
        int firstIdx;   // first occurrence index
        int prevIdx;    // previous occurrence index
        int diff;       // expected spacing (valid only when count >= 2)
        int count;      // number of occurrences seen so far
        boolean ok;     // still possible to be special

        State(int idx) {
            this.firstIdx = idx;
            this.prevIdx = idx;
            this.count = 1;
            this.ok = true;
        }
    }

    public int countSpecialIntegers(int[] nums) {
        Map<Integer, State> map = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int v = nums[i];
            State st = map.get(v);
            if (st == null) {
                map.put(v, new State(i));
                continue;
            }

            // already seen before
            if (!st.ok) {
                // already invalid, just update counters for completeness
                st.count++;
                st.prevIdx = i;
                continue;
            }

            if (st.count == 1) {
                // second occurrence: we can determine the spacing
                st.diff = i - st.firstIdx;
                st.prevIdx = i;
                st.count = 2;
            } else {
                // third or later occurrence: must respect spacing
                if (i - st.prevIdx != st.diff) {
                    st.ok = false; // not equally spaced
                }
                st.prevIdx = i;
                st.count++;
            }
        }

        int answer = 0;
        for (State st : map.values()) {
            if (st.ok && st.count >= 3) {
                answer++;
            }
        }
        return answer;
    }
}
