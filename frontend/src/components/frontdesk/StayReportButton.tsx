'use client';

import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Printer } from 'lucide-react';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { HotelLogo, resolveHotelLogoUrl } from '@/components/shared/HotelLogo';
import { realTodayIso } from '@/lib/frontDesk';
import { downloadStayCsv, isStayCheckInInRange, loadStayReport, reportColumns, reportRow, type StayReport } from '@/lib/stayReport';
import type { StayRecord } from '@/types/demo';
import { Modal } from './Modal';

const money = (value: number) => value.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });

function Invoice({ report: r }: { report: StayReport }) {
  const s = r.stay;
  const pref = s.preferences;
  const details = [
    ['Guest', s.guest], ['Stay ID', s.id], ['Booking ID', s.bookingRef], ['Phone', r.phone], ['Email', r.email],
    ['Room', s.room], ['Room type', s.roomType], ['Persons', s.guests], ['Nights', s.nights],
    ['Check-in', r.arrival], ['Check-out', r.departure], ['Status', r.status],
    ['VIP', s.vipTier || (s.vip ? 'Yes' : '')], ['Member code', s.memberCode],
    ['ID type', s.idDocType], ['ID number', s.idDocNumber], ['ID verification', s.idVerificationStatus || (s.idChecked ? 'Verified' : '')],
    ['Allergies', pref?.allergies?.join(', ')], ['Dietary requirements', s.dietarySummary || pref?.dietaryRestrictions?.join(', ')],
    ['Preferences', s.preferencesSummary], ['Instructions', pref?.personalInstructions], ['Special requests', pref?.specialRequests?.join(', ')],
    ['Pillow preference', pref?.pillowPreference], ['Room temperature', pref?.roomTemperature],
  ];
  const taxes = r.lines.filter(line => /\b(tax|taxes|gst|cgst|sgst|igst|fee|fees)\b/i.test(line.label)).reduce((n, line) => n + line.amount, 0);
  return <>
    <dl>{details.filter(([, value]) => value !== undefined && value !== '').map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <table><thead><tr>{['Charge', 'Date', 'Amount', 'Payment status', 'Method', 'UPI transaction ID'].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{r.lines.map((line, i) => <tr key={i}><td>{line.label}</td><td>{line.date}</td><td>{money(line.amount)}</td>
        <td>{line.paid ? 'Paid' : 'Unpaid'}</td><td>{line.paymentMethod || '—'}</td><td>{line.upiTransactionId || '—'}</td></tr>)}</tbody>
    </table>
    <dl className="totals">{[['Subtotal', r.totalCharges - taxes], ['Taxes and fees', taxes], ['Paid amount', r.paidAmount],
    ['Balance due', r.balance], ['Grand total', r.totalCharges]].map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{money(Number(value))}</dd></div>)}</dl>
  </>;
}

async function printReport(win: Window, hotel: string, logoUrl: string, reports: StayReport[], range?: string) {
  const doc = win.document;
  doc.title = range ? 'Stay report ' + range : 'Stay and Folio ' + reports[0].stay.guest;
  const style = doc.createElement('style');
  style.textContent = `@page{size:A4 ${range ? 'landscape' : 'portrait'};margin:12mm}body{font:13px system-ui;color:#17202a;margin:1rem}
    header{display:flex;align-items:center;gap:12px;border-bottom:2px solid #444;padding-bottom:8px}header img{width:40px;height:40px;object-fit:contain;background:transparent;border:0;padding:0}h1{font-size:21px}h2{font-size:16px}
    table{width:100%;border-collapse:collapse;font-size:${range ? '9' : '12'}px}th,td{padding:5px;border:1px solid #ccc;text-align:left;overflow-wrap:anywhere}
    thead{display:table-header-group}tr,.totals{break-inside:avoid}dl{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}
    dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}.totals{margin-left:auto;width:55%;display:block}.totals div{display:flex;justify-content:space-between;padding:4px}
    @media print{body{margin:0}} `;
  doc.head.append(style);
  const root = createRoot(doc.body);
  const totals = reports.reduce((acc, r) => [acc[0] + r.paidAmount, acc[1] + r.balance, acc[2] + r.totalCharges], [0, 0, 0]);
  flushSync(() => root.render(<><header><img src={logoUrl} width="40" height="40" alt="" /><h1>{hotel}</h1></header>
    <h2>{range ? 'Stay report · Check-in ' + range : 'Stay & Folio Invoice'}</h2>
    {range ? <table><thead><tr>{reportColumns.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
      {reports.map((r, i) => <tr key={i}>{reportRow(r).map((v, j) => <td key={j}>{v}</td>)}</tr>)}
      <tr><th colSpan={reportColumns.length - 3}>Totals · {reports.length} stays</th>{totals.map((v, i) => <th key={i}>{money(v)}</th>)}</tr>
    </tbody></table> : <Invoice report={reports[0]} />}</>));
  await doc.images[0]?.decode();
  win.focus();
  win.print();
}

export function StayReportButton({ stay }: { stay?: StayRecord }) {
  const { user } = useAuth();
  const { state, currentHotelSlug, currentHotelName, currentHotelLogo, notify } = useDemo();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(realTodayIso);
  const [to, setTo] = useState(realTodayIso);
  const [format, setFormat] = useState('csv');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = stay ? 'Print Stay & Folio' : 'Export stays by check-in date';

  async function run() {
    if (busy) return;
    setError('');
    if (!stay && (!from || !to || from > to)) { setError('Choose a valid check-in date range.'); return; }
    const selected = stay ? [stay] : (state.frontDesk?.stays ?? []).filter(s => isStayCheckInInRange(s, from, to));
    if (!selected.length) { setError('No stays checked in during this date range.'); return; }
    const printing = Boolean(stay) || format === 'print';
    const win = printing ? window.open('', '_blank') : null;
    setBusy(true);
    try {
      if (printing && !win) throw new Error('Allow the print window to open and try again.');
      if (win) { win.opener = null; win.document.body.textContent = 'Preparing stay report…'; }
      const reports: StayReport[] = [];
      for (let i = 0; i < selected.length; i += 4) {
        reports.push(...await Promise.all(selected.slice(i, i + 4).map(s => loadStayReport(state, currentHotelSlug, s))));
      }
      if (win) {
        const logoUrl = resolveHotelLogoUrl(user?.hotelLogo ?? currentHotelLogo, new URL('/icon.svg', window.location.href).href);
        if (!win.closed) await printReport(win, currentHotelName, logoUrl, reports, stay ? undefined : from + ' to ' + to);
      } else downloadStayCsv(reports, 'stays-' + from + '-to-' + to + '.csv');
      setOpen(false);
    } catch (cause) {
      win?.close();
      const message = cause instanceof Error ? cause.message : 'Unable to export stays.';
      if (stay) notify(message); else setError(message);
    } finally { setBusy(false); }
  }

  return <><button type="button" title={title} aria-label={title} disabled={busy}
    className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-white/10 text-mist-300 hover:bg-white/10 disabled:opacity-50"
    onClick={() => { if (stay) void run(); else { setError(''); setOpen(true); } }}><Printer size={16} aria-hidden /></button>
    {open && <Modal title={title} onClose={() => setOpen(false)} dismissible={!busy}>
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void run(); }}>
        <div className="grid grid-cols-2 gap-2"><label>From Date<input className="field w-full" type="date" required value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label>To Date<input className="field w-full" type="date" required min={from} value={to} onChange={e => setTo(e.target.value)} /></label></div>
        <label className="block">Format<select className="field w-full" value={format} onChange={e => setFormat(e.target.value)}>
          <option value="csv">Excel (.csv)</option><option value="print">PDF / Print</option></select></label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="btn-accent rounded-xl px-3 py-2">{busy ? 'Preparing…' : format === 'csv' ? 'Download CSV' : 'Print / Save PDF'}</button>
      </form>
    </Modal>}</>;
}
