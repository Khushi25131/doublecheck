import java.util.*;

class Solution {
    public int minMaxWaitingTime(int[] demand, int[] fuel) {
        int n = demand.length;
        int totalDemand = 0;
        for (int d : demand) totalDemand += d;

        int maxCars = canServe(demand, fuel, Integer.MAX_VALUE);
        if (maxCars == 0) return -1;

        int low = 0, high = totalDemand;          // inclusive lower bound, exclusive upper
        while (low < high) {
            int mid = (low + high) >>> 1;
            if (canServe(demand, fuel, mid) >= maxCars) {
                high = mid;
            } else {
                low = mid + 1;
            }
        }
        return low;
    }

    /** returns the maximum number of cars that can be served
        while every waiting time is ≤ limit */
    private int canServe(int[] demand, int[] fuel, int limit) {
        // state = packed long: f0(6 bits) | f1(6) | t0(10) | t1(10) | prev(10)
        // enough bits: 6+6+10+10+10 = 42 < 64
        Set<Long> cur = new HashSet<>();
        cur.add(pack(fuel[0], fuel[1], 0, 0, 0));

        int served = 0;
        for (int d : demand) {
            Set<Long> nxt = new HashSet<>();
            for (long st : cur) {
                int f0 = (int) ((st >>> 36) & 0x3F);
                int f1 = (int) ((st >>> 30) & 0x3F);
                int t0 = (int) ((st >>> 20) & 0x3FF);
                int t1 = (int) ((st >>> 10) & 0x3FF);
                int prev = (int) (st & 0x3FF);

                // dispenser 0
                if (f0 >= d) {
                    int start = Math.max(prev, t0);
                    int wait = start - prev;
                    if (wait <= limit) {
                        int nf0 = f0 - d;
                        int nt0 = start + d;
                        nxt.add(pack(nf0, f1, nt0, t1, start));
                    }
                }
                // dispenser 1
                if (f1 >= d) {
                    int start = Math.max(prev, t1);
                    int wait = start - prev;
                    if (wait <= limit) {
                        int nf1 = f1 - d;
                        int nt1 = start + d;
                        nxt.add(pack(f0, nf1, t0, nt1, start));
                    }
                }
            }
            if (nxt.isEmpty()) break;
            cur = nxt;
            served++;
        }
        return served;
    }

    /** pack five integers into a long */
    private long pack(int f0, int f1, int t0, int t1, int prev) {
        long res = 0;
        res |= ((long) f0 & 0x3F) << 36;
        res |= ((long) f1 & 0x3F) << 30;
        res |= ((long) t0 & 0x3FF) << 20;
        res |= ((long) t1 & 0x3FF) << 10;
        res |= ((long) prev & 0x3FF);
        return res;
    }
}
