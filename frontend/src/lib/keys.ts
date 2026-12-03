/** True when a keyboard event comes from a field where the user is typing. */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!el || typeof (el as HTMLElement).tagName !== 'string') return false;
  const node = el as HTMLElement;
  const tag = node.tagName;
  return tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || node.isContentEditable === true;
}

/** Insert or remove indentation in a textarea value (Tab / Shift+Tab). */
export function indentSelection(
  value: string,
  start: number,
  end: number,
  outdent: boolean,
  indent = '    ',
): { value: string; start: number; end: number } {
  if (start === end && !outdent) {
    return { value: value.slice(0, start) + indent + value.slice(end), start: start + indent.length, end: start + indent.length };
  }
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const block = value.slice(lineStart, end);
  const lines = block.split('\n');
  let removedFirst = 0;
  let delta = 0;
  const changed = lines.map((line, i) => {
    if (outdent) {
      const m = line.match(/^( {1,4}|\t)/);
      const n = m ? m[0].length : 0;
      if (i === 0) removedFirst = n;
      delta -= n;
      return line.slice(n);
    }
    delta += indent.length;
    return indent + line;
  });
  const next = value.slice(0, lineStart) + changed.join('\n') + value.slice(end);
  const newStart = outdent ? Math.max(lineStart, start - removedFirst) : start + indent.length;
  return { value: next, start: newStart, end: end + delta };
}
