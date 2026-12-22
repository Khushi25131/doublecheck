import java.util.*;

class Solution {
    public int kthDigit(long k) {
        // first 9 digits: "123456789"
        if (k <= 9) {
            return (int) (k);               // digit equals its value
        }
        k -= 9; // skip the first block

        // iterate over digit lengths d >= 2
        long pow10 = 1; // 10^{d-2}
        for (int d = 2; ; d++) {
            // pow10 = 10^{d-2}
            if (d == 2) pow10 = 1;          // 10^{0}
            else pow10 *= 10;               // multiply by 10 each step

            // number of blocks with d digits = 9 * 10^{d-2}
            long blocks = 9L * pow10;
            // total digits contributed by this group
            // careful with overflow, but values stay < 9e15 < Long.MAX_VALUE
            long groupDigits = blocks * 10L * d; // = 9 * 10^{d-1} * d

            if (k > groupDigits) {
                k -= groupDigits;
                continue;
            }

            // we are inside this group
            long blockIdx = (k - 1) / (10L * d);          // 0‑based
            long offsetInBlock = (k - 1) % (10L * d);
            int numIdx = (int) (offsetInBlock / d);       // 0..9
            int digitIdx = (int) (offsetInBlock % d);     // 0..d-1

            long b = pow10 + blockIdx;                    // actual block number
            long number;
            if ((b & 1) == 0) { // even
                number = 10L * b + numIdx;
            } else {           // odd
                number = 10L * b + (9 - numIdx);
            }

            String s = Long.toString(number);
            return s.charAt(digitIdx) - '0';
        }
    }
}
