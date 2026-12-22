import java.util.*;

class Solution {
    public int maximumGap(String skill, String station) {
        int n = skill.length();
        int m = station.length();
        if (n == 1) return 0;

        // encode chars as 0..25
        int[][] nextPos = new int[m + 1][26];
        for (int c = 0; c < 26; ++c) nextPos[m][c] = -1;
        for (int i = m - 1; i >= 0; --i) {
            for (int c = 0; c < 26; ++c) {
                nextPos[i][c] = nextPos[i + 1][c];
            }
            nextPos[i][station.charAt(i) - 'a'] = i;
        }

        int[][] prevPos = new int[m + 1][26];
        for (int c = 0; c < 26; ++c) prevPos[0][c] = -1;
        for (int i = 1; i <= m; ++i) {
            for (int c = 0; c < 26; ++c) {
                prevPos[i][c] = prevPos[i - 1][c];
            }
            prevPos[i][station.charAt(i - 1) - 'a'] = i - 1;
        }

        int[] L = new int[n];
        int[] R = new int[n];

        // compute L (earliest)
        int cur = -1;
        for (int i = 0; i < n; ++i) {
            int c = skill.charAt(i) - 'a';
            int nxt = nextPos[cur + 1][c];
            // guaranteed to exist
            L[i] = nxt;
            cur = nxt;
        }

        // compute R (latest)
        cur = m;
        for (int i = n - 1; i >= 0; --i) {
            int c = skill.charAt(i) - 'a';
            int prv = prevPos[cur][c];
            R[i] = prv;
            cur = prv;
        }

        int answer = 0;
        for (int i = 1; i < n; ++i) {
            int gap = R[i] - L[i - 1];
            if (gap > answer) answer = gap;
        }
        return answer;
    }
}
