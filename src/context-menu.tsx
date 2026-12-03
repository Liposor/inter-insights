import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export type MenuAnchor = { id: string; x: number; y: number; trigger: HTMLElement };
const symbols = {
  edit: 'm4 15 10-10 3 3L7 18l-4 1z M12 7l3 3',
  duplicate: 'M8 8h10v11H8z M5 15H3V3h11v2',
  required: 'M10 3v14 M4 6l12 8 M4 14l12-8',
  up: 'm4 11 6-6 6 6 M10 5v12', down: 'm4 9 6 6 6-6 M10 3v12',
  remove: 'M3 5h14 M7 5V3h6v2 M5 5l1 13h8l1-13 M8 8v7 M12 8v7',
};
export type MenuAction = { icon: keyof typeof symbols; label: string; disabled?: boolean; run: () => void };

export function ContextMenu({ label, anchor, actions, close }: { label: string; anchor: MenuAnchor; actions: MenuAction[]; close: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = panel.current!;
    node.style.left = Math.max(8, Math.min(anchor.x, innerWidth - node.offsetWidth - 8)) + 'px';
    node.style.top = Math.max(8, Math.min(anchor.y, innerHeight - node.offsetHeight - 8)) + 'px';
    node.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
  }, [anchor]);
  useEffect(() => {
    const dismissOutside = (e: Event) => {
      if (e.target instanceof Node && panel.current?.contains(e.target)) return;
      close();
    };
    window.addEventListener('pointerdown', dismissOutside, true);
    window.addEventListener('focusin', dismissOutside);
    window.addEventListener('scroll', dismissOutside, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', dismissOutside, true);
      window.removeEventListener('focusin', dismissOutside);
      window.removeEventListener('scroll', dismissOutside, true);
      window.removeEventListener('resize', close);
    };
  }, [close]);
  return createPortal(<div ref={panel} className="question-menu" role="menu" aria-label={label} onContextMenu={e => e.preventDefault()}
    onKeyDown={e => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') e.preventDefault();
        anchor.trigger.focus({ preventScroll: true }); close(); return;
      }
      const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')];
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = { ArrowDown: (index + 1) % items.length, ArrowUp: (index + items.length - 1) % items.length, Home: 0, End: items.length - 1 }[e.key];
      if (next !== undefined) { e.preventDefault(); items[next]?.focus(); }
    }}>
    {actions.map(action => <button type="button" role="menuitem" tabIndex={-1} key={action.icon} className={'menu-' + action.icon}
      disabled={action.disabled} onClick={() => { close(); action.run(); }}>
      <svg width="17" height="17" viewBox="0 0 21 21" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={symbols[action.icon]} /></svg>
      {action.label}</button>)}
  </div>, document.body);
}
