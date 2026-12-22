import java.util.*;

class Solution {
    private static class Node {
        int type;
        int color;
        int cnt;
        Node(int t, int c, int cnt) {
            this.type = t;
            this.color = c;
            this.cnt = cnt;
        }
    }

    public boolean canRemoveAll(int[] types, int[] colors, int[] groupSize) {
        int n = types.length;
        Deque<Node> stack = new ArrayDeque<>();

        for (int i = 0; i < n; i++) {
            int t = types[i];
            int col = colors[i];
            if (!stack.isEmpty()) {
                Node top = stack.peek();
                if (top.type == t && top.color == col) {
                    top.cnt++;
                    if (top.cnt == groupSize[t]) {
                        stack.pop();               // remove the whole group
                    }
                    continue;
                }
            }
            // start a new group
            Node node = new Node(t, col, 1);
            if (node.cnt == groupSize[t]) {
                // group size is 1 and matches requirement -> remove immediately
                // nothing to push
            } else {
                stack.push(node);
            }
        }

        // After processing all elements, the stack must be empty for a full removal
        return stack.isEmpty();
    }
}
