import java.util.*;

class Solution {
    // directions: 0 up, 1 down, 2 left, 3 right, 4 = no previous direction
    private static final int[] DR = {-1, 1, 0, 0};
    private static final int[] DC = {0, 0, -1, 1};

    private static class State implements Comparable<State> {
        int r, c, dir, turns;
        int cost;
        State(int r, int c, int dir, int turns, int cost) {
            this.r = r; this.c = c; this.dir = dir; this.turns = turns; this.cost = cost;
        }
        public int compareTo(State o) {
            return Integer.compare(this.cost, o.cost);
        }
    }

    public int minCost(int[][] grid, int k) {
        int m = grid.length;
        int n = grid[0].length;
        if (m == 1 && n == 1) return grid[0][0]; // start == target

        final int INF = Integer.MAX_VALUE / 4;
        int[][][][] dist = new int[m][n][5][k + 1];
        for (int i = 0; i < m; i++)
            for (int j = 0; j < n; j++)
                for (int d = 0; d < 5; d++)
                    Arrays.fill(dist[i][j][d], INF);

        PriorityQueue<State> pq = new PriorityQueue<>();
        dist[0][0][4][0] = grid[0][0];
        pq.offer(new State(0, 0, 4, 0, grid[0][0]));

        while (!pq.isEmpty()) {
            State cur = pq.poll();
            if (cur.cost != dist[cur.r][cur.c][cur.dir][cur.turns]) continue; // stale

            // reached target -> we cannot stop early because a different dir/turns may be cheaper
            for (int nd = 0; nd < 4; nd++) {
                int nr = cur.r + DR[nd];
                int nc = cur.c + DC[nd];
                if (nr < 0 || nr >= m || nc < 0 || nc >= n) continue;

                int add = (cur.dir == 4) ? 0 : (cur.dir == nd ? 0 : 1);
                int nTurns = cur.turns + add;
                if (nTurns > k) continue;

                int nCost = cur.cost + grid[nr][nc];
                if (nCost < dist[nr][nc][nd][nTurns]) {
                    dist[nr][nc][nd][nTurns] = nCost;
                    pq.offer(new State(nr, nc, nd, nTurns, nCost));
                }
            }
        }

        int answer = INF;
        for (int d = 0; d < 4; d++) {
            for (int t = 0; t <= k; t++) {
                answer = Math.min(answer, dist[m - 1][n - 1][d][t]);
            }
        }
        return answer == INF ? -1 : answer;
    }
}
