import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { QuestionKind } from './catalog';

export type DragItem = { id: string; kind?: never } | { id?: never; kind: QuestionKind };
export type InsertPoint = { section: string; before: string };
type Gesture = { item: DragItem; label: string; pointer: number; x: number; y: number; originX: number; originY: number;
  offsetX: number; offsetY: number; width: number; height: number; moving: boolean; point: InsertPoint | null };

function locate(x: number, y: number, source?: string): InsertPoint | null {
  const group = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-section]');
  if (!group) return null;
  const next = [...group.querySelectorAll<HTMLElement>('[data-row-id]')].find(row => {
    const bounds = row.getBoundingClientRect();
    return row.dataset.rowId !== source && y < bounds.top + bounds.height / 2;
  });
  return { section: group.dataset.dropSection!, before: next?.dataset.rowId ?? '' };
}

export function useQuestionDrag(drop: (item: DragItem, point: InsertPoint) => void, select: (id: string) => void) {
  const current = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<Gesture | null>(null);
  const callbacks = useRef({ drop, select });
  callbacks.current = { drop, select };
  useEffect(() => {
    let frame = 0;
    function update() {
      const state = current.current;
      if (!state?.moving) return;
      const edge = 55;
      const scroll = state.y < edge ? -10 : state.y > innerHeight - edge ? 10 : 0;
      if (scroll) window.scrollBy(0, scroll);
      state.point = locate(state.x, state.y, state.item.id);
      setDrag({ ...state });
      if (scroll) frame = requestAnimationFrame(update);
    }
    function move(event: PointerEvent) {
      const state = current.current;
      if (!state || event.pointerId !== state.pointer) return;
      state.x = event.clientX;
      state.y = event.clientY;
      if (!state.moving && Math.hypot(state.x - state.originX, state.y - state.originY) < 5) return;
      if (!state.moving && state.item.id) callbacks.current.select(state.item.id);
      state.moving = true;
      suppressClick.current = true;
      event.preventDefault();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    function cancel() {
      current.current = null;
      cancelAnimationFrame(frame);
      setDrag(null);
    }
    function release(event: PointerEvent) {
      const state = current.current;
      if (!state || event.pointerId !== state.pointer) return;
      const point = state.moving && locate(event.clientX, event.clientY, state.item.id);
      cancel();
      if (point) callbacks.current.drop(state.item, point);
    }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') cancel(); }
    function click(event: MouseEvent) {
      if (suppressClick.current && event.detail) { event.preventDefault(); event.stopPropagation(); }
      suppressClick.current = false;
    }
    function resetClick() { suppressClick.current = false; }
    window.addEventListener('pointerdown', resetClick, true);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape);
    window.addEventListener('click', click, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', resetClick, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('click', click, true);
    };
  }, []);
  function start(event: ReactPointerEvent<HTMLElement>, item: DragItem, label: string) {
    if (!event.isPrimary || event.button !== 0) return;
    const target = event.currentTarget;
    const bounds = target.getBoundingClientRect();
    target.setPointerCapture(event.pointerId);
    current.current = { item, label, pointer: event.pointerId, x: event.clientX, y: event.clientY, originX: event.clientX,
      originY: event.clientY, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top,
      width: bounds.width, height: bounds.height, moving: false, point: null };
  }
  return { drag, start };
}
