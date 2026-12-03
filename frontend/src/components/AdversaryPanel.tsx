import React, { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, ShieldCheck, Skull, Wand2, Zap } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { parseValues } from '../lib/graph';

export interface AdversaryResult {
  adversary_feedback: string;
  edge_case_input: string;
  injection_attempt_detected: boolean;
  vulnerability_severity?: 'critical' | 'high' | 'medium' | 'low' | string;
  vulnerability_categories?: string[];
  source?: string;
  cached?: boolean;
  latency_ms?: number;
}

interface Props {
  result: AdversaryResult | null;
  error: string | null;
  isScanning: boolean;
  onUseEdgeCase?: (values: number[]) => void;
  canUseEdgeCase?: boolean;
}

const SEVERITY: Record<string, string> = {
  critical: 'border-red-400/60 bg-red-500/20 text-red-100',
  high: 'border-orange-400/60 bg-orange-500/20 text-orange-100',
  medium: 'border-amber-400/60 bg-amber-500/15 text-amber-100',
  low: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100',
};

const pretty = (s: string) => s.replace(/_/g, ' ');

const AdversaryPanel: React.FC<Props> = ({ result, error, isScanning, onUseEdgeCase, canUseEdgeCase }) => {
  const [copied, setCopied] = useState(false);
  const severity = (result?.vulnerability_severity || 'low').toLowerCase();
  const edgeValues = result ? parseValues(result.edge_case_input) : null;
  // Strip the "(Heuristic mode: …)" suffix the backend appends; we show it as a badge.
  const feedbackParts = (result?.adversary_feedback || '')
    .replace(/\s*\(Heuristic mode:.*\)\s*$/, '')
    .split(' | ')
    .filter(Boolean);

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.edge_case_input);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#020617]/90">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-red-400/30 bg-red-500/15 p-1">
            <Skull size={14} className="text-red-300" />
          </span>
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-200">Adversary Report</h2>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-300" aria-live="polite">
          <span className={`h-2 w-2 rounded-full ${isScanning ? 'animate-pulse bg-amber-400' : result ? 'bg-emerald-400' : 'bg-slate-500'}`} />
          {isScanning ? 'Scanning…' : result ? (result.source === 'heuristic' ? 'Heuristic scan' : result.cached ? 'Cached AI scan' : 'AI scan') : 'Idle'}
        </div>
      </div>

      <div className="relative flex-1 overflow-y-auto p-4">
        <AnimatePresence mode="wait">
          {isScanning ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex h-full flex-col items-center justify-center gap-3 text-center"
            >
              <Loader2 size={28} className="animate-spin text-red-300" />
              <p className="text-sm text-slate-300">Looking for inputs that break your code…</p>
            </motion.div>
          ) : error ? (
            <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-start gap-3 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Scan failed</p>
                <p className="text-red-200/90">{error}</p>
              </div>
            </motion.div>
          ) : !result ? (
            <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <ShieldCheck size={30} className="text-slate-500" />
              <p className="max-w-xs text-sm text-slate-300">
                Press <kbd className="kbd">Scan</kbd> (<kbd className="kbd">Ctrl</kbd> + <kbd className="kbd">Shift</kbd> + <kbd className="kbd">Enter</kbd>) and the adversary will hunt for edge cases, leaks and worst-case inputs.
              </p>
            </motion.div>
          ) : (
            <motion.div key="result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${SEVERITY[severity] ?? SEVERITY.medium}`}>
                  {severity} severity
                </span>
                {result.injection_attempt_detected ? (
                  <span className="flex items-center gap-1 rounded-full border border-red-400/60 bg-red-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-red-100">
                    <AlertTriangle size={12} /> Dangerous system call
                  </span>
                ) : (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-100">
                    <CheckCircle2 size={12} /> No injection
                  </span>
                )}
                {(result.vulnerability_categories || []).map((c) => (
                  <span key={c} className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] capitalize text-slate-200">
                    {pretty(c)}
                  </span>
                ))}
              </div>

              <section>
                <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">Findings</h3>
                <ul className="space-y-1.5">
                  {feedbackParts.map((f, i) => (
                    <li key={i} className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[13px] leading-5 text-slate-100">
                      {f}
                    </li>
                  ))}
                </ul>
              </section>

              {result.edge_case_input && (
                <section>
                  <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">
                    <Zap size={12} className="text-amber-300" /> Breaking input
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/30 bg-slate-950 px-3 py-2">
                    <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-amber-200">{result.edge_case_input}</code>
                    <button
                      type="button"
                      onClick={copy}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                      aria-label="Copy breaking input"
                    >
                      {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                    </button>
                    {onUseEdgeCase && edgeValues && edgeValues.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onUseEdgeCase(edgeValues)}
                        disabled={!canUseEdgeCase}
                        title={canUseEdgeCase ? 'Replace the program inputs with this case and re-run' : 'No {…} initializer list in the code to replace'}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-40"
                      >
                        <Wand2 size={13} /> Try it
                      </button>
                    )}
                  </div>
                </section>
              )}

              {typeof result.latency_ms === 'number' && (
                <p className="text-[11px] text-slate-400">Analysed in {Math.round(result.latency_ms)} ms</p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default AdversaryPanel;
