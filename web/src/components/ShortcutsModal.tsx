import { useEffect, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  ['Ctrl / Cmd + V', 'Paste image or PDF directly from clipboard'],
  ['Ctrl / Cmd + A', 'Select all pages in the workspace'],
  ['Alt + ← / →', 'Reorder focused page card left or right'],
  ['R / Shift + R', 'Rotate selected pages 90° CW / CCW'],
  ['Delete / Backspace', 'Remove selected pages from workspace'],
  ['Double-click card', 'Open high-resolution page inspector modal'],
  ['Esc', 'Close inspector modal or clear selection'],
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open && typeof el.showModal === 'function') {
      el.showModal();
    } else if (!open && el.open && typeof el.close === 'function') {
      el.close();
    }
  }, [open]);

  if (!open) {
    return <dialog ref={ref} onClose={onClose} className="hidden" />;
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="shortcuts-heading"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-auto w-[92vw] max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Keyboard className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h1 id="shortcuts-heading" className="text-sm font-bold">
            Keyboard Shortcuts
          </h1>
        </div>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          aria-label="Close keyboard shortcuts"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <dl className="mt-4 space-y-2.5">
        {SHORTCUTS.map(([keys, desc]) => (
          <div key={keys} className="flex items-center justify-between gap-4 text-xs">
            <dd className="text-slate-600 dark:text-slate-400">{desc}</dd>
            <dt className="shrink-0 rounded-md border border-slate-200 bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {keys}
            </dt>
          </div>
        ))}
      </dl>
    </dialog>
  );
}
