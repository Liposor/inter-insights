import { useEffect, useRef, useState } from 'react';
import { Crest } from './ui';
import widescreen from '../prototype/assets/abertura-horizontal.mp4';
import portrait from '../prototype/assets/abertura-vertical.mp4';

export function LoadingCue({ label }: { label: string }) {
  return <div className="loading-cue" role="status"><Crest width={38} /><span>{label}</span><i aria-hidden="true" /></div>;
}
export function Opening({ done, manual = false, hold = false, sending = false }: { done: () => void; manual?: boolean; hold?: boolean; sending?: boolean }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [mode, setMode] = useState<'video' | 'motion' | 'still'>(reduced && !manual ? 'still' : 'video');
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [complete, setComplete] = useState(false);
  const [vertical] = useState(() => matchMedia('(max-aspect-ratio: 1/1)').matches);
  const doneRef = useRef(done);
  doneRef.current = done;
  useEffect(() => {
    if (mode === 'still') return;
    if (mode === 'motion') {
      const timer = window.setTimeout(() => setComplete(true), 4500);
      return () => window.clearTimeout(timer);
    }
    if (playing) return;
    const timer = window.setTimeout(() => setMode('motion'), 1400);
    return () => window.clearTimeout(timer);
  }, [mode, playing]);
  useEffect(() => {
    if (!hold && (complete || (mode === 'still' && sending))) doneRef.current();
  }, [mode, hold, complete, sending]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => { if (event.key === 'Escape') setComplete(true); };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
  const waiting = complete || (sending && mode === 'still');
  return <div className={'opening ' + (waiting ? ' still' : mode) + (playing && !waiting ? ' playing' : '')} role="dialog" aria-modal="true" aria-label="Abertura institucional">
    <div className="opening-backdrop" aria-hidden="true">
      <div className="opening-stands" /><div className="opening-stripe" /><div className="opening-type">LIMEIRÃO</div>
      <div className="opening-history"><strong>1913</strong><strong>1986</strong><strong>1988</strong></div>
      <div className="opening-lion" />
      <div className="opening-lion-title"><strong>Leão</strong><span>da Paulista</span></div>
      <div className="opening-signed"><Crest width={74} /><strong>Internacional de Limeira</strong></div>
    </div>
    {mode === 'video' && !waiting && <video className="opening-video" aria-label="O despertar do Leão da Paulista"
      src={vertical ? portrait : widescreen} autoPlay muted playsInline
      onPlaying={() => setPlaying(true)} onWaiting={() => setPlaying(false)}
      onTimeUpdate={event => {
        const node = event.currentTarget;
        if (node.duration > 0) setProgress(node.currentTime / node.duration);
      }}
      onEnded={() => setComplete(true)} onError={() => setMode('motion')} />}
    {(mode === 'still' || waiting) && <div className="opening-static"><Crest width={75} /><h1>Internacional de Limeira</h1>
      {waiting && sending ? <p role="status">Registrando resposta…</p> :
        !waiting && <button type="button" onClick={() => { setPlaying(false); setMode('video'); }}>Reproduzir animação</button>}</div>}
    <div className="opening-controls">
      {!waiting && <button type="button" autoFocus onClick={() => setComplete(true)}>{mode === 'still' ? 'Continuar' : 'Pular abertura'}</button>}
    </div>
    <div className="opening-progress" aria-hidden="true"><span style={waiting ? { width: '100%' } : mode === 'video' ? { width: (progress * 100) + '%' } : undefined} /></div>
  </div>;
}
