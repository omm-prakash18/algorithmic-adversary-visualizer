import React, { useEffect, useRef, useState } from 'react';
import { FileCode, Loader2, Play, RotateCcw, ShieldAlert, Wand2 } from 'lucide-react';
import { indentSelection } from '../lib/keys';
import { parseValues, readInitializerValues, replaceInitializerValues } from '../lib/graph';
import { DEFAULT_CODE, PRESETS } from '../lib/presets';

interface Props {
  code: string;
  setCode: (code: string) => void;
  onExecute: () => void;
  onAttack: () => void;
  isRunning: boolean;
  isScanning: boolean;
}

const CodeEditor: React.FC<Props> = ({ code, setCode, onExecute, onAttack, isRunning, isScanning }) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const pendingSelection = useRef<[number, number] | null>(null);
  const lines = code.split('\n');
  const lineCount = lines.length;

  const currentValues = readInitializerValues(code);
  const [valuesText, setValuesText] = useState(currentValues?.join(', ') ?? '');
  const [valuesFocused, setValuesFocused] = useState(false);

  // Keep the inputs box in sync with code edits (unless the user is typing in it).
  useEffect(() => {
    if (!valuesFocused) setValuesText(currentValues?.join(', ') ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, valuesFocused]);

  // Restore caret after programmatic edits (Tab indentation).
  useEffect(() => {
    if (pendingSelection.current && textareaRef.current) {
      const [s, e] = pendingSelection.current;
      textareaRef.current.setSelectionRange(s, e);
      pendingSelection.current = null;
    }
  }, [code]);

  const parsedValues = parseValues(valuesText);
  const canApply = !!currentValues && !!parsedValues && parsedValues.join(',') !== currentValues.join(',');

  const applyValues = () => {
    if (!parsedValues || !currentValues) return;
    setCode(replaceInitializerValues(code, parsedValues));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const r = indentSelection(el.value, el.selectionStart, el.selectionEnd, e.shiftKey);
      pendingSelection.current = [r.start, r.end];
      setCode(r.value);
    }
  };

  // Line-number gutter used to stay still while the code scrolled.
  const syncScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const busy = isRunning || isScanning;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1117]/85">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded-md border border-blue-400/30 bg-blue-500/15 p-1">
            <FileCode size={14} className="text-blue-300" />
          </span>
          <label htmlFor="preset" className="sr-only">Load example</label>
          <select
            id="preset"
            value=""
            onChange={(e) => {
              const p = PRESETS.find((x) => x.id === e.target.value);
              if (p) setCode(p.code);
            }}
            className="max-w-[12rem] truncate rounded-md border border-white/10 bg-slate-900 px-2 py-1 text-[12px] text-slate-200 hover:border-blue-400/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            title="Load an example program"
          >
            <option value="" disabled>main.cpp — load example…</option>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.label} — {p.hint}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setCode(DEFAULT_CODE)}
            disabled={code === DEFAULT_CODE}
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-30"
            title="Reset to the default program"
            aria-label="Reset code"
          >
            <RotateCcw size={14} />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExecute}
            disabled={busy}
            title="Compile, run and visualize (Ctrl+Enter)"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-1.5 text-[12px] font-bold text-white shadow-[0_0_15px_rgba(37,99,235,0.35)] transition hover:bg-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-300 disabled:shadow-none"
          >
            {isRunning ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} className="fill-current" />}
            {isRunning ? 'Running…' : 'Run'}
          </button>
          <button
            type="button"
            onClick={onAttack}
            disabled={busy}
            title="Ask the adversary to find weaknesses (Ctrl+Shift+Enter)"
            className="inline-flex items-center gap-2 rounded-lg border border-red-400/40 bg-red-500/15 px-3.5 py-1.5 text-[12px] font-bold text-red-200 transition hover:bg-red-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:border-slate-600 disabled:bg-slate-700 disabled:text-slate-300"
          >
            {isScanning ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />}
            {isScanning ? 'Scanning…' : 'Scan'}
          </button>
        </div>
      </div>

      {/* Editor */}
      <div className="relative flex min-h-0 flex-1">
        <div
          ref={gutterRef}
          aria-hidden
          className="w-11 shrink-0 select-none overflow-hidden border-r border-white/5 bg-black/20 py-3 text-right"
        >
          {lines.map((_, i) => (
            <div key={i} className="h-6 pr-2 font-mono text-[11px] leading-6 text-slate-500">
              {i + 1}
            </div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onScroll={syncScroll}
          onKeyDown={onKeyDown}
          spellCheck={false}
          aria-label="C++ source code"
          wrap="off"
          className="min-w-0 flex-1 resize-none overflow-auto bg-transparent px-3 py-3 font-mono text-[13px] leading-6 text-blue-50 caret-blue-300 outline-none selection:bg-blue-500/30"
          placeholder="#include <iostream>…"
        />
      </div>

      {/* Inputs bar */}
      <form
        className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-black/25 px-3 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          applyValues();
        }}
      >
        <label htmlFor="values" className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
          <Wand2 size={13} className="text-blue-300" /> Inputs
        </label>
        <input
          id="values"
          value={valuesText}
          onChange={(e) => setValuesText(e.target.value)}
          onFocus={() => setValuesFocused(true)}
          onBlur={() => setValuesFocused(false)}
          disabled={!currentValues}
          placeholder={currentValues ? 'e.g. 8, 3, 10, 1, 6' : 'No {…} initializer list found in code'}
          aria-invalid={!!valuesText && !parsedValues}
          className="min-w-[8rem] flex-1 rounded-md border border-white/10 bg-slate-900 px-2 py-1 font-mono text-[12px] text-slate-100 placeholder:text-slate-500 focus:border-blue-400/60 focus:outline-none disabled:opacity-50 aria-[invalid=true]:border-red-400/60"
        />
        <button
          type="submit"
          disabled={!canApply}
          className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-100 transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-35"
        >
          Apply
        </button>
        <span className="ml-auto hidden text-[11px] text-slate-400 sm:inline">
          {lineCount} lines · C++17
        </span>
      </form>
    </div>
  );
};

export default CodeEditor;
