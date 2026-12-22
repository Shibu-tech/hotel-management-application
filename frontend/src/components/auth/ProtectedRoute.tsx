'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ApiError, type BackendRole } from '@/lib/authApi';
import { useAuth } from '@/lib/authContext';
import { ThemeToggle } from '@/components/shared/ThemeToggle';

function PasswordField({
  id,
  label,
  visibilityLabel,
  value,
  onChange,
  autoComplete,
  minLength,
}: {
  id: string;
  label: string;
  visibilityLabel: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-mist-200">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-xl border border-ink-700 bg-ink-850 py-3 pl-3.5 pr-12 text-sm text-white outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/25"
        />
        <button
          type="button"
          aria-label={`${visible ? 'Hide' : 'Show'} ${visibilityLabel}`}
          aria-controls={id}
          onClick={() => setVisible((previous) => !previous)}
          className="absolute inset-y-0 right-1.5 my-auto grid h-9 w-9 place-items-center rounded-lg text-mist-400 transition hover:bg-ink-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles: BackendRole[];
  requiredHotelSlug?: string;
}

export function ProtectedRoute({
  children,
  allowedRoles,
  requiredHotelSlug,
}: ProtectedRouteProps) {
  const router = useRouter();
  const { user, loading, logout, changePassword, revalidateSession } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSubmitting, setPwSubmitting] = useState(false);

  // Re-verify active session with backend whenever entering a protected route
  useEffect(() => {
    if (!loading && user) {
      void revalidateSession();
    }
  }, [loading, revalidateSession]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#040810] text-slate-200 p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <RefreshCw className="w-7 h-7 animate-spin text-amber-400" />
          <p className="text-sm font-medium text-slate-300">Verifying authenticated session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#040810] text-slate-200 p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Lock className="w-7 h-7 text-amber-400" />
          <p className="text-sm text-slate-300">Redirecting to portal login...</p>
        </div>
      </div>
    );
  }

  const roleAllowed = allowedRoles.includes(user.role);
  const tenantAllowed =
    !requiredHotelSlug ||
    user.role === 'ADMIN' ||
    (user.hotelSlug !== null &&
      user.hotelSlug !== undefined &&
      user.hotelSlug.toLowerCase() === requiredHotelSlug.toLowerCase());

  if (!roleAllowed || !tenantAllowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#040810] text-slate-100 p-6">
        <div className="max-w-md w-full rounded-3xl border border-rose-500/30 bg-[#0b1326] p-8 text-center shadow-2xl space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-serif font-bold text-white">Access Denied</h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-2">
              {!tenantAllowed
                ? 'You are not authorized to access another hotel property.'
                : 'Your role does not have permission to view this dashboard.'}
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-xs text-slate-300 space-y-1">
            <div>
              Signed in as: <strong className="text-white">{user.email}</strong>
            </div>
            <div>
              Role: <strong className="text-amber-400">{user.role}</strong>
              {user.hotelSlug ? ` · Hotel: ${user.hotelSlug}` : ''}
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
            <Link
              href={user.redirectUrl || '/login'}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Go to My Dashboard</span>
            </Link>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace('/login');
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Forced password change gate on first login or after password reset
  if (user.mustChangePassword) {
    const handleForcedChange = async (e: React.FormEvent) => {
      e.preventDefault();
      setPwError(null);
      if (newPassword.length < 8) {
        setPwError('New password must be at least 8 characters long.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setPwError('New password and confirmation do not match.');
        return;
      }
      setPwSubmitting(true);
      try {
        await changePassword(currentPassword, newPassword);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } catch (err: unknown) {
        setPwError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to change password.');
      } finally {
        setPwSubmitting(false);
      }
    };

    return (
      <div className="relative flex min-h-dvh items-center justify-center bg-ink-950 px-4 pb-6 pt-20 text-mist-100 sm:p-6">
        <ThemeToggle className="absolute right-4 top-4 rounded-xl border border-ink-700 bg-ink-900 text-mist-200 sm:right-6 sm:top-6" />
        <div className="w-full max-w-md space-y-5 rounded-3xl border border-ink-700 bg-ink-900 p-5 shadow-xl sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/15 text-amber-500">
              <KeyRound className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-serif text-lg font-bold text-white sm:text-xl">Password Change Required</h1>
            </div>
          </div>

          {pwError && (
            <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-500">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{pwError}</span>
            </div>
          )}

          <form onSubmit={handleForcedChange} className="space-y-4">
            <PasswordField
              id="forcedCurrentPw"
              label="Current / Temporary Password"
              visibilityLabel="current password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={setCurrentPassword}
            />
            <PasswordField
              id="forcedNewPw"
              label="New Password (min 8 characters)"
              visibilityLabel="new password"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={setNewPassword}
            />
            <PasswordField
              id="forcedConfirmPw"
              label="Confirm New Password"
              visibilityLabel="password confirmation"
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={setConfirmPassword}
            />

            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  router.replace('/login');
                }}
                className="cursor-pointer rounded-xl border border-ink-700 bg-ink-850 px-4 py-3 text-sm font-semibold text-mist-200 transition hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                Sign Out
              </button>
              <button
                type="submit"
                disabled={pwSubmitting}
                className="cursor-pointer flex-1 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-3 text-sm font-bold text-slate-950 transition hover:from-amber-400 hover:to-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50"
              >
                {pwSubmitting ? 'Updating...' : 'Update Password & Continue'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
