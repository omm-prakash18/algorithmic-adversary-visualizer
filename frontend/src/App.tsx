import React, { useCallback, useEffect, useState } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Keyboard, RefreshCw, Terminal, Trash2, Wifi, WifiOff, X, Zap } from 'lucide-react';
import CodeEditor from './components/CodeEditor';
import AlgorithmVisualizer from './components/AlgorithmVisualizer';
import AdversaryPanel, { AdversaryResult } from './components/AdversaryPanel';
import { CyberArtifact } from './components/CyberArtifact';
import ErrorBoundary from './components/ErrorBoundary';
import api, { describeError } from './api';
import { Step, readInitializerValues, replaceInitializerValues } from './lib/graph';
import { DEFAULT_CODE } from './lib/presets';
import { isTypingTarget } from './lib/keys';

type Status = 'checking' | 'online' | 'offline';
type RunState = 'idle' | 'success' | 'warning' | 'error';

interface Console {
  state: RunState;
  label: string;
  text: string;
  meta?: string;
}

const CODE_STORAGE_KEY = 'aav:code';

function loadCode(): string {
  try {
    return localStorage.getItem(CODE_STORAGE_KEY) || DEFAULT_CODE;
  } catch {
    return DEFAULT_CODE;
  }
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

const ResizeHandle = ({ direction }: { direction: 'vertical' | 'horizontal' }) => (
  <PanelResizeHandle
    className={`group relative flex items-center justify-center outline-none ${direction === 'horizontal' ? 'h-3 w-full' : 'h-full w-3'}`}
  >
    <div
      className={`rounded-full bg-white/10 transition-colors group-hover:bg-blue-400/70 group-data-[resize-handle-active]:bg-blue-400 group-focus-visible:bg-blue-400 ${
        direction === 'horizontal' ? 'h-1 w-12' : 'h-12 w-1'
      }`}
    />
  </PanelResizeHandle>
);

const SHORTCUTS: [string[], string][] = [
  [['Ctrl', 'Enter'], 'Run & visualize'],
  [['Ctrl', 'Shift', 'Enter'], 'Adversary scan'],
  [['Space'], 'Play / pause'],
  [['←', '→'], 'Step back / forward'],
  [['Home', 'End'], 'First / last step'],
  [['+', '−'], 'Faster / slower'],
  [['Tab'], 'Indent (in editor)'],
  [['?'], 'Show this help'],
  [['Esc'], 'Close dialogs'],
];

const CONSOLE_STYLES: Record<RunState, string> = {
  idle: 'border-white/15 text-slate-300',
  success: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-200',
  warning: 'border-amber-400/50 bg-amber-500/10 text-amber-200',
  error: 'border-red-400/50 bg-red-500/10 text-red-200',
};

function App() {
  const [code, setCodeState] = useState(loadCode);
  const [steps, setSteps] = useState<Step[]>([]);
  const [vizSource, setVizSource] = useState<string | null>(null);
  const [vizWarning, setVizWarning] = useState<string | null>(null);
  const [adversary, setAdversary] = useState<AdversaryResult | null>(null);
  const [adversaryError, setAdversaryError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [consoleOut, setConsoleOut] = useState<Console>({ state: 'idle', label: 'Idle', text: '' });
  const [status, setStatus] = useState<Status>('checking');
  const [showHelp, setShowHelp] = useState(false);
  const [copied, setCopied] = useState(false);
  const isWide = useMediaQuery('(min-width: 1024px)');

  const setCode = useCallback((c: string) => {
    setCodeState(c);
    try {
      localStorage.setItem(CODE_STORAGE_KEY, c);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const checkBackend = useCallback(async () => {
    setStatus('checking');
    try {
      await api.get('health/', { timeout: 5000 });
      setStatus('online');
    } catch {
      setStatus('offline');
    }
  }, []);

  useEffect(() => {
    checkBackend();
  }, [checkBackend]);

  const handleExecute = useCallback(async (source = code) => {
    if (isRunning || isScanning) return;
    setIsRunning(true);
    setConsoleOut({ state: 'idle', label: 'Running', text: 'Compiling and running…' });
    try {
      // Run the program and build the visual trace in parallel.
      const [execRes, vizRes] = await Promise.allSettled([
        api.post('sandbox/execute/', { user_code: source }),
        api.post('visualize/generate-steps/', { user_code: source }),
      ]);

      if (execRes.status === 'fulfilled') {
        const d = execRes.value.data;
        const ok = d.status === 'success' || d.status === 'mock_success';
        const meta = [
          typeof d.execution_time_ms === 'number' ? `${Math.round(d.execution_time_ms)} ms` : null,
          d.memory_used_kb ? `${d.memory_used_kb} KB` : null,
          typeof d.return_code === 'number' ? `exit ${d.return_code}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const label =
          d.status === 'mock_success' ? 'Simulated (no g++ on server)' : String(d.status).replace(/_/g, ' ');
        const body = ok
          ? d.stdout || '(no output)'
          : [d.error, ...(d.violations || []), d.stderr].filter(Boolean).join('\n');
        setConsoleOut({ state: d.status === 'success' ? 'success' : ok ? 'warning' : 'error', label, text: body, meta });
        setStatus('online');
      } else {
        setConsoleOut({ state: 'error', label: 'Request failed', text: describeError(execRes.reason) });
      }

      if (vizRes.status === 'fulfilled') {
        const d = vizRes.value.data;
        setSteps(Array.isArray(d.steps) ? d.steps : []);
        setVizSource(d.source ?? null);
        setVizWarning(d.warning ?? null);
      } else {
        setSteps([]);
        setVizSource(null);
        setVizWarning(null);
        if (execRes.status === 'fulfilled') {
          setConsoleOut((c) => ({ ...c, state: 'warning', text: `${c.text}\n\nVisualizer: ${describeError(vizRes.reason)}` }));
        }
      }
      if (execRes.status === 'rejected' && vizRes.status === 'rejected') setStatus('offline');
    } finally {
      setIsRunning(false);
    }
  }, [code, isRunning, isScanning]);

  const handleAttack = useCallback(async () => {
    if (isRunning || isScanning) return;
    setIsScanning(true);
    setAdversaryError(null);
    try {
      const res = await api.post('adversary/attack/', { problem_type: 'BST', user_code: code });
      setAdversary(res.data);
      setStatus('online');
    } catch (err) {
      setAdversary(null);
      setAdversaryError(describeError(err));
    } finally {
      setIsScanning(false);
    }
  }, [code, isRunning, isScanning]);

  const useEdgeCase = useCallback(
    (values: number[]) => {
      const next = replaceInitializerValues(code, values);
      setCode(next);
      handleExecute(next);
    },
    [code, setCode, handleExecute],
  );

  // App-wide shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) handleAttack();
        else handleExecute();
        return;
      }
      if (e.key === 'Escape') setShowHelp(false);
      const isHelpKey = e.key === '?' || (e.shiftKey && (e.key === '/' || e.code === 'Slash'));
      if (isHelpKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        setShowHelp((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleAttack, handleExecute]);

  const copyConsole = async () => {
    try {
      await navigator.clipboard.writeText(consoleOut.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const editor = (
    <CodeEditor code={code} setCode={setCode} onExecute={() => handleExecute()} onAttack={handleAttack} isRunning={isRunning} isScanning={isScanning} />
  );

  const consolePanel = (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#020617]/90" aria-label="Program output">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2">
        <div className="flex items-center gap-2">
          <Terminal size={14} className="text-blue-300" />
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-200">Output</h2>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${CONSOLE_STYLES[consoleOut.state]}`}>
            {consoleOut.label}
          </span>
          {consoleOut.meta && <span className="hidden text-[11px] text-slate-400 sm:inline">{consoleOut.meta}</span>}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={copyConsole} disabled={!consoleOut.text} className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-30" aria-label="Copy output" title="Copy output">
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
          <button type="button" onClick={() => setConsoleOut({ state: 'idle', label: 'Idle', text: '' })} disabled={!consoleOut.text} className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-30" aria-label="Clear output" title="Clear output">
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <pre className="flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-[13px] leading-relaxed text-slate-200" aria-live="polite">
        {consoleOut.text || <span className="text-slate-400">Program output appears here after you press Run.</span>}
      </pre>
    </section>
  );

  const visualizer = <AlgorithmVisualizer steps={steps} isLoading={isRunning} source={vizSource} warning={vizWarning} />;
  const adversaryPanel = (
    <AdversaryPanel
      result={adversary}
      error={adversaryError}
      isScanning={isScanning}
      onUseEdgeCase={useEdgeCase}
      canUseEdgeCase={!!readInitializerValues(code) && !isRunning}
    />
  );

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-[#070B14] text-slate-200 selection:bg-blue-500/30">
      <div className="vignette-grid" />

      {/* Header */}
      <header className="z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-slate-900/40 px-4 py-3 backdrop-blur-xl sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="rounded-xl bg-blue-600 p-2 glow-blue">
            <Zap size={20} className="fill-white text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-black tracking-tight text-white sm:text-xl">Algorithmic Adversary</h1>
            <p className="hidden text-[11px] text-slate-400 sm:block">Write C++, watch it run step by step, then let the adversary try to break it.</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={checkBackend}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
              status === 'online'
                ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                : status === 'offline'
                  ? 'border-red-400/50 bg-red-500/10 text-red-200 hover:bg-red-500/20'
                  : 'border-white/15 text-slate-300'
            }`}
            title={status === 'offline' ? 'Backend unreachable — click to retry' : 'Backend status (click to re-check)'}
          >
            {status === 'checking' ? <RefreshCw size={12} className="animate-spin" /> : status === 'online' ? <Wifi size={12} /> : <WifiOff size={12} />}
            <span className="whitespace-nowrap">
              {status === 'checking' ? 'Connecting' : status === 'online' ? 'Online' : 'Offline'}
              <span className="hidden sm:inline"> · API</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
          >
            <Keyboard size={13} /> <span className="hidden sm:inline">Shortcuts</span>
          </button>
          <div className="hidden h-10 w-10 opacity-90 md:block" aria-hidden>
            <CyberArtifact />
          </div>
        </div>
      </header>

      {status === 'offline' && (
        <div role="alert" className="z-10 flex flex-wrap items-center justify-center gap-2 border-b border-red-400/30 bg-red-500/10 px-4 py-1.5 text-center text-[12px] text-red-100">
          Can't reach the API at <code className="font-mono">{api.defaults.baseURL}</code>. Start it with
          <code className="rounded bg-black/30 px-1.5 font-mono">python manage.py runserver</code>
          <button type="button" onClick={checkBackend} className="rounded-md bg-red-500/30 px-2 py-0.5 font-semibold hover:bg-red-500/40">Retry</button>
        </div>
      )}

      {/* Workspace */}
      <main className="z-10 min-h-0 flex-1 overflow-auto p-3 sm:p-4">
        {isWide ? (
          <PanelGroup direction="horizontal" autoSaveId="workspace-layout-v2" className="h-full">
            <Panel defaultSize={42} minSize={25}>
              <PanelGroup direction="vertical" autoSaveId="workspace-left-v2">
                <Panel defaultSize={70} minSize={25}>{editor}</Panel>
                <ResizeHandle direction="horizontal" />
                <Panel defaultSize={30} minSize={12}>{consolePanel}</Panel>
              </PanelGroup>
            </Panel>
            <ResizeHandle direction="vertical" />
            <Panel defaultSize={58} minSize={30}>
              <PanelGroup direction="vertical" autoSaveId="workspace-right-v2">
                <Panel defaultSize={64} minSize={30}>{visualizer}</Panel>
                <ResizeHandle direction="horizontal" />
                <Panel defaultSize={36} minSize={15}>{adversaryPanel}</Panel>
              </PanelGroup>
            </Panel>
          </PanelGroup>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="h-[60vh] min-h-[360px]">{editor}</div>
            <div className="h-[70vh] min-h-[420px]">{visualizer}</div>
            <div className="h-48">{consolePanel}</div>
            <div className="min-h-[280px]">{adversaryPanel}</div>
          </div>
        )}
      </main>

      {/* Shortcuts dialog */}
      <AnimatePresence>
        {showHelp && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowHelp(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="shortcuts-title"
              initial={{ scale: 0.96, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-white/15 bg-slate-900 p-5 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 id="shortcuts-title" className="text-sm font-bold text-white">Keyboard shortcuts</h2>
                <button type="button" autoFocus onClick={() => setShowHelp(false)} className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400" aria-label="Close">
                  <X size={16} />
                </button>
              </div>
              <dl className="space-y-2">
                {SHORTCUTS.map(([keys, label]) => (
                  <div key={label} className="flex items-center justify-between gap-4 text-[13px]">
                    <dt className="text-slate-300">{label}</dt>
                    <dd className="flex gap-1">
                      {keys.map((k) => (
                        <kbd key={k} className="kbd">{k}</kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Root() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
