import { useCallback, useEffect, useRef, useState } from 'react';

export interface UndoRedoState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function useUndoRedoHistory<T>(initialPresent: T, maxDepth = 40) {
  const [history, setHistory] = useState<UndoRedoState<T>>({
    past: [],
    present: initialPresent,
    future: [],
  });

  const presentRef = useRef<T>(history.present);
  presentRef.current = history.present;

  /**
   * Updates `present` directly during live pointer drags without pushing intermediate snapshots.
   */
  const setPresentLive = useCallback((updater: T | ((prev: T) => T)) => {
    setHistory((curr) => {
      const nextPresent =
        typeof updater === 'function'
          ? (updater as (prev: T) => T)(curr.present)
          : updater;
      return {
        past: curr.past,
        present: nextPresent,
        future: curr.future,
      };
    });
  }, []);

  /**
   * Commits a discrete user action onto the undo stack and clears redo history.
   */
  const commit = useCallback(
    (updater: T | ((prev: T) => T)) => {
      setHistory((curr) => {
        const nextPresent =
          typeof updater === 'function'
            ? (updater as (prev: T) => T)(curr.present)
            : updater;
        if (Object.is(nextPresent, curr.present)) {
          return curr;
        }
        const nextPast = [...curr.past, curr.present];
        if (nextPast.length > maxDepth) {
          nextPast.splice(0, nextPast.length - maxDepth);
        }
        return {
          past: nextPast,
          present: nextPresent,
          future: [],
        };
      });
    },
    [maxDepth]
  );

  /**
   * Commits a completed drag/resize gesture using the snapshot captured at `pointerdown`
   * so clicking Undo reverses the entire gesture in one clean step.
   */
  const commitFromSnapshot = useCallback(
    (beforeGesture: T, finalPresent?: T) => {
      setHistory((curr) => {
        const resolvedFinal = finalPresent ?? curr.present;
        if (Object.is(beforeGesture, resolvedFinal)) {
          return curr;
        }
        const nextPast = [...curr.past, beforeGesture];
        if (nextPast.length > maxDepth) {
          nextPast.splice(0, nextPast.length - maxDepth);
        }
        return {
          past: nextPast,
          present: resolvedFinal,
          future: [],
        };
      });
    },
    [maxDepth]
  );

  const undo = useCallback(() => {
    setHistory((curr) => {
      if (curr.past.length === 0) return curr;
      const previous = curr.past[curr.past.length - 1];
      return {
        past: curr.past.slice(0, -1),
        present: previous,
        future: [curr.present, ...curr.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((curr) => {
      if (curr.future.length === 0) return curr;
      const [next, ...rest] = curr.future;
      return {
        past: [...curr.past, curr.present],
        present: next,
        future: rest,
      };
    });
  }, []);

  const reset = useCallback((nextInitial: T) => {
    setHistory({
      past: [],
      present: nextInitial,
      future: [],
    });
  }, []);

  return {
    present: history.present,
    presentRef,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    setPresentLive,
    commit,
    commitFromSnapshot,
    undo,
    redo,
    reset,
  };
}

export function isEditableFormElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable);
}

export function isImeComposingKeyEvent(event: KeyboardEvent | React.KeyboardEvent): boolean {
  const native = 'nativeEvent' in event ? event.nativeEvent : event;
  return Boolean(native.isComposing || (native as KeyboardEvent & { keyCode?: number }).keyCode === 229);
}

export function useCanvasKeyboardShortcuts(options: {
  enabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteSelected?: () => void;
  onEscape?: () => void;
}) {
  const { enabled = true, onUndo, onRedo, onDeleteSelected, onEscape } = options;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isImeComposingKeyEvent(event)) return;

      const inEditable = isEditableFormElement(event.target);
      const mod = event.metaKey || event.ctrlKey;

      if (mod && !inEditable && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          onRedo();
        } else {
          onUndo();
        }
        return;
      }

      if (mod && !inEditable && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        onRedo();
        return;
      }

      if (
        !inEditable &&
        !mod &&
        (event.key === 'Delete' || event.key === 'Backspace') &&
        onDeleteSelected
      ) {
        event.preventDefault();
        onDeleteSelected();
        return;
      }

      if (event.key === 'Escape' && onEscape) {
        onEscape();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onUndo, onRedo, onDeleteSelected, onEscape]);
}
