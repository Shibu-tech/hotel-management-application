'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  QrCode,
  Download,
  Building2,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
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

export function GeneralManagerQrTab() {
  const { state } = useDemo();
  const { user } = useAuth();
  const isLight = state.theme === 'light';

  const [loading, setLoading] = useState(true);
  const [downloadError, setDownloadError] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [assignedHotel, setAssignedHotel] = useState<GmAssignedHotel | null>(null);
  const [destinationUrl, setDestinationUrl] = useState<string>('');
  const [roomNumber, setRoomNumber] = useState('');
  const [downloading, setDownloading] = useState(false);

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
    fetchHotelQrDestinationUrl(assignedHotel.hotelId, roomNumber)
      .then((url) => {
        if (active) setDestinationUrl(url);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to build the room QR URL.');
      });
    return () => {
      active = false;
    };
  }, [assignedHotel, roomNumber]);

  const handleDownload = async () => {
    if (!assignedHotel) return;
    setDownloadError('');
    setDownloading(true);
    try {
      await downloadHotelQrCode(assignedHotel.hotelId, destinationUrl, roomNumber);
    } catch (err: unknown) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 animate-pulse">
          <QrCode className="w-7 h-7" />
        </div>
        <h3 className={`text-base font-semibold ${isLight ? 'text-slate-800' : 'text-white'}`}>
          Generating Property QR Code...
        </h3>
        <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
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

  return (
    <div className="w-full py-1 animate-in fade-in duration-200">
      <div
        style={{
          backgroundColor: isLight ? '#ffffff' : '#0b1426',
          borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.14)',
        }}
        className="w-full rounded-3xl border p-5 sm:p-7 shadow-xl transition-all"
      >
        {/* Compact Horizontal Hotel Name Header */}
        <div
          style={{
            borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.12)',
          }}
          className="flex items-center justify-center gap-3 pb-4 border-b"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <h2
            style={{ color: isLight ? '#0f172a' : '#ffffff' }}
            className="text-lg sm:text-xl lg:text-2xl font-serif font-bold tracking-tight text-center"
          >
            {assignedHotel.hotelName}
          </h2>
        </div>

        {/* Side-by-side QR & Controls Ratio: broad QR framing while fitting single viewport without scrolling */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 sm:gap-8 items-center max-w-5xl mx-auto">
          {/* QR Code */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.18)',
            }}
            className="p-5 sm:p-6 min-w-[272px] sm:min-w-[292px] rounded-2xl border flex flex-col items-center justify-center mx-auto md:mx-0 shrink-0 shadow-sm"
          >
            <HotelQrImage
              hotelId={assignedHotel.hotelId}
              destinationUrl={destinationUrl}
              size={232}
              showBadge={false}
            />
          </div>

          {/* Room Binding (optional), Test Link & Download Column */}
          <div className="w-full min-w-0 space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="guest-qr-room"
                style={{ color: isLight ? '#475569' : '#94a3b8' }}
                className="block text-[11px] font-semibold uppercase tracking-wider"
              >
                Room number (optional)
              </label>
              <input
                id="guest-qr-room"
                value={roomNumber}
                onChange={(event) => setRoomNumber(event.target.value)}
                placeholder="Leave blank for a hotel-wide QR code"
                maxLength={40}
                style={{
                  backgroundColor: isLight ? '#f8fafc' : '#0f172a',
                  borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.16)',
                  color: isLight ? '#1e293b' : '#f1f5f9',
                }}
                className="w-full px-3.5 py-2 rounded-xl border text-xs sm:text-sm outline-none"
              />
            </div>

            <div
              style={{
                backgroundColor: isLight ? '#f8fafc' : '#0f172a',
                borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.16)',
                color: isLight ? '#1e293b' : '#f1f5f9',
              }}
              className="px-3.5 py-2.5 rounded-xl border font-mono text-xs sm:text-sm flex items-center justify-between gap-3"
            >
              <span className="truncate select-all font-medium">{destinationUrl}</span>
              <a
                href={destinationUrl || `/${assignedHotel.hotelId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-500 hover:text-amber-400 shrink-0 flex items-center gap-1.5 text-xs sm:text-sm font-sans font-semibold"
                title="Test Scan in new tab"
              >
                <span>Test Link</span>
                <ExternalLink className="w-4 h-4" />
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
