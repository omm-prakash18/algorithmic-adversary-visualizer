const bst = (values: number[], comment: string) => `#include <iostream>
#include <vector>

struct Node {
    int val;
    Node *left, *right;
    Node(int v) : val(v), left(NULL), right(NULL) {}
};

// ${comment}
Node* insert(Node* root, int val) {
    if (!root) return new Node(val);
    if (val < root->val) root->left = insert(root->left, val);
    else root->right = insert(root->right, val);
    return root;
}

int main() {
    std::vector<int> inputs = {${values.join(', ')}};
    Node* root = NULL;
    for (int x : inputs) {
        root = insert(root, x);
    }
    std::cout << "BST built with " << inputs.size() << " values." << std::endl;
    return 0;
}`;

export interface Preset {
  id: string;
  label: string;
  hint: string;
  code: string;
}

export const PRESETS: Preset[] = [
  {
    id: 'bst-balanced',
    label: 'BST · balanced input',
    hint: 'Classic recursive insertion',
    code: bst([10, 5, 15, 3, 7], 'Recursive BST insertion'),
  },
  {
    id: 'bst-sorted',
    label: 'BST · sorted input (worst case)',
    hint: 'Degenerates into a linked list — O(n) depth',
    code: bst([1, 2, 3, 4, 5, 6], 'Sorted input: every node goes right'),
  },
  {
    id: 'bst-duplicates',
    label: 'BST · duplicates & negatives',
    hint: 'How are equal keys placed?',
    code: bst([0, -4, 8, -4, 8, 3], 'Duplicates go to the right subtree'),
  },
  {
    id: 'bst-large',
    label: 'BST · larger tree',
    hint: '10 values, deeper tree',
    code: bst([50, 30, 70, 20, 40, 60, 80, 35, 45, 65], 'A deeper, bushier tree'),
  },
];

export const DEFAULT_CODE = PRESETS[0].code;
