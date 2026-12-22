import java.util.*;

class Solution {
    private static final long MOD = 1_000_000_007L;
    private static long[] fact;
    private static long[] invFact;
    private static int MAX = 0;

    // fast exponentiation
    private static long modPow(long a, long e) {
        long res = 1;
        a %= MOD;
        while (e > 0) {
            if ((e & 1) == 1) res = (res * a) % MOD;
            a = (a * a) % MOD;
            e >>= 1;
        }
        return res;
    }

    // binomial n choose r modulo MOD
    private static long C(int n, int r) {
        if (r < 0 || r > n) return 0;
        return (((fact[n] * invFact[r]) % MOD) * invFact[n - r]) % MOD;
    }

    // ensure factorial tables are large enough
    private static void ensurePrecalc(int need) {
        if (need <= MAX) return;
        int newMax = need;
        fact = new long[newMax + 1];
        invFact = new long[newMax + 1];
        fact[0] = 1;
        for (int i = 1; i <= newMax; i++) {
            fact[i] = (fact[i - 1] * i) % MOD;
        }
        invFact[newMax] = modPow(fact[newMax], MOD - 2);
        for (int i = newMax; i > 0; i--) {
            invFact[i - 1] = (invFact[i] * i) % MOD;
        }
        MAX = newMax;
    }

    public int countValidSequences(int n, int k) {
        // maximum argument needed for binomials
        int maxNeeded = Math.max(n - 1, (n + k) / 2); // (n+k)/2 -1 +1
        ensurePrecalc(maxNeeded + 5); // a small safety margin

        long total = C(n - 1, k - 1); // all compositions

        long odd = 0;
        if (((n - k) & 1) == 0) { // n - k even
            int top = (n + k) / 2 - 1;
            odd = C(top, k - 1);
        }

        long ans = (total - odd) % MOD;
        if (ans < 0) ans += MOD;
        return (int) ans;
    }
}
