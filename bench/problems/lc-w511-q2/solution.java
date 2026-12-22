/**
 * Definition for a binary tree node.
 * public class TreeNode {
 *     int val;
 *     TreeNode left;
 *     TreeNode right;
 *     TreeNode() {}
 *     TreeNode(int val) { this.val = val; }
 *     TreeNode(int val, TreeNode left, TreeNode right) {
 *         this.val = val;
 *         this.left = left;
 *         this.right = right;
 *     }
 * }
 */
class Solution {
    private int dominantCount = 0;

    public int countDominantNodes(TreeNode root) {
        dfs(root);
        return dominantCount;
    }

    /**
     * Post‑order traversal.
     * Returns the maximum value in the subtree rooted at node.
     */
    private int dfs(TreeNode node) {
        if (node == null) {
            // Since node values are >= 1, returning Integer.MIN_VALUE works as identity for max.
            return Integer.MIN_VALUE;
        }

        int leftMax = dfs(node.left);
        int rightMax = dfs(node.right);

        int subtreeMax = Math.max(node.val, Math.max(leftMax, rightMax));

        if (node.val == subtreeMax) {
            dominantCount++;
        }

        return subtreeMax;
    }
}
