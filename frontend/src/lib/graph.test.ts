import { describe, it, expect } from 'vitest';
import {
  buildFrame,
  detectLayout,
  parseValues,
  readInitializerValues,
  replaceInitializerValues,
  Step,
} from './graph';

// Mirrors the backend's local BST fallback for inputs [10, 5, 15, 3, 7].
const BST_STEPS: Step[] = [
  { step: 1, action: 'create_root', node: { id: 0, value: 10, role: 'Root Node' }, description: 'root 10' },
  { step: 2, action: 'compare', node_id: 0, role: 'Current Node', description: 'cmp 5 vs 10' },
  { step: 3, action: 'insert_left', parent_id: 0, node: { id: 1, value: 5 }, description: 'ins 5' },
  { step: 4, action: 'compare', node_id: 0, description: 'cmp 15 vs 10' },
  { step: 5, action: 'insert_right', parent_id: 0, node: { id: 2, value: 15 }, description: 'ins 15' },
  { step: 6, action: 'compare', node_id: 0, description: 'cmp 3 vs 10' },
  { step: 7, action: 'compare', node_id: 1, description: 'cmp 3 vs 5' },
  { step: 8, action: 'insert_left', parent_id: 1, node: { id: 3, value: 3 }, description: 'ins 3' },
  { step: 9, action: 'compare', node_id: 0, description: 'cmp 7 vs 10' },
  { step: 10, action: 'compare', node_id: 1, description: 'cmp 7 vs 5' },
  { step: 11, action: 'insert_right', parent_id: 1, node: { id: 4, value: 7 }, description: 'ins 7' },
];

describe('buildFrame', () => {
  it('returns an empty frame for zero steps', () => {
    const f = buildFrame(BST_STEPS, 0);
    expect(f.nodes).toHaveLength(0);
    expect(f.edges).toHaveLength(0);
    expect(f.action).toBeNull();
  });

  it('clamps out-of-range counts', () => {
    expect(buildFrame(BST_STEPS, -5).nodes).toHaveLength(0);
    expect(buildFrame(BST_STEPS, 999).nodes).toHaveLength(5);
  });

  it('builds the full BST with correct edges', () => {
    const f = buildFrame(BST_STEPS, BST_STEPS.length);
    expect(f.nodes.map((n) => n.value)).toEqual([10, 5, 15, 3, 7]);
    expect(f.edges.map((e) => e.id).sort()).toEqual(['e0-1', 'e0-2', 'e1-3', 'e1-4']);
    expect(f.description).toBe('ins 7');
  });

  it('is deterministic so stepping backwards works', () => {
    const forward = buildFrame(BST_STEPS, 5);
    buildFrame(BST_STEPS, 11);
    const back = buildFrame(BST_STEPS, 5);
    expect(back).toEqual(forward);
    expect(back.nodes).toHaveLength(3);
  });

  it('never overlaps nodes in the tree layout (regression: deep trees collided)', () => {
    // Sorted input produces a degenerate right-leaning chain, plus a zig-zag.
    const steps: Step[] = [{ action: 'create_root', node: { id: 0, value: 50 } }];
    const vals = [25, 75, 12, 37, 62, 87, 30, 40, 60, 65];
    const parents: Record<number, [number, 'insert_left' | 'insert_right']> = {
      1: [0, 'insert_left'], 2: [0, 'insert_right'], 3: [1, 'insert_left'], 4: [1, 'insert_right'],
      5: [2, 'insert_left'], 6: [2, 'insert_right'], 7: [4, 'insert_left'], 8: [4, 'insert_right'],
      9: [5, 'insert_left'], 10: [5, 'insert_right'],
    };
    vals.forEach((v, i) => {
      const [p, a] = parents[i + 1];
      steps.push({ action: a, parent_id: p, node: { id: i + 1, value: v } });
    });
    const f = buildFrame(steps, steps.length);
    const keys = new Set(f.nodes.map((n) => `${n.x},${n.y}`));
    expect(keys.size).toBe(f.nodes.length);
    // In-order x positions must be sorted by value for a valid BST.
    const byX = [...f.nodes].sort((a, b) => a.x - b.x).map((n) => n.value as number);
    expect(byX).toEqual([...byX].sort((a, b) => a - b));
  });

  it('marks the newest node and the compared node', () => {
    expect(buildFrame(BST_STEPS, 3).nodes.find((n) => n.id === '1')!.state).toBe('new');
    const cmp = buildFrame(BST_STEPS, 7);
    expect(cmp.nodes.find((n) => n.id === '1')!.state).toBe('active');
    expect(cmp.nodes.find((n) => n.id === '0')!.state).toBe('idle');
  });

  it('applies transient roles only on the active frame', () => {
    expect(buildFrame(BST_STEPS, 2).nodes[0].role).toBe('Current Node');
    expect(buildFrame(BST_STEPS, 3).nodes[0].role).toBe('Parent');
    expect(buildFrame(BST_STEPS, 4).nodes[0].role).toBe('Root Node');
  });

  it('handles linked lists and stacks', () => {
    const list: Step[] = [
      { action: 'create_node', node: { id: 'a', value: 1 } },
      { action: 'create_node', node: { id: 'b', value: 2 } },
      { action: 'link', source_id: 'a', target_id: 'b' },
    ];
    expect(detectLayout(list)).toBe('list');
    const lf = buildFrame(list, 3);
    expect(lf.edges).toHaveLength(1);
    expect(lf.nodes[1].x).toBeGreaterThan(lf.nodes[0].x);

    const stack: Step[] = [
      { action: 'push', node: { id: 1, value: 1 } },
      { action: 'push', node: { id: 2, value: 2 } },
      { action: 'pop' },
    ];
    expect(buildFrame(stack, 2).nodes).toHaveLength(2);
    expect(buildFrame(stack, 3).nodes.map((n) => n.value)).toEqual([1]);
  });

  it('ignores malformed steps instead of crashing', () => {
    const bad = [null, { foo: 1 }, { action: 'insert_left', parent_id: 99, node: { id: 1, value: 4 } }] as unknown as Step[];
    expect(() => buildFrame(bad, 3)).not.toThrow();
    expect(buildFrame(bad, 3).nodes).toHaveLength(1);
  });
});

describe('input helpers', () => {
  it('parses values including negatives', () => {
    expect(parseValues('10, 5 -3,15')).toEqual([10, 5, -3, 15]);
    expect(parseValues('abc')).toBeNull();
  });

  it('reads and replaces the initializer list', () => {
    const code = 'std::vector<int> inputs = {10, 5, 15};\nint x = 3;';
    expect(readInitializerValues(code)).toEqual([10, 5, 15]);
    const out = replaceInitializerValues(code, [1, 2, 3, -4]);
    expect(out).toContain('= {1, 2, 3, -4}');
    expect(out).toContain('int x = 3;');
    expect(replaceInitializerValues('int main(){}', [1])).toBe('int main(){}');
  });
});
