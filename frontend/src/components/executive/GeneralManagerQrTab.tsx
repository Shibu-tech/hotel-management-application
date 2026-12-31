'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  QrCode,
  Download,
  Building2,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';
import {
  fetchHotelQrDestinationUrl,
  downloadHotelQrCode,
  type GmAssignedHotel,
} from '@/lib/hotelQrApi';
import { apiFetch } from '@/lib/authApi';
import { useAuth } from '@/lib/authContext';
import { useDemo } from '@/lib/store';
import { HotelQrImage } from '@/components/shared/HotelQrImage';

export function GeneralManagerQrTab({ compact = false }: { compact?: boolean } = {}) {
  const { state } = useDemo();
  const { user } = useAuth();
  const isLight = state.theme === 'light';

  const [loading, setLoading] = useState(true);
  const [downloadError, setDownloadError] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [assignedHotel, setAssignedHotel] = useState<GmAssignedHotel | null>(null);
  const [destinationUrl, setDestinationUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    const link = destinationUrl || (assignedHotel ? `/${assignedHotel.hotelId}` : '');
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const loadGmHotelData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      if (!user || !user.hotelId) {
        setAssignedHotel(null);
        setLoading(false);
        return;
      }

      const hotelId = Number(user.hotelId);
      const res = await apiFetch(`/hotels/${hotelId}/public`);

      if (!res.ok) {
        throw new Error(`Failed to load hotel profile (HTTP ${res.status})`);
      }

      const hotelData = await res.json();
      setAssignedHotel({
        hotelId: hotelData.id,
        hotelName: hotelData.name,
        hotelSlug: hotelData.slug,
        active: hotelData.active,
      });

      const url = await fetchHotelQrDestinationUrl(hotelId);
      setDestinationUrl(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned hotel QR information.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadGmHotelData();
  }, [loadGmHotelData]);

  useEffect(() => {
    if (!assignedHotel) return;
    let active = true;
    fetchHotelQrDestinationUrl(assignedHotel.hotelId)
      .then((url) => {
        if (active) setDestinationUrl(url);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to build the hotel QR URL.');
      });
    return () => {
      active = false;
    };
  }, [assignedHotel]);

  const handleDownload = async () => {
    if (!assignedHotel) return;
    setDownloadError('');
    setDownloading(true);
    try {
      await downloadHotelQrCode(assignedHotel.hotelId, destinationUrl);
    } catch (err: unknown) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className={`${compact ? 'py-10' : 'min-h-[60vh]'} flex flex-col items-center justify-center text-center space-y-3`}>
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 animate-pulse">
          <QrCode className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-semibold" style={{ color: isLight ? '#0f172a' : '#ffffff' }}>
          Generating Property QR Code...
        </h3>
        <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
      </div>
    );
  }

  if (!assignedHotel) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center py-8">
        <div
          className={`max-w-md w-full rounded-3xl p-8 border text-center space-y-4 shadow-xl ${
            isLight
              ? 'bg-amber-50/70 border-amber-200 text-amber-950'
              : 'bg-amber-950/20 border-amber-500/20 text-amber-100'
          }`}
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/20 flex items-center justify-center text-amber-500">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-lg font-serif font-bold">No Hotel Property Assigned</h3>
            <p className={`text-xs sm:text-sm mt-2 leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
              Your General Manager account does not currently have an assigned hotel property ID.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center py-8">
        <div className="max-w-md w-full rounded-3xl p-8 border border-rose-500/20 bg-rose-500/10 text-center space-y-4">
          <AlertTriangle className="w-8 h-8 mx-auto text-rose-500" />
          <h3 className="text-base font-bold text-rose-400">Failed to Load QR Information</h3>
          <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>{error}</p>
          <button
            type="button"
            onClick={loadGmHotelData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  if (compact) {
    return (
      <div className="w-full flex flex-col items-center gap-4 text-center">
        {/* Top: Hotel Name */}
        <div
          className="w-full flex items-center justify-center gap-2 pb-3 border-b"
          style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.12)' }}
        >
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <h3
            className="text-base font-serif font-bold tracking-tight truncate"
            style={{ color: isLight ? '#0f172a' : '#ffffff' }}
          >
            {assignedHotel.hotelName}
          </h3>
        </div>

        {/* Prominent Centered QR Code */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.18)',
          }}
          className="p-4 rounded-2xl border shadow-sm flex items-center justify-center"
        >
          <HotelQrImage
            hotelId={assignedHotel.hotelId}
            destinationUrl={destinationUrl}
            size={212}
            showBadge={false}
          />
        </div>

        {/* Middle: Guest Portal URL / Link with Copy action */}
        <div className="w-full space-y-2 text-left">
          <div className="flex items-center justify-between px-0.5">
            <span
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: isLight ? '#64748b' : '#94a3b8' }}
            >
              Guest Portal Link
            </span>
            <a
              href={destinationUrl || `/${assignedHotel.hotelId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 hover:text-amber-500"
              title="Open Guest Portal link"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <div
            style={{
              backgroundColor: isLight ? '#f8fafc' : '#0f172a',
              borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.16)',
              color: isLight ? '#0f172a' : '#f1f5f9',
            }}
            className="flex items-center gap-2 rounded-xl border px-3 py-2"
          >
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] select-all">
              {destinationUrl}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              aria-label="Copy guest portal link"
              style={{
                backgroundColor: copied
                  ? isLight ? '#ecfdf5' : 'rgba(16, 185, 129, 0.2)'
                  : isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.1)',
                color: copied
                  ? isLight ? '#047857' : '#6ee7b7'
                  : isLight ? '#0f172a' : '#f8fafc',
              }}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer hover:opacity-90"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Bottom: Download QR Code */}
        {downloadError && (
          <p role="alert" className="text-xs text-rose-500 w-full text-center">
            {downloadError}
          </p>
        )}
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-slate-950 bg-gradient-to-r from-[#dfb96c] to-[#c79a40] hover:from-[#e8c57b] hover:to-[#d8a84a] shadow-md active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          <span>{downloading ? 'Downloading...' : 'Download QR Code'}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 w-full flex-1 overflow-hidden flex flex-col md:items-center md:justify-center animate-in fade-in duration-200">
      <div
        style={{
          backgroundColor: isLight ? '#ffffff' : '#0b1426',
          borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.14)',
        }}
        className="w-full flex-1 md:flex-initial max-h-full rounded-2xl sm:rounded-3xl border p-5 sm:p-6 lg:p-8 shadow-xl transition-all overflow-hidden flex flex-col justify-between md:justify-center gap-4 sm:gap-6"
      >
        {/* Compact Horizontal Hotel Name Header */}
        <div
          style={{
            borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.12)',
          }}
          className="flex items-center justify-center gap-2.5 sm:gap-3 pb-3.5 sm:pb-4 border-b shrink-0"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <h2
            style={{ color: isLight ? '#0f172a' : '#ffffff' }}
            className="text-lg sm:text-xl lg:text-2xl font-serif font-bold tracking-tight text-center truncate"
          >
            {assignedHotel.hotelName}
          </h2>
        </div>

        {/* QR Code & Controls: fills mobile height cleanly, side-by-side on desktop */}
        <div className="flex-1 md:flex-initial flex flex-col md:grid md:grid-cols-[auto_1fr] justify-between md:items-center gap-5 sm:gap-8 max-w-5xl w-full mx-auto min-h-0">
          {/* QR Code */}
          <div className="flex-1 md:flex-initial flex items-center justify-center min-h-0">
            <div
              style={{
                backgroundColor: '#ffffff',
                borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.18)',
              }}
              className="p-4 sm:p-5 lg:p-6 rounded-2xl border flex items-center justify-center shadow-sm"
            >
              <div className="w-[min(72vw,300px)] h-[min(72vw,300px)] md:w-[232px] md:h-[232px] flex items-center justify-center [&>*]:!w-full [&>*]:!h-full">
                <HotelQrImage
                  hotelId={assignedHotel.hotelId}
                  destinationUrl={destinationUrl}
                  size={232}
                  showBadge={false}
                />
              </div>
            </div>
          </div>

          {/* Test Link & Download Column */}
          <div className="w-full min-w-0 space-y-3 sm:space-y-4 shrink-0">
            <div
              style={{
                backgroundColor: isLight ? '#f8fafc' : '#0f172a',
                borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.16)',
                color: isLight ? '#1e293b' : '#f1f5f9',
              }}
              className="px-3.5 py-2.5 rounded-xl border font-mono text-xs sm:text-sm flex items-center justify-between gap-2.5"
            >
              <span className="truncate select-all font-medium">{destinationUrl}</span>
              <a
                href={destinationUrl || `/${assignedHotel.hotelId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-500 hover:text-amber-400 shrink-0 flex items-center gap-1 text-xs sm:text-sm font-sans font-semibold whitespace-nowrap"
                title="Test Scan in new tab"
              >
                <span>Test Link</span>
                <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </a>
            </div>

            {downloadError && <p role="alert" className="text-xs sm:text-sm text-rose-500">{downloadError}</p>}
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-semibold text-xs sm:text-sm text-slate-950 bg-gradient-to-r from-[#dfb96c] to-[#c79a40] hover:from-[#e8c57b] hover:to-[#d8a84a] shadow-lg shadow-amber-900/20 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'Downloading...' : 'Download QR Code'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
