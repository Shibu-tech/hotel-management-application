'use client';

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState,
  type Dispatch, type ReactNode, type SetStateAction, type MouseEvent } from 'react';
import { edgeGesture } from './gmGesture';
import type { ExecutiveTabId } from './ExecutiveConsole';

type Layer = { key: string; value: unknown };
type View = { tab: ExecutiveTabId; layers: Layer[] };
type Navigation = { view: View; setView: Dispatch<SetStateAction<View>>; locked: Set<string> };
const Context = createContext<Navigation | null>(null);

export function GmNavigation({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>({ tab: 'overview', layers: [] });
  const [locked] = useState(() => new Set<string>());
  const current = useRef(view);
  const forward = useRef<Layer[]>([]);
  const [session] = useState(() => Date.now());

  // Browser entries contain navigation metadata only. Drafts live in this mounted dashboard.
  useLayoutEffect(() => {
    const previous = current.current;
    current.current = view;
    const depth = view.layers.length;
    const entry = { gm: { session, tab: view.tab, depth } };
    const here = history.state?.gm;
    if (here?.session !== session) {
      history.replaceState({ ...history.state, ...entry }, '');
    } else if (here.tab !== view.tab) {
      forward.current = [];
      if (previous.layers.length) history.replaceState(entry, '');
      else history.pushState(entry, '');
    } else if (here.depth < depth) {
      forward.current = [];
      history.pushState(entry, '');
    } else if (here.depth > depth) {
      // Cancel, close or successful submission must not leave an extra Back step.
      forward.current = [];
      history.go(depth - here.depth);
    }
  }, [session, view]);

  useLayoutEffect(() => {
    function traverse(event: PopStateEvent) {
      const target = event.state?.gm;
      if (target?.session !== session) return;
      const { tab, layers } = current.current;
      if (locked.size && target.depth < layers.length) {
        history.forward();
        return;
      }
      if (tab !== target.tab) {
        setView({ tab: target.tab, layers: [] });
        return;
      }
      if (target.depth === layers.length) return;
      if (target.depth < layers.length) {
        forward.current = layers.some(item => item.key === 'tempCredModal')
          ? [] : [...layers, ...forward.current.slice(layers.length)];
      } else if (target.depth > forward.current.length) {
        // An explicitly dismissed or submitted form cannot be replayed.
        history.back();
        return;
      }
      setView({ tab, layers: forward.current.slice(0, target.depth) });
    }
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.shiftKey) return;
      const { key, altKey, metaKey } = event;
      const back = key === 'BrowserBack' || (altKey && key === 'ArrowLeft') || (metaKey && key === '[');
      const next = key === 'BrowserForward' || (altKey && key === 'ArrowRight') || (metaKey && key === ']');
      if (!back && !next && !(key === 'Escape' && current.current.layers.length)) return;
      event.preventDefault();
      event.stopPropagation();
      if (locked.size || event.repeat) return;
      if (back || next) history.go(back ? -1 : 1);
      else setView(view => ({ ...view, layers: view.layers.slice(0, -1) }));
    }
    // Browsers that take over a native swipe cancel the touch sequence.
    let start: Touch | undefined;
    function touchStart(event: TouchEvent) {
      start = event.touches.length === 1 && !(event.target as Element).closest('input, textarea, select, [contenteditable]')
        ? event.touches[0] : undefined;
    }
    function touchEnd(event: TouchEvent) {
      if (!start || event.defaultPrevented || event.touches.length) return;
      const delta = edgeGesture(start, event.changedTouches[0], window.innerWidth);
      start = undefined;
      if (delta && !locked.size) history.go(delta);
    }
    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchend', touchEnd);
    window.addEventListener('popstate', traverse);
    window.addEventListener('keydown', keydown, true);
    return () => {
      window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchend', touchEnd);
      window.removeEventListener('popstate', traverse);
      window.removeEventListener('keydown', keydown, true);
    };
  }, [locked, session]);

  return <Context.Provider value={{ view, setView, locked }}>{children}</Context.Provider>;
}

export function useGmTab() {
  const { view, setView } = useContext(Context)!;
  return [view.tab, (tab: ExecutiveTabId) => setView({ tab, layers: [] })] as const;
}

export function useGmPopup<T>(key: string, empty: T, busy = false): [T, Dispatch<SetStateAction<T>>] {
  const navigation = useContext(Context);
  const local = useState(empty);
  const setView = navigation?.setView;
  const locked = navigation?.locked;
  const layer = navigation?.view.layers.find(item => item.key === key);
  useLayoutEffect(() => {
    if (!locked || !layer || !busy) return;
    locked.add(key);
    return () => { locked.delete(key); };
  }, [locked, key, layer, busy]);

  const change = useCallback((update: SetStateAction<T>) => {
    setView?.(view => {
      const index = view.layers.findIndex(item => item.key === key);
      const previous = index < 0 ? empty : view.layers[index].value as T;
      const value = typeof update === 'function' ? (update as (prev: T) => T)(previous) : update;
      if (value === previous) return view;
      const layers = view.layers.slice();
      if (value === empty) layers.splice(index);
      else layers[index < 0 ? layers.length : index] = { key, value };
      return { ...view, layers };
    });
  }, [setView, empty, key]);

  // Shared components keep their original local state outside the GM portal.
  return navigation ? [layer ? layer.value as T : empty, change] : local;
}

export function dismissOutside(close: () => void) {
  return (event: MouseEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.currentTarget instanceof HTMLDialogElement) {
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX >= box.left && event.clientX <= box.right &&
          event.clientY >= box.top && event.clientY <= box.bottom) return;
    }
    close();
  };
}
