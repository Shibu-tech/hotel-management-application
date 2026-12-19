'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  AlertCircle,
  ShieldAlert,
  ArrowLeft,
  RefreshCw,
  Home,
} from 'lucide-react';
import { GuestQrLoginView } from '@/components/login/GuestQrLoginView';
import type { LockedHotelInfo } from '@/components/login/PortalLoginView';
import { getApiBaseUrl } from '@/lib/authApi';
import { fetchGuestSession } from '@/lib/guestAuthApi';

export default function HotelGuestScanPage() {
  const params = useParams();
  const router = useRouter();
  const rawHotelId = params?.hotelId as string;

  const [loading, setLoading] = useState(true);
  const [errorType, setErrorType] = useState<'invalid_id' | 'not_found' | 'inactive' | 'network' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [hotel, setHotel] = useState<LockedHotelInfo | null>(null);
  const [roomNumber, setRoomNumber] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!rawHotelId) return;

    // 1. Validate ID format (must be a positive integer)
    const parsedId = Number(rawHotelId);
    if (isNaN(parsedId) || !Number.isInteger(parsedId) || parsedId <= 0) {
      setErrorType('invalid_id');
      setErrorMessage(`The scanned hotel identifier "${rawHotelId}" is invalid. Expected a positive numeric hotel ID.`);
      setLoading(false);
      return;
    }

    // 2. Call backend to verify hotel exists and is active
    let isMounted = true;
    const verifyHotel = async () => {
      setLoading(true);
      setErrorType(null);
      let redirecting = false;

      try {
        const scannedRoom = new URLSearchParams(window.location.search).get('room')?.trim() || '';
        if (isMounted) setRoomNumber(scannedRoom);

        // Read short-lived cache to avoid hammering /public on rapid reloads/redirects (prevents HTTP 429)
        const cacheKey = `guest_hotel_public:${parsedId}`;
        let data: LockedHotelInfo | null = null;
        try {
          const cachedRaw = window.sessionStorage.getItem(cacheKey);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as { at: number; hotel: LockedHotelInfo };
            if (cached?.hotel && Date.now() - cached.at < 5 * 60 * 1000 && retryCount === 0) {
              data = cached.hotel;
            }
          }
        } catch {
          // ignore storage errors
        }

        if (!data) {
          let res: Response | null = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            res = await fetch(`${getApiBaseUrl()}/hotels/${parsedId}/public`, {
              headers: { Accept: 'application/json' },
            });
            if (res.status !== 429 && res.status !== 502 && res.status !== 503) {
              break;
            }
            if (attempt < 2) {
              const retryAfterHeader = Number(res.headers.get('Retry-After'));
              const delayMs =
                Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
                  ? Math.min(retryAfterHeader * 1000, 4000)
                  : (attempt + 1) * 1200;
              await new Promise((resolve) => window.setTimeout(resolve, delayMs));
            }
          }

          if (!res) {
            if (isMounted) {
              setErrorType('network');
              setErrorMessage('Could not connect to the hotel verification service. Please try again.');
            }
            return;
          }

          if (res.status === 404) {
            if (isMounted) {
              setErrorType('not_found');
              setErrorMessage(`Hotel ID #${parsedId} was not found in our directory. Please confirm the QR code with hotel staff.`);
            }
            return;
          }

          if (res.status === 429) {
            if (isMounted) {
              setErrorType('network');
              setErrorMessage('Too many requests right now. Please wait a few seconds and tap Retry to open the Guest Portal Login.');
            }
            return;
          }

          if (!res.ok) {
            if (isMounted) {
              setErrorType('network');
              setErrorMessage(`Unable to verify hotel property (Server responded with HTTP ${res.status}).`);
            }
            return;
          }

          data = (await res.json()) as LockedHotelInfo;
          try {
            window.sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), hotel: data }));
          } catch {
            // ignore storage errors
          }
        }

        if (isMounted) {
          // 3. Check if hotel is active
          if (!data.active) {
            setHotel(data);
            setErrorType('inactive');
            setErrorMessage(`The hotel property "${data.name}" (ID #${data.id}) is currently suspended or inactive.`);
            return;
          }

          // Verified & Active
          setHotel(data);
          setErrorType(null);
          const sessionResult = await fetchGuestSession();
          if (
            isMounted &&
            sessionResult.status === 'active' &&
            sessionResult.session.hotelId === data.id &&
            (!scannedRoom || sessionResult.session.roomNumber === scannedRoom)
          ) {
            redirecting = true;
            router.replace(sessionResult.session.redirectUrl);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setErrorType('network');
          setErrorMessage('Could not connect to the hotel backend verification service. Please verify your connection.');
        }
      } finally {
        if (isMounted && !redirecting) {
          setLoading(false);
        }
      }
    };

    verifyHotel();

    return () => {
      isMounted = false;
    };
  }, [rawHotelId, router, retryCount]);

  // Loading Screen
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#040810] text-slate-100">
        <div className="max-w-md w-full text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 animate-pulse">
            <Building2 className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-serif font-bold text-amber-100">
            Verifying Hotel Property...
          </h2>
          <p className="text-xs text-slate-400">
            Validating Hotel ID #{rawHotelId} with Neon database records.
          </p>
          <div className="flex items-center justify-center gap-2 text-xs text-amber-500">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Connecting to verified guest portal</span>
          </div>
        </div>
      </div>
    );
  }

  // Error States (Invalid ID, 404 Not Found, Inactive Hotel, Network failure)
  if (errorType) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#040810] text-slate-100">
        <div className="max-w-lg w-full rounded-3xl p-8 border border-white/10 bg-[#091122]/90 shadow-2xl backdrop-blur-md text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center border shadow-lg">
            {errorType === 'inactive' ? (
              <div className="w-full h-full rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
            ) : (
              <div className="w-full h-full rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
                <AlertCircle className="w-8 h-8" />
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 mb-1">
              QR Verification Notice
            </div>
            <h1 className="text-2xl font-serif font-bold text-white">
              {errorType === 'inactive'
                ? 'Hotel Property Inactive'
                : errorType === 'not_found'
                ? 'Hotel Not Found'
                : errorType === 'invalid_id'
                ? 'Invalid Hotel Code'
                : 'Connection Error'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">
              {errorMessage}
            </p>
          </div>

          {hotel && (
            <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-left text-xs space-y-1">
              <div className="text-slate-400">Property: <strong className="text-white">{hotel.name}</strong></div>
              <div className="text-slate-400">Hotel ID: <strong className="font-mono text-amber-400">#{hotel.id}</strong></div>
              <div className="text-slate-400">Status: <span className="text-rose-400 font-semibold">Suspended</span></div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-medium text-xs sm:text-sm bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 hover:from-amber-400 hover:to-amber-500 transition-all cursor-pointer shadow-md shadow-amber-900/20"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry Guest Portal Login</span>
            </button>

            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-medium text-xs sm:text-sm bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition-all cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Back to Home</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Valid & Active Hotel: render minimal passwordless Guest QR login portal
  return <GuestQrLoginView hotel={hotel!} roomNumber={roomNumber || undefined} />;
}
