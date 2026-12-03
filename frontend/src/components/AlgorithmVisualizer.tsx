import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactFlow, {
  Edge,
  Handle,
  MarkerType,
  Node,
  NodeProps,
  Position,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
} from 'reactflow';
import 'reactflow/dist/style.css';
import {
  Activity,
  ChevronsLeft,
  ChevronsRight,
  Layers,
  List,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  StepBack,
  StepForward,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { buildFrame, Layout, NodeState, Step } from '../lib/graph';
import { isTypingTarget } from '../lib/keys';

export const SPEEDS = [0.5, 1, 2, 4] as const;
const BASE_INTERVAL_MS = 900;

interface Props {
  steps: Step[];
  isLoading?: boolean;
  source?: string | null;
  warning?: string | null;
}

type VizNodeData = { value: number | string; role?: string; state: NodeState; isRoot: boolean; layout: Layout };

const STATE_STYLES: Record<NodeState, string> = {
  idle: 'bg-gradient-to-br from-blue-500 to-blue-700 ring-blue-300/20 shadow-[0_8px_22px_rgba(29,78,216,0.45)]',
  active: 'bg-gradient-to-br from-amber-400 to-orange-600 ring-amber-200/70 shadow-[0_0_28px_rgba(245,158,11,0.7)] scale-110',
  new: 'bg-gradient-to-br from-emerald-400 to-emerald-700 ring-emerald-200/70 shadow-[0_0_28px_rgba(16,185,129,0.6)] scale-110',
};

const STATE_LABEL: Record<NodeState, string> = { idle: 'Settled', active: 'Comparing', new: 'Just inserted' };

const VizNode = memo(({ data }: NodeProps<VizNodeData>) => {
  const horizontal = data.layout === 'list';
  return (
    <div className="group relative flex flex-col items-center">
      <Handle type="target" position={horizontal ? Position.Left : Position.Top} className="!opacity-0" />
      {data.role && data.state !== 'idle' && (
        <span className="absolute -top-7 whitespace-nowrap rounded-md border border-white/20 bg-slate-950/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-100">
          {data.role}
        </span>
      )}
      <div
        className={`flex items-center justify-center font-black text-white ring-2 transition-all duration-300 ${
          data.layout === 'stack' ? 'h-11 w-28 rounded-lg' : 'h-12 w-12 rounded-full'
        } ${String(data.value).length > 6 ? 'text-[9px]' : String(data.value).length > 3 ? 'text-[12px]' : 'text-[15px]'} ${STATE_STYLES[data.state]}`}
        title={String(data.value)}
      >
        {String(data.value).length > 8 ? `${String(data.value).slice(0, 7)}…` : data.value}
      </div>
      {/* Hover card */}
      <div
        role="tooltip"
        className="pointer-events-none absolute top-14 z-50 w-max min-w-[120px] rounded-lg border border-white/15 bg-slate-950/95 px-3 py-2 text-left text-[11px] leading-5 text-slate-200 opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100"
      >
        <div><span className="text-slate-400">Value</span> <b className="text-white">{data.value}</b></div>
        {data.role && <div><span className="text-slate-400">Role</span> {data.role}</div>}
        <div><span className="text-slate-400">State</span> {STATE_LABEL[data.state]}</div>
        {data.isRoot && <div className="text-blue-300">Root of the tree</div>}
      </div>
      <Handle type="source" position={horizontal ? Position.Right : Position.Bottom} className="!opacity-0" />
    </div>
  );
});
VizNode.displayName = 'VizNode';

const nodeTypes = { viz: VizNode };

export const IconButton: React.FC<{
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
}> = ({ label, shortcut, onClick, disabled, primary, pressed, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    aria-pressed={pressed}
    title={shortcut ? `${label} (${shortcut})` : label}
    className={`inline-flex h-9 min-w-[2.25rem] items-center justify-center rounded-lg px-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-35 ${
      primary
        ? 'bg-blue-600 text-white hover:bg-blue-500'
        : pressed
          ? 'bg-white/15 text-white'
          : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`}
  >
    {children}
  </button>
);

const Inner: React.FC<Props> = ({ steps, isLoading, source, warning }) => {
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [showTimeline, setShowTimeline] = useState(true);
  const timelineRef = useRef<HTMLOListElement>(null);
  const { fitView } = useReactFlow();
  const total = steps.length;

  // New trace → rewind and autoplay.
  useEffect(() => {
    setCount(0);
    setPlaying(steps.length > 0);
  }, [steps]);

  // Playback clock.
  useEffect(() => {
    if (!playing) return;
    if (count >= total) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setCount((c) => Math.min(c + 1, total)), BASE_INTERVAL_MS / speed);
    return () => clearTimeout(t);
  }, [playing, count, total, speed]);

  const frame = useMemo(() => buildFrame(steps, count), [steps, count]);

  const nodes: Node<VizNodeData>[] = useMemo(
    () =>
      frame.nodes.map((n) => ({
        id: n.id,
        type: 'viz',
        position: { x: n.x, y: n.y },
        data: { value: n.value, role: n.role, state: n.state, isRoot: n.isRoot, layout: frame.layout },
        draggable: false,
        zIndex: n.state === 'idle' ? 1 : 10,
      })),
    [frame],
  );

  const edges: Edge[] = useMemo(
    () =>
      frame.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: frame.layout === 'list' ? 'straight' : 'default',
        animated: e.active,
        label: e.side === 'left' ? 'L' : e.side === 'right' ? 'R' : undefined,
        labelStyle: { fill: '#cbd5e1', fontSize: 10, fontWeight: 700 },
        labelBgStyle: { fill: '#0f172a' },
        style: { stroke: e.active ? '#f59e0b' : '#64748b', strokeWidth: e.active ? 3 : 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: e.active ? '#f59e0b' : '#64748b' },
      })),
    [frame],
  );

  // Re-fit once React Flow has measured the (re)rendered nodes so the tree
  // never leaves the viewport. Fitting on the next animation frame ran before
  // custom nodes were measured and left the camera pointing at empty space.
  const nodesInitialized = useNodesInitialized();
  useEffect(() => {
    if (!nodesInitialized) return;
    const t = setTimeout(() => fitView({ padding: 0.3, duration: 250, maxZoom: 1 }), 30);
    return () => clearTimeout(t);
  }, [nodes.length, nodesInitialized, fitView]);

  // Keep the active timeline entry visible.
  useEffect(() => {
    const list = timelineRef.current;
    const el = list?.querySelector<HTMLElement>('[aria-current="step"]');
    if (list && el) {
      const top = el.offsetTop - list.offsetTop;
      if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTo({ top: top - list.clientHeight / 2, behavior: 'smooth' });
      }
    }
  }, [count]);

  const togglePlay = useCallback(() => {
    if (!total) return;
    if (count >= total) {
      setCount(0);
      setPlaying(true);
    } else {
      setPlaying((p) => !p);
    }
  }, [count, total]);

  const stepBy = useCallback(
    (d: number) => {
      setPlaying(false);
      setCount((c) => Math.max(0, Math.min(total, c + d)));
    },
    [total],
  );

  const jump = useCallback(
    (c: number) => {
      setPlaying(false);
      setCount(Math.max(0, Math.min(total, c)));
    },
    [total],
  );

  const cycleSpeed = useCallback((dir: 1 | -1) => {
    setSpeed((s) => {
      const i = SPEEDS.indexOf(s as (typeof SPEEDS)[number]);
      return SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))];
    });
  }, []);

  // Global keyboard shortcuts (ignored while typing in the editor).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey || !total) return;
      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlay();
          break;
        case 'ArrowRight':
        case 'l':
          e.preventDefault();
          stepBy(1);
          break;
        case 'ArrowLeft':
        case 'j':
          e.preventDefault();
          stepBy(-1);
          break;
        case 'Home':
          e.preventDefault();
          jump(0);
          break;
        case 'End':
          e.preventDefault();
          jump(total);
          break;
        case '+':
        case '=':
          cycleSpeed(1);
          break;
        case '-':
        case '_':
          cycleSpeed(-1);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, stepBy, jump, cycleSpeed, total]);

  const description =
    frame.description ||
    (total
      ? 'Ready. Press Play (Space) or step forward (→) to walk through the trace.'
      : 'Run your code to generate a step-by-step trace of the algorithm.');

  const progress = total ? (count / total) * 100 : 0;
  const finished = total > 0 && count >= total;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1117]/70">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-blue-400/30 bg-blue-500/15 p-1">
              <Activity size={14} className="text-blue-300" />
            </span>
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-200">Visual Trace</h2>
            {source && (
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  source === 'fallback_local'
                    ? 'border-amber-400/40 bg-amber-500/10 text-amber-200'
                    : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                }`}
                title={warning ?? undefined}
              >
                {source === 'fallback_local' ? 'Local simulation' : source === 'rag_professional' ? 'AI trace' : source}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-300" aria-live="polite">
            Step <b className="tabular-nums text-white">{count}</b> / <span className="tabular-nums">{total}</span>
            {frame.action && (
              <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">{frame.action}</span>
            )}
          </div>
        </div>
        <p className="min-h-[2.5rem] border-l-2 border-blue-400/50 pl-3 text-[13px] leading-5 text-slate-100" aria-live="polite">
          {description}
        </p>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Canvas */}
        <div className="relative min-w-0 flex-1 bg-[radial-gradient(#1e293b_1.5px,transparent_1.5px)] [background-size:24px_24px]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
            minZoom={0.2}
            maxZoom={2}
            nodesConnectable={false}
            proOptions={{ hideAttribution: true }}
          />

          {/* Legend */}
          {total > 0 && (
            <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-3 rounded-lg border border-white/10 bg-slate-950/80 px-3 py-1.5 text-[10px] text-slate-200">
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Settled</span>
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Comparing</span>
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Inserted</span>
            </div>
          )}

          {/* Empty / loading states */}
          <AnimatePresence>
            {(isLoading || total === 0) && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-[#020617]/70 p-6 text-center"
              >
                {isLoading ? (
                  <>
                    <div className="relative">
                      <div className="h-16 w-16 animate-spin rounded-full border-2 border-blue-500/20 border-t-blue-400" />
                      <Layers size={26} className="absolute inset-0 m-auto text-blue-300" />
                    </div>
                    <p className="text-sm font-semibold text-blue-200">Building the trace…</p>
                  </>
                ) : (
                  <>
                    <Layers size={36} className="text-slate-500" />
                    <p className="max-w-xs text-sm text-slate-300">
                      Press <kbd className="kbd">Run</kbd> or <kbd className="kbd">Ctrl</kbd> + <kbd className="kbd">Enter</kbd> to visualize your algorithm.
                    </p>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Timeline */}
        {showTimeline && total > 0 && (
          <aside className="hidden w-56 shrink-0 flex-col border-l border-white/10 bg-slate-950/40 xl:flex" aria-label="Step timeline">
            <div className="border-b border-white/10 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-slate-300">Timeline</div>
            <ol ref={timelineRef} className="relative flex-1 space-y-0.5 overflow-y-auto p-1.5">
              {steps.map((s, i) => {
                const current = i === count - 1;
                const done = i < count;
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => jump(i + 1)}
                      aria-current={current ? 'step' : undefined}
                      className={`flex w-full gap-2 rounded-md px-2 py-1.5 text-left text-[11px] leading-4 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                        current
                          ? 'bg-blue-500/20 text-white ring-1 ring-blue-400/50'
                          : done
                            ? 'text-slate-300 hover:bg-white/5'
                            : 'text-slate-400 hover:bg-white/5'
                      }`}
                    >
                      <span className="w-5 shrink-0 text-right font-mono tabular-nums text-slate-400">{i + 1}</span>
                      <span className="line-clamp-2">{s.description || s.action}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>
        )}
      </div>

      {/* Controls */}
      <div className="border-t border-white/10 bg-slate-950/60 px-3 py-2">
        <input
          type="range"
          min={0}
          max={total}
          value={count}
          onChange={(e) => jump(Number(e.target.value))}
          disabled={!total}
          aria-label="Scrub through steps"
          aria-valuetext={`Step ${count} of ${total}`}
          className="scrubber mb-2 w-full"
          style={{ ['--progress' as string]: `${progress}%` }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <IconButton label="First step" shortcut="Home" onClick={() => jump(0)} disabled={!total || count === 0}>
              <ChevronsLeft size={16} />
            </IconButton>
            <IconButton label="Previous step" shortcut="←" onClick={() => stepBy(-1)} disabled={!total || count === 0}>
              <StepBack size={16} />
            </IconButton>
            <IconButton label={playing ? 'Pause' : finished ? 'Replay' : 'Play'} shortcut="Space" onClick={togglePlay} disabled={!total} primary>
              {playing ? <Pause size={16} /> : finished ? <RotateCcw size={16} /> : <Play size={16} />}
            </IconButton>
            <IconButton label="Next step" shortcut="→" onClick={() => stepBy(1)} disabled={!total || count >= total}>
              <StepForward size={16} />
            </IconButton>
            <IconButton label="Last step" shortcut="End" onClick={() => jump(total)} disabled={!total || count >= total}>
              <ChevronsRight size={16} />
            </IconButton>
          </div>

          <div className="flex items-center gap-1">
            <div role="radiogroup" aria-label="Playback speed" className="flex rounded-lg border border-white/10 p-0.5" title="Speed (+ / −)">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={speed === s}
                  onClick={() => setSpeed(s)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                    speed === s ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>
            <IconButton label="Fit to view" onClick={() => fitView({ padding: 0.3, duration: 300, maxZoom: 1 })} disabled={!nodes.length}>
              <Maximize size={15} />
            </IconButton>
            <IconButton label="Toggle timeline" onClick={() => setShowTimeline((v) => !v)} pressed={showTimeline} disabled={!total}>
              <List size={15} />
            </IconButton>
          </div>
        </div>
      </div>
    </div>
  );
};

const AlgorithmVisualizer: React.FC<Props> = (props) => (
  <ReactFlowProvider>
    <Inner {...props} />
  </ReactFlowProvider>
);

export default AlgorithmVisualizer;
