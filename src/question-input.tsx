import { useId, useMemo } from 'react';
import { isChoice, isMany, isRecord, numericInputs, optionsFor, rangeFor, scoreKinds, selectionMax, withRows } from './domain';
import type { Answer, Cell, Question } from './domain';

const symbols = {
  stars: ['★','★','★','★','★'], hearts: ['♥','♥','♥','♥','♥'],
  thumbs: ['👎','👍'], emoji: ['😠','🙁','😐','🙂','😄']
};

export function QuestionInput({ question: q, value, onChange }: { question: Question; value?: Answer; onChange: (value: Answer) => void }) {
  const id = useId();
  const kind = q.kind;
  const label = q.title;
  const [min, max] = rangeFor(q);
  const options = useMemo(() => {
    const items = [...optionsFor(q)];
    if (q.shuffle && ['single','multiple','dropdown','tags','segments','other','top','auto','scenario'].includes(q.kind)) {
      for (let index = items.length - 1; index > 0; index--) {
        const random = Math.floor(Math.random() * (index + 1));
        [items[index], items[random]] = [items[random], items[index]];
      }
    }
    return items;
  }, [q]);
  const text = typeof value === 'string' ? value : '';
  const values = Array.isArray(value) ? value : [];
  const cells = isRecord(value) ? value : {};
  const putCell = (key: string, cell: Cell) => {
    const next = { ...cells };
    if (cell === '' || (Array.isArray(cell) && !cell.length)) delete next[key];
    else next[key] = cell;
    onChange(next);
  };

  if (['slider','analog','agreement'].includes(kind)) return <div className="scale-control">
    <input type="range" min={min} max={max} step={kind === 'slider' ? 'any' : 1} aria-label={label}
      value={typeof value === 'number' ? value : (min + max) / 2} onChange={event => onChange(Number(event.target.value))}
      onPointerUp={event => { if (typeof value !== 'number') onChange(Number(event.currentTarget.value)); }} />
    <div className="split"><span>{q.lowLabel || min}</span><output>{typeof value === 'number' ? value : 'Selecione um valor'}</output><span>{q.highLabel || max}</span></div>
  </div>;
  if (scoreKinds.includes(kind)) {
    const sequence = Array.from({ length: max - min + 1 }, (_, index) => index + min).filter(number => kind !== 'stapel' || number !== 0);
    const icons = kind in symbols ? symbols[kind as keyof typeof symbols] : undefined;
    return <div className="scale-control">
      <div className="score-buttons" role="group" aria-label={label}>
        {sequence.map((score, index) => <button key={score} type="button" aria-label={kind === 'thumbs' ? (score ? 'Positivo' : 'Negativo') : String(score)}
          aria-pressed={value === score} onClick={() => onChange(score)}>
          {icons ? <><span aria-hidden="true">{icons[index]}</span>{!['thumbs','emoji'].includes(kind) && <small aria-hidden="true">{score}</small>}</> : score}
        </button>)}
      </div>
      {(q.lowLabel || q.highLabel) && <div className="split muted"><small>{q.lowLabel}</small><small>{q.highLabel}</small></div>}
    </div>;
  }

  if (kind === 'auto') return <label className="sr-friendly"><span className="sr-only">{label}</span><input list={id} value={text} placeholder={q.placeholder || 'Digite para encontrar uma opção'} onChange={event => onChange(event.target.value)} />
    <datalist id={id}>{options.map(option => <option key={option} value={option} />)}</datalist></label>;
  if (kind === 'dropdown') return <select aria-label={label} value={text} onChange={event => onChange(event.target.value)}>
    <option value="">{q.placeholder || 'Selecione…'}</option>{options.map(option => <option key={option}>{option}</option>)}
  </select>;
  if (kind === 'toggle' || kind === 'consent') return <div className="options"><label><input type="checkbox" role={kind === 'toggle' ? 'switch' : undefined}
    checked={text === (kind === 'toggle' ? 'Sim' : 'Concordo')}
    onChange={event => onChange(event.target.checked ? (kind === 'toggle' ? 'Sim' : 'Concordo') : (kind === 'toggle' ? 'Não' : ''))}
  />{kind === 'toggle' ? text || 'Ativar' : 'Concordo'}</label>
    {kind === 'toggle' && !text && <button type="button" onClick={() => onChange('Não')}>Responder Não</button>}
  </div>;

  if (isChoice(kind)) {
    const multiple = isMany(kind);
    const other = text.startsWith('Outro: ') && !options.includes(text);
    return <div className={'options ' + (['tags','segments','likert','frequency','importance','timeline'].includes(kind) ? 'option-chips' : '')} role="group" aria-label={label}>
      {options.map(option => <label key={option}><input type={multiple ? 'checkbox' : 'radio'} name={id}
        checked={multiple ? values.includes(option) : text === option}
        disabled={multiple && !values.includes(option) && values.length >= selectionMax(q)}
        onChange={event => onChange(multiple ? (event.target.checked ? [...values, option] : values.filter(item => item !== option)) : option)}
      />{option}</label>)}
      {kind === 'other' && <><label><input type="radio" name={id} checked={other} onChange={() => onChange('Outro: ')} />Outros</label>
        {other && <input aria-label="Descreva a outra opção" maxLength={160} value={text.slice(7)} onChange={event => onChange('Outro: ' + event.target.value)} />}</>}
    </div>;
  }

  if (kind === 'rank' || kind === 'bestWorst' || kind === 'range' || kind === 'dateRange') {
    const names = kind === 'rank' ? options.map((_, index) => `${index + 1}ª posição`) : kind === 'bestWorst' ?
      ['Melhor alternativa','Pior alternativa'] : kind === 'dateRange' ? ['Data inicial','Data final'] : ['Limite inferior','Limite superior'];
    return <div className="answer-pairs">{names.map((name, index) => {
      const update = (item: string) => onChange(names.map((_, position) => position === index ? item : values[position] ?? ''));
      return <label key={name}>{name}{kind === 'range' || kind === 'dateRange' ?
        <input type={kind === 'range' ? 'number' : 'date'} min={kind === 'range' ? min : undefined} max={kind === 'range' ? max : undefined}
          step="any" value={values[index] ?? ''} onChange={event => update(event.target.value)} /> :
        <select value={values[index] ?? ''} onChange={event => update(event.target.value)}><option value="">Selecione…</option>
          {options.map(option => <option key={option} disabled={values.includes(option) && values[index] !== option}>{option}</option>)}
        </select>}</label>;
    })}</div>;
  }

  if (withRows.includes(kind) || kind === 'points') {
    const rows = kind === 'points' ? options : q.rows ?? [];
    return <div className="stack answer-matrix">{kind === 'points' && <p className="muted">{Object.values(cells).reduce<number>((total, item) => total + Number(item), 0)} de {q.total ?? 100} pontos distribuídos</p>}
      {rows.map((row, index) => {
        const key = String(index);
        if (kind === 'matrixChecks') {
          const chosen = Array.isArray(cells[key]) ? cells[key] as string[] : [];
          return <fieldset key={key}><legend>{row}</legend><div className="options option-chips">{options.map(option => <label key={option}>
            <input type="checkbox" checked={chosen.includes(option)} onChange={event => putCell(key, event.target.checked ? [...chosen, option] : chosen.filter(item => item !== option))} />{option}
          </label>)}</div></fieldset>;
        }
        return <label key={key}>{row}{kind === 'matrix' ? <select value={String(cells[key] ?? '')} onChange={event => putCell(key, event.target.value)}>
          <option value="">Selecione…</option>{options.map(option => <option key={option}>{option}</option>)}
        </select> : <input type={kind === 'points' ? 'number' : 'text'} value={String(cells[key] ?? '')} min={0} max={q.total ?? 100} maxLength={200}
          placeholder={q.placeholder} onChange={event => putCell(key, kind === 'points' && event.target.value ? Number(event.target.value) : event.target.value)} />}</label>;
      })}
    </div>;
  }

  if (kind === 'paragraph' || kind === 'code') return <textarea className={kind === 'code' ? 'code-input' : ''} aria-label={label} maxLength={1200} value={text} placeholder={q.placeholder} onChange={event => onChange(event.target.value)} />;
  if (kind === 'color') return <div className="actions"><input type="color" aria-label={label} value={text || '#1a65b0'}
    onChange={event => onChange(event.target.value)} /><button type="button" onClick={() => onChange(text || '#1a65b0')}>Usar {text || '#1a65b0'}</button></div>;

  const numeric = numericInputs.includes(kind);
  const type = numeric ? 'number' : { email: 'email', phone: 'tel', url: 'url', date: 'date', time: 'time' }[kind as string] ?? 'text';
  return <div className="answer-field">{kind === 'currency' && <span aria-hidden="true">R$</span>}
    <input aria-label={label} type={type} min={numeric ? min : undefined} max={numeric ? max : undefined} step={numeric ? 'any' : undefined}
      maxLength={200} value={typeof value === 'number' ? value : text} placeholder={q.placeholder} onChange={event => {
        const raw = event.target.value;
        onChange(numeric && raw ? Number(raw) : raw);
      }} />{kind === 'percent' && <span aria-hidden="true">%</span>}</div>;
}
