'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Check, Copy, Download, Monitor, ShieldCheck, Clock } from 'lucide-react';
import { getDesktopReleaseInfo } from '@/lib/desktopRelease';

export function DesktopDownloadSection() {
  const release = getDesktopReleaseInfo();
  const [copiedHash, setCopiedHash] = useState(false);

  const handleCopySha = async () => {
    if (!release.sha256 || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(release.sha256);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 2000);
    } catch {
      // Clipboard blocked or unavailable
    }
  };

  return (
    <section
      id="desktop-app"
      aria-labelledby="desktop-download-heading"
      className="mx-auto w-full max-w-[94rem] px-4 py-12 sm:px-6 sm:py-16 lg:px-9 lg:py-20"
    >
      <div className="relative overflow-hidden rounded-3xl border border-amber-500/25 dark:border-amber-300/20 bg-white/90 dark:bg-ink-900/80 shadow-xl shadow-slate-900/5 dark:shadow-black/30 backdrop-blur-xl transition-colors">
        {/* Subtle luxury ambient glow matching the existing navbar palette */}
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-400/15 dark:bg-amber-300/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-amber-500/10 dark:bg-amber-400/5 blur-3xl"
        />

        <div className="relative grid grid-cols-1 items-center gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-14">
          {/* Brand + Copy */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 dark:border-amber-300/25 bg-amber-500/10 dark:bg-amber-300/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-800 dark:text-amber-200">
              <Monitor className="h-3.5 w-3.5" aria-hidden />
              <span>Desktop Application</span>
            </div>

            <div className="flex items-center gap-4">
              <Image
                src="/icon.svg"
                alt="HelloReception icon"
                width={56}
                height={56}
                unoptimized
                className="h-14 w-14 shrink-0 rounded-2xl shadow-md ring-1 ring-amber-500/20"
              />
              <div>
                <h2
                  id="desktop-download-heading"
                  className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl"
                >
                  HelloReception
                </h2>
                {release.version ? (
                  <p className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-200/80">
                    Version {release.version}
                  </p>
                ) : null}
              </div>
            </div>

            <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-mist-300 sm:text-lg">
              Download our desktop application for a better experience.
            </p>

            {/* Primary Download Action */}
            <div className="flex flex-col items-start gap-3 pt-1 sm:flex-row sm:items-center">
              {release.isPublished && release.downloadUrl ? (
                <a
                  href={release.downloadUrl}
                  download="HelloReception-Setup.exe"
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-600/20 transition hover:from-amber-400 hover:to-amber-500 active:scale-[0.99] sm:w-auto"
                >
                  <Download className="h-4 w-4" aria-hidden />
                  <span>Download HelloReception</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2.5 rounded-2xl border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 px-6 py-3.5 text-sm font-semibold text-slate-500 dark:text-mist-400 sm:w-auto"
                >
                  <Clock className="h-4 w-4" aria-hidden />
                  <span>Download HelloReception</span>
                </button>
              )}

              {!release.isPublished ? (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-200/80">
                  Coming soon — installer will be available after the first verified release.
                </span>
              ) : null}
            </div>
          </div>

          {/* Installer Specifications Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-slate-50/90 dark:bg-ink-950/70 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 pb-3">
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-mist-400">
                  Installer Details
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${release.isPublished
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-200 border border-amber-500/25'
                    }`}
                >
                  {release.isPublished ? 'Available' : 'Coming Soon'}
                </span>
              </div>

              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-mist-400">Platform</dt>
                  <dd className="text-right font-semibold text-slate-900 dark:text-white">
                    {release.platform}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-mist-400">Installer Format</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                    {release.format} (NSIS)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-mist-400">File Size</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {release.sizeMb ? `${release.sizeMb} MB` : 'Available on release'}
                  </dd>
                </div>
              </dl>

              {release.sha256 ? (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-ink-900 p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-mist-300">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                      <span>SHA-256 Checksum</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopySha()}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                    >
                      {copiedHash ? (
                        <>
                          <Check className="h-3 w-3" aria-hidden />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="break-all font-mono text-[11px] text-slate-600 dark:text-mist-400">
                    {release.sha256}
                  </p>
                </div>
              ) : null}

              <p className="pt-1 text-xs leading-relaxed text-slate-500 dark:text-mist-400">
                Includes native Windows notifications, system tray support, single-instance focus, and signed in-app updates.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
