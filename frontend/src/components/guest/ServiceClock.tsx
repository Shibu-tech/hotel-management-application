'use client';

import { useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react';
import styles from './ServiceClock.module.css';

const pad = (n: number) => String(n).padStart(2, '0');

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' });
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const moveMonth = (month: string, offset: number) => {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return isoDate(date).slice(0, 7);
};

export function ServiceClock({ value, min, max, checkInDate, onChange }: {
  value: string; min: string; max: string; checkInDate?: string | null; onChange: (time: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState('');
  const [month, setMonth] = useState('');
  const [showCalendar, setShowCalendar] = useState(true);
  const [hour, setHour] = useState(0);
  const [minute, setMinute] = useState(0);
  const [hours, setHours] = useState(true);
  const pm = hour >= 12;
  const time = `${date}T${pad(hour)}:${pad(minute)}`;
  const error = !date ? 'Choose a date.' : time < min ? 'Choose a time in the future.'
    : time > max ? 'Choose a time no later than checkout.' : '';
  const units = hours ? 12 : 60;
  const selected = hours ? hour % 12 : minute;
  const angle = selected * 360 / units;
  const firstDate = min.slice(0, 10);
  const lastDate = max.slice(0, 10);
  const stayStart = checkInDate && checkInDate <= lastDate ? checkInDate : firstDate;
  const firstOfMonth = new Date(month + '-01T00:00:00Z');
  const offset = firstOfMonth.getUTCDay();
  const days = month ? new Date(moveMonth(month, 1) + '-01T00:00:00Z') : null;
  days?.setUTCDate(0);

  function open() {
    const rounded = new Date(Math.ceil(Date.parse(min + 'Z') / 300000) * 300000).toISOString().slice(0, 16);
    const initial = value || (rounded > max ? max : rounded);
    setDate(initial.slice(0, 10));
    setMonth(initial.slice(0, 7));
    setShowCalendar(true);
    setHour(Number(initial.slice(11, 13)));
    setMinute(Number(initial.slice(14)));
    setHours(true);
    dialog.current?.showModal();
  }

  function choose(index: number) {
    const next = (index + units) % units;
    if (hours) setHour(next + (pm ? 12 : 0));
    else setMinute(next);
  }

  function point(event: React.PointerEvent<HTMLDivElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - left - width / 2;
    const y = event.clientY - top - height / 2;
    if (Math.hypot(x, y) < width / 10) return;
    choose(Math.round(Math.atan2(x, -y) * units / (2 * Math.PI)));
  }

  const savedHour = Number(value.slice(11, 13));
  return <div className={styles.root}>
    <button type="button" aria-haspopup="dialog" onClick={open} disabled={!max || min > max}
      className={styles.trigger} aria-label={value ? 'Change preferred time, ' + value : 'Choose preferred time'}>
      <Clock3 size={19} />
      {value ? `${value.slice(0, 10)} · ${savedHour % 12 || 12}:${value.slice(14)} ${savedHour >= 12 ? 'PM' : 'AM'}` : 'Choose date and time (IST)'}
    </button>
    <dialog ref={dialog} className={styles.panel} aria-label="Preferred service time"
      onKeyDown={e => {
        if (e.key === 'Escape') e.stopPropagation();
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div className={styles.body}>
        <div className="flex items-center justify-between text-sm font-medium">
          {showCalendar ? 'Select date' : 'Select time'} <small>IST</small>
        </div>
        {showCalendar && month ? <section aria-label="Guest stay calendar" className={styles.calendar}>
          <div className={styles.calendarHeader}>
            <span aria-live="polite"><CalendarDays size={16} /> {monthFormat.format(firstOfMonth)}</span>
            <button type="button" aria-label="Previous month" disabled={month <= stayStart.slice(0, 7)}
              onClick={() => setMonth(moveMonth(month, -1))}><ChevronLeft size={16} /></button>
            <button type="button" aria-label="Next month" disabled={month >= lastDate.slice(0, 7)}
              onClick={() => setMonth(moveMonth(month, 1))}><ChevronRight size={16} /></button>
          </div>
          <div className={styles.days}>
            {weekdays.map(day => <span key={day}>{day}</span>)}
            {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
            {Array.from({ length: days?.getUTCDate() ?? 0 }, (_, i) => {
              const day = `${month}-${pad(i + 1)}`;
              const inStay = day >= stayStart && day <= lastDate;
              return <button type="button" key={day} data-stay={inStay} aria-pressed={day === date}
                aria-label={dayFormat.format(new Date(day + 'T00:00:00Z')) + (inStay ? ', during your stay' : '')}
                disabled={day < firstDate || day > lastDate}
                onClick={() => { setDate(day); setShowCalendar(false); }}>{i + 1}</button>;
            })}
          </div>
          <p><span aria-hidden /> {checkInDate ? 'Your stay' : 'Available dates through checkout'}</p>
        </section> : <>
        <button type="button" className={styles.trigger} onClick={() => setShowCalendar(true)} aria-label="Change service date">
          <CalendarDays size={16} /> {date}
        </button>
        <div className={styles.display}>
          <button type="button" aria-label="Select hours" aria-pressed={hours} onClick={() => setHours(true)}>{pad(hour % 12 || 12)}</button>
          :
          <button type="button" aria-label="Select minutes" aria-pressed={!hours} onClick={() => setHours(false)}>{pad(minute)}</button>
          <div className={styles.period}>
            {['AM', 'PM'].map((label, i) => <button type="button" key={label} aria-pressed={Number(pm) === i}
              onClick={() => setHour(hour % 12 + i * 12)}>{label}</button>)}
          </div>
        </div>
        <div className={styles.dial} role="slider" tabIndex={0} aria-label={hours ? 'Hour' : 'Minute'}
          aria-valuemin={hours ? 1 : 0} aria-valuemax={hours ? 12 : 59} aria-valuenow={hours ? selected || 12 : selected}
          onKeyDown={e => {
            const delta = { ArrowUp: 1, ArrowRight: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
            if (delta) { e.preventDefault(); choose(selected + delta); }
            if (e.key === 'Enter') { e.preventDefault(); setHours(false); }
          }}
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            point(e);
          }}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e); }}
          onPointerUp={e => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            point(e);
            setHours(false);
          }}>
          <div className={styles.hand} data-between={!hours && minute % 5 !== 0} style={{ transform: `rotate(${angle}deg)` }} />
          {Array.from({ length: 12 }, (_, i) => {
            const radians = i * Math.PI / 6;
            return <div key={i} aria-hidden className={styles.number} data-selected={selected === i * units / 12}
              style={{ left: `${50 + 39 * Math.sin(radians)}%`, top: `${50 - 39 * Math.cos(radians)}%` }}>
              {hours ? i || 12 : pad(i * 5)}
            </div>;
          })}
        </div>
        <div className="text-center text-xs" aria-live="polite">
          {error || (hours ? 'Select the hour' : 'Drag or use arrow keys for exact minutes')}
        </div>
        </>}
        <div className={styles.actions}>
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          {showCalendar
            ? <button type="button" onClick={() => setShowCalendar(false)}>Set time</button>
            : <button type="button" disabled={!!error} onClick={() => { onChange(time); dialog.current?.close(); }}>OK</button>}
        </div>
      </div>
    </dialog>
  </div>;
}
