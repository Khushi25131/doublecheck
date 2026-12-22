import java.util.*;

class Solution {
    // Booth's algorithm: returns the index of the lexicographically smallest rotation
    private static int booth(char[] s) {
        int n = s.length;
        int i = 0, j = 1, k = 0;
        while (i < n && j < n && k < n) {
            char a = s[(i + k) % n];
            char b = s[(j + k) % n];
            if (a == b) {
                k++;
                continue;
            }
            if (a > b) {
                i = i + k + 1;
            } else {
                j = j + k + 1;
            }
            if (i == j) i++;
            k = 0;
        }
        return Math.min(i, j);
    }

    // returns the minimal rotation string of the given character array
    private static String minimalRotation(char[] arr) {
        if (arr.length == 0) return "";
        int start = booth(arr);
        StringBuilder sb = new StringBuilder(arr.length);
        for (int i = 0; i < arr.length; i++) {
            sb.append(arr[(start + i) % arr.length]);
        }
        return sb.toString();
    }

    public int minimumGroups(String[] words) {
        Set<String> seen = new HashSet<>(words.length * 2);
        for (String w : words) {
            int n = w.length();
            // build even and odd subsequences
            char[] even = new char[(n + 1) / 2];
            char[] odd  = new char[n / 2];
            int ei = 0, oi = 0;
            for (int i = 0; i < n; i++) {
                char c = w.charAt(i);
                if ((i & 1) == 0) even[ei++] = c;
                else odd[oi++] = c;
            }
            String canonEven = minimalRotation(even);
            String canonOdd  = minimalRotation(odd);
            String key = canonEven + '|' + canonOdd;
            seen.add(key);
        }
        return seen.size();
    }
}
