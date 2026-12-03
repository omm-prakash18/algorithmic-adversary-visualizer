/**
 * Pure step → graph reducer.
 *
 * The backend returns a list of visualization "steps". Instead of mutating
 * React Flow state imperatively on a timer (which made stepping backwards
 * impossible and leaked stale state between runs), every frame is derived
 * from scratch: `buildFrame(steps, n)` replays the first `n` steps and returns
 * the resulting nodes, edges and highlight state. This makes play / pause /
 * step-back / scrubbing trivial and deterministic.
 */

export interface StepNode {
  id: number | string;
  value: number | string;
  role?: string;
}

export interface Step {
  step?: number;
  action: string;
  node?: StepNode;
  node_id?: number | string;
  parent_id?: number | string;
  source_id?: number | string;
  target_id?: number | string;
  value?: number | string;
  description?: string;
  role?: string;
}

export type NodeState = 'idle' | 'active' | 'new';
export type Layout = 'tree' | 'list' | 'stack';

export interface VNode {
  id: string;
  value: number | string;
  role?: string;
  state: NodeState;
  x: number;
  y: number;
  isRoot: boolean;
}

export interface VEdge {
  id: string;
  source: string;
  target: string;
  side?: 'left' | 'right';
  active: boolean;
}

export interface Frame {
  nodes: VNode[];
  edges: VEdge[];
  layout: Layout;
  description: string;
  action: string | null;
  /** ids of nodes touched by the current step (for highlighting). */
  focus: string[];
}

export const TREE_X_GAP = 70;
export const TREE_Y_GAP = 100;
export const LIST_X_GAP = 130;
export const STACK_Y_GAP = 60;

const toId = (v: unknown): string | null =>
  v === undefined || v === null || v === '' ? null : String(v);

/** Decide the layout family from the whole step list (stable across frames). */
export function detectLayout(steps: Step[]): Layout {
  if (steps.some((s) => s.action === 'push' || s.action === 'pop')) return 'stack';
  if (steps.some((s) => s.action === 'link')) return 'list';
  return 'tree';
}

interface Internal {
  id: string;
  value: number | string;
  role?: string;
  isRoot: boolean;
  left?: string;
  right?: string;
  parent?: string;
  order: number;
}

/**
 * Replay steps[0 .. count) and return the visual frame.
 * `count` is clamped to [0, steps.length].
 */
export function buildFrame(steps: Step[], count: number): Frame {
  const safeSteps = Array.isArray(steps) ? steps.filter((s) => s && typeof s.action === 'string') : [];
  const n = Math.max(0, Math.min(count, safeSteps.length));
  const layout = detectLayout(safeSteps);

  const nodes = new Map<string, Internal>();
  const edges = new Map<string, VEdge>();
  const stack: string[] = [];
  let order = 0;
  let focus: string[] = [];
  let newId: string | null = null;
  let roleOverride: Record<string, string> = {};

  const addNode = (sn: StepNode | undefined, isRoot: boolean, role?: string): string | null => {
    const id = toId(sn?.id);
    if (!sn || id === null) return null;
    const existing = nodes.get(id);
    if (existing) {
      existing.value = sn.value;
      existing.role = role ?? sn.role ?? existing.role;
      return id;
    }
    nodes.set(id, { id, value: sn.value, role: role ?? sn.role, isRoot, order: order++ });
    return id;
  };

  for (let i = 0; i < n; i++) {
    const s = safeSteps[i];
    const isLast = i === n - 1;
    focus = [];
    newId = null;
    roleOverride = {};

    switch (s.action) {
      case 'create_root':
      case 'create_node': {
        const id = addNode(s.node, s.action === 'create_root' && ![...nodes.values()].some((x) => x.isRoot), s.node?.role ?? s.role);
        if (id) {
          focus = [id];
          newId = id;
        }
        break;
      }
      case 'insert_left':
      case 'insert_right': {
        const parentId = toId(s.parent_id ?? s.node_id);
        const id = addNode(s.node, false, s.node?.role ?? s.role);
        if (id && parentId && nodes.has(parentId)) {
          const parent = nodes.get(parentId)!;
          const side = s.action === 'insert_left' ? 'left' : 'right';
          parent[side] = id;
          nodes.get(id)!.parent = parentId;
          const eid = `e${parentId}-${id}`;
          edges.set(eid, { id: eid, source: parentId, target: id, side, active: false });
          focus = [parentId, id];
          roleOverride[parentId] = 'Parent';
        } else if (id) {
          focus = [id];
        }
        if (id) newId = id;
        break;
      }
      case 'link': {
        const a = toId(s.source_id);
        const b = toId(s.target_id);
        if (a && b) {
          const eid = `e${a}-${b}`;
          edges.set(eid, { id: eid, source: a, target: b, active: false });
          focus = [a, b].filter((x) => nodes.has(x));
        }
        break;
      }
      case 'compare':
      case 'traverse':
      case 'visit':
      case 'search_start':
      case 'found': {
        const id = toId(s.node_id ?? s.node?.id);
        if (id && nodes.has(id)) {
          focus = [id];
          if (s.role) roleOverride[id] = s.role;
        }
        break;
      }
      case 'push': {
        const id = addNode(s.node, false, s.node?.role ?? s.role ?? 'Stacked');
        if (id) {
          stack.push(id);
          focus = [id];
          newId = id;
        }
        break;
      }
      case 'pop': {
        const id = stack.pop();
        if (id) nodes.delete(id);
        break;
      }
      default: {
        // Unknown action: still highlight any referenced node so the
        // description stays meaningful instead of silently doing nothing.
        const id = toId(s.node_id ?? s.node?.id);
        if (id && nodes.has(id)) focus = [id];
      }
    }

    if (!isLast) {
      focus = [];
      newId = null;
      roleOverride = {};
    }
  }

  // ── Layout ────────────────────────────────────────────────
  const positions = new Map<string, { x: number; y: number }>();
  if (layout === 'tree') {
    // Tidy in-order layout: x = in-order rank, y = depth. Never overlaps.
    let rank = 0;
    const roots = [...nodes.values()].filter((nd) => !nd.parent).sort((a, b) => a.order - b.order);
    const visit = (id: string | undefined, depth: number) => {
      if (!id) return;
      const nd = nodes.get(id);
      if (!nd) return;
      visit(nd.left, depth + 1);
      positions.set(id, { x: rank++ * TREE_X_GAP, y: depth * TREE_Y_GAP });
      visit(nd.right, depth + 1);
    };
    roots.forEach((r) => {
      visit(r.id, 0);
      rank += 1; // gap between disconnected components
    });
  } else if (layout === 'list') {
    [...nodes.values()]
      .sort((a, b) => a.order - b.order)
      .forEach((nd, i) => positions.set(nd.id, { x: i * LIST_X_GAP, y: 0 }));
  } else {
    stack.forEach((id, i) => positions.set(id, { x: 0, y: -i * STACK_Y_GAP }));
  }

  const focusSet = new Set(focus);
  const vnodes: VNode[] = [...nodes.values()]
    .filter((nd) => positions.has(nd.id))
    .sort((a, b) => a.order - b.order)
    .map((nd) => ({
      id: nd.id,
      value: nd.value,
      role: roleOverride[nd.id] ?? nd.role,
      isRoot: nd.isRoot,
      state: nd.id === newId ? 'new' : focusSet.has(nd.id) ? 'active' : 'idle',
      ...positions.get(nd.id)!,
    }));

  const vedges: VEdge[] = [...edges.values()]
    .filter((e) => nodes.has(e.source) && nodes.has(e.target))
    .map((e) => ({ ...e, active: focusSet.has(e.source) && focusSet.has(e.target) }));

  const current = n > 0 ? safeSteps[n - 1] : undefined;
  return {
    nodes: vnodes,
    edges: vedges,
    layout,
    description: current?.description ?? '',
    action: current?.action ?? null,
    focus,
  };
}

/** Parse "10, 5, -3 15" into integers; returns null if nothing valid. */
export function parseValues(input: string): number[] | null {
  const matches = input.match(/-?\d+/g);
  if (!matches) return null;
  const nums = matches.map((m) => parseInt(m, 10)).filter((v) => Number.isFinite(v));
  return nums.length ? nums : null;
}

/**
 * Replace the first `{ ... }` integer initializer list in the code with the
 * given values (e.g. `std::vector<int> inputs = {10, 5, 15};`).
 * Returns the code unchanged if no initializer list is found.
 */
export function replaceInitializerValues(code: string, values: number[]): string {
  const re = /(=\s*\{)([\s\d,+-]*)(\})/;
  if (!re.test(code)) return code;
  return code.replace(re, (_m, open, _body, close) => `${open}${values.join(', ')}${close}`);
}

/** Extract the values of the first integer initializer list in the code. */
export function readInitializerValues(code: string): number[] | null {
  const m = code.match(/=\s*\{([\s\d,+-]*)\}/);
  return m ? parseValues(m[1]) : null;
}
