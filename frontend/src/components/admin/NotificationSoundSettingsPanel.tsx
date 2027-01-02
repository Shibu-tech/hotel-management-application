'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Music,
  Play,
  RotateCcw,
  Save,
  Upload,
  Volume2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  BUILT_IN_NOTIFICATION_SOUNDS,
  adminFetchHotelNotificationSound,
  adminResetHotelNotificationSound,
  adminSaveHotelNotificationSound,
  adminUploadHotelCustomSound,
  resolveNotificationAudioUrl,
  validateCustomAudioFile,
  type HotelNotificationSoundDto,
} from '@/lib/notificationSoundApi';
import { playAlarmTone, playConfiguredNotificationSound, unlockAlarmAudio } from '@/lib/alarmTone';

export interface NotificationSoundHotelOption {
  id: number;
  name: string;
  slug: string;
}

export function NotificationSoundSettingsPanel({
  hotels,
  isLight,
  onNotify,
}: {
  hotels: NotificationSoundHotelOption[];
  isLight: boolean;
  onNotify?: (msg: string) => void;
}) {
  const [selectedHotelId, setSelectedHotelId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [savedConfig, setSavedConfig] = useState<HotelNotificationSoundDto | null>(null);
  const [selectedSoundId, setSelectedSoundId] = useState<string>('chime');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (hotels.length === 0) {
      setSelectedHotelId(null);
      return;
    }
    setSelectedHotelId((prev) =>
      prev && hotels.some((h) => h.id === prev) ? prev : hotels[0].id,
    );
  }, [hotels]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) {
        URL.revokeObjectURL(pendingPreviewUrl);
      }
    };
  }, [pendingPreviewUrl]);

  const loadHotelSound = useCallback(async (hotelId: number) => {
    setLoading(true);
    setError(null);
    setStatusMessage(null);
    try {
      const cfg = await adminFetchHotelNotificationSound(hotelId);
      setSavedConfig(cfg);
      setSelectedSoundId(cfg.soundId || 'chime');
      setPendingFile(null);
      setPendingPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load hotel sound settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedHotelId != null) {
      void loadHotelSound(selectedHotelId);
    }
  }, [selectedHotelId, loadHotelSound]);

  const handlePreviewBuiltIn = (soundId: string) => {
    unlockAlarmAudio();
    playAlarmTone(soundId);
  };

  const handleTestSelected = async () => {
    unlockAlarmAudio();
    setError(null);
    if (selectedSoundId === 'custom') {
      const url = pendingPreviewUrl || resolveNotificationAudioUrl(savedConfig?.customSoundUrl);
      if (!url) {
        setError('Upload a custom MP3 or WAV file first to test it.');
        return;
      }
      const ok = await playConfiguredNotificationSound('custom', url);
      if (!ok) {
        setError('Could not play the selected audio file in this browser.');
      }
      return;
    }
    playAlarmTone(selectedSoundId);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setStatusMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validationError = validateCustomAudioFile(file);
    if (validationError) {
      setError(validationError);
      e.target.value = '';
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPendingPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return objectUrl;
    });
    setPendingFile(file);
    setSelectedSoundId('custom');
    setStatusMessage(`Ready to save custom sound: ${file.name}`);
  };

  const handleSaveSettings = async () => {
    if (selectedHotelId == null) return;
    setError(null);
    setStatusMessage(null);

    if (pendingFile) {
      setUploading(true);
      try {
        const updated = await adminUploadHotelCustomSound(selectedHotelId, pendingFile);
        setSavedConfig(updated);
        setSelectedSoundId(updated.soundId);
        setPendingFile(null);
        setPendingPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        if (fileInputRef.current) fileInputRef.current.value = '';
        const msg = 'Custom notification sound uploaded and saved for this hotel.';
        setStatusMessage(msg);
        onNotify?.(msg);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload custom sound.');
      } finally {
        setUploading(false);
      }
      return;
    }

    setSaving(true);
    try {
      const updated = await adminSaveHotelNotificationSound(selectedHotelId, selectedSoundId);
      setSavedConfig(updated);
      setSelectedSoundId(updated.soundId);
      const msg = 'Notification sound settings saved.';
      setStatusMessage(msg);
      onNotify?.(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save notification sound settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefault = async () => {
    if (selectedHotelId == null) return;
    setError(null);
    setStatusMessage(null);
    setResetting(true);
    try {
      const updated = await adminResetHotelNotificationSound(selectedHotelId);
      setSavedConfig(updated);
      setSelectedSoundId(updated.soundId || 'chime');
      setPendingFile(null);
      setPendingPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      const msg = 'Restored default Concierge Chime notification sound.';
      setStatusMessage(msg);
      onNotify?.(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore default sound.');
    } finally {
      setResetting(false);
    }
  };

  const hasSavedCustom = Boolean(savedConfig?.customSoundUrl);
  const customDisplayName = pendingFile?.name || savedConfig?.customSoundName || null;

  return (
    <section
      aria-labelledby="notification-sound-settings-heading"
      className={`rounded-2xl border p-5 sm:p-6 shadow-xl space-y-5 ${
        isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900' : 'bg-[#0c1426] border-white/10 text-slate-100'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2
            id="notification-sound-settings-heading"
            className="text-base sm:text-lg font-serif font-bold flex items-center gap-2"
          >
            <Bell className={`w-4 h-4 ${isLight ? 'text-amber-600' : 'text-amber-400'}`} />
            <span>Notification Sound Settings</span>
          </h2>
          <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            Configure hotel-isolated desktop and Front Desk alert sounds. Only Platform Admin can modify these settings.
          </p>
        </div>

        {hotels.length > 0 && (
          <div className="flex items-center gap-2">
            <label
              htmlFor="sound-hotel-select"
              className={`text-xs font-semibold ${isLight ? 'text-slate-600' : 'text-slate-400'}`}
            >
              Hotel:
            </label>
            <select
              id="sound-hotel-select"
              value={selectedHotelId ?? ''}
              onChange={(e) => setSelectedHotelId(Number(e.target.value))}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:border-amber-400 ${
                isLight
                  ? 'bg-slate-50 border-slate-200 text-slate-900'
                  : 'bg-[#060c18] border-white/10 text-white'
              }`}
            >
              {hotels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} (/{h.slug})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {hotels.length === 0 ? (
        <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
          Add a hotel property first to configure its notification sound settings.
        </p>
      ) : loading ? (
        <div className={`py-6 flex items-center gap-2 text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
          <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
          <span>Loading hotel sound configuration...</span>
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                isLight
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                isLight
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Built-in sound options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {BUILT_IN_NOTIFICATION_SOUNDS.map((tone) => {
              const isSelected = selectedSoundId === tone.id;
              return (
                <div
                  key={tone.id}
                  onClick={() => setSelectedSoundId(tone.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedSoundId(tone.id);
                    }
                  }}
                  className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                    isSelected
                      ? isLight
                        ? 'border-amber-400 bg-amber-50/70'
                        : 'border-amber-400/60 bg-amber-500/10'
                      : isLight
                        ? 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                        : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                        isSelected
                          ? 'border-amber-500 bg-amber-500 text-slate-950'
                          : isLight
                            ? 'border-slate-300 bg-[#ffffff]'
                            : 'border-white/25 bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold truncate">{tone.label}</div>
                      <div className={`text-[11px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {tone.description}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePreviewBuiltIn(tone.id);
                    }}
                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      isLight
                        ? 'bg-[#ffffff] border-slate-200 text-slate-700 hover:bg-slate-100'
                        : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Play className="w-3 h-3" />
                    <span>Preview</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Custom MP3 / WAV upload row */}
          <div
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              selectedSoundId === 'custom'
                ? isLight
                  ? 'border-amber-400 bg-amber-50/60'
                  : 'border-amber-400/60 bg-amber-500/10'
                : isLight
                  ? 'border-slate-200 bg-slate-50/60'
                  : 'border-white/10 bg-white/[0.02]'
            }`}
          >
            <div className="min-w-0 flex items-center gap-3">
              <button
                type="button"
                disabled={!hasSavedCustom && !pendingFile}
                onClick={() => setSelectedSoundId('custom')}
                aria-label="Select custom uploaded sound"
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  selectedSoundId === 'custom'
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : isLight
                      ? 'border-slate-300 bg-[#ffffff]'
                      : 'border-white/25 bg-transparent'
                }`}
              >
                {selectedSoundId === 'custom' && <Check className="w-3 h-3" />}
              </button>

              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-amber-500" />
                  <span>Custom Notification Sound</span>
                </div>
                <div className={`text-[11px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {customDisplayName
                    ? `Current file: ${customDisplayName}${pendingFile ? ' (unsaved)' : ''}`
                    : 'Supports .mp3 and .wav files up to 2 MB'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,audio/mpeg,audio/wav"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                  isLight
                    ? 'bg-[#ffffff] border-slate-200 text-slate-700 hover:bg-slate-100'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Custom Sound</span>
              </button>

              {(hasSavedCustom || pendingFile) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSoundId('custom');
                    const url =
                      pendingPreviewUrl || resolveNotificationAudioUrl(savedConfig?.customSoundUrl);
                    if (url) void playConfiguredNotificationSound('custom', url);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                    isLight
                      ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <Play className="w-3 h-3" />
                  <span>Preview</span>
                </button>
              )}
            </div>
          </div>

          {/* Action toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleTestSelected()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                isLight
                  ? 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                  : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5 text-amber-500" />
              <span>Play Test Sound</span>
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={resetting || saving || uploading}
                onClick={() => void handleRestoreDefault()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                  isLight
                    ? 'bg-[#ffffff] border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{resetting ? 'Restoring...' : 'Restore Default'}</span>
              </button>

              <button
                type="button"
                disabled={saving || uploading || resetting}
                onClick={() => void handleSaveSettings()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 shadow-md cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{uploading ? 'Uploading & Saving...' : saving ? 'Saving...' : 'Save Settings'}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
