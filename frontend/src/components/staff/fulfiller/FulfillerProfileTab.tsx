'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Clock,
  HeartPulse,
  UserCheck,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { FULFILLER_PROFILES, type FulfillerProfile } from './fulfillerProfiles';
import { cn } from '@/lib/utils';
import { useFulfillerI18n } from './fulfillerI18n';

const EMERGENCY_REASONS = [
  'Medical emergency / sudden illness',
  'Family emergency requiring departure',
  'Severe physical fatigue / safety concern',
  'Extended shift relief / handover needed',
];


function FulfillerModalPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
    setTarget(document.getElementById('fulfiller-phone-shell') || (typeof document !== 'undefined' ? document.body : null));
  }, []);

  if (!mounted || !target) return null;
  return createPortal(children, target);
}

interface FulfillerProfileTabProps {
  profile?: FulfillerProfile;
}

export function FulfillerProfileTab({ profile }: FulfillerProfileTabProps) {
  const { tr, trPhrase } = useFulfillerI18n();
  const activeProfile = profile || FULFILLER_PROFILES.housekeeping;
  const {
    state,
    requestEmergencyShiftChange,
  } = useDemo();

  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState(EMERGENCY_REASONS[0]);
  const [emergencyNotes, setEmergencyNotes] = useState('');

  const isLight = state.theme === 'light';
  const shiftRequest = state.shiftChangeRequest;

  function handleEmergencySubmit() {
    requestEmergencyShiftChange(emergencyReason, emergencyNotes);
    setEmergencyModalOpen(false);
    setEmergencyNotes('');
  }

  return (
    <div className={cn('flex flex-col gap-4 pb-6 sm:pb-8 text-xs', isLight ? 'text-[#353229]' : 'text-white')}>
      {/* Profile Card */}
      <div
        className={cn(
          'rounded-3xl border p-5 transition-colors',
          isLight
            ? 'border-[#e7e2d7] bg-[#ffffff] shadow-[0_4px_18px_rgba(53,50,41,0.04)]'
            : 'border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] shadow-lg',
        )}
      >
        <div className="flex items-center gap-4">
          <div className={cn('grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br font-display text-lg font-bold text-ink-950 shadow-md', activeProfile.colorGradient)}>
            {activeProfile.avatarInitials}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className={cn('text-base font-bold', isLight ? 'text-[#353229]' : 'text-white')}>{activeProfile.employeeName}</h2>
              <span
                className={cn(
                  'rounded-md px-2 py-0.5 text-[10px] font-bold font-mono border',
                  isLight
                    ? 'border-[#e7e2d7] bg-[#f6f3ec] text-[#353229]'
                    : 'bg-white/15 text-white border-transparent',
                )}
              >
                {activeProfile.employeeId}
              </span>
            </div>
            <p className={cn('text-xs mt-0.5 font-medium', isLight ? 'text-[#686252]' : 'text-mist-200')}>{trPhrase(activeProfile.roleTitle)}</p>
            <p className={cn('text-[11px]', isLight ? 'text-[#8c8472]' : 'text-mist-400')}>{trPhrase(activeProfile.zone)}</p>
          </div>
        </div>

        {/* Assigned Work Callout */}
        <div
          className={cn(
            'mt-3.5 rounded-2xl border p-3 text-xs space-y-1.5 transition-colors',
            isLight
              ? 'border-[#e7e2d7] bg-[#fbfaf7]'
              : 'border-emerald-400/20 bg-emerald-400/[0.04]',
          )}
        >
          <div className="flex items-center justify-between">
            <span
              className={cn(
                'text-[10px] font-bold uppercase tracking-wider',
                isLight ? 'text-[#353229]' : 'text-emerald-300',
              )}
            >
              {tr('documentedAssignedWork')}
            </span>
            <span className={cn('text-[10px]', isLight ? 'text-[#8c8472]' : 'text-mist-400')}>{trPhrase(activeProfile.departmentName)}</span>
          </div>
          <p className={cn('text-xs font-semibold', isLight ? 'text-[#353229]' : 'text-white')}>{trPhrase(activeProfile.assignedWork)}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {activeProfile.assignedWorkTags.map((tag) => (
              <span
                key={tag}
                className={cn(
                  'rounded-md px-2 py-0.5 text-[10px] border',
                  isLight
                    ? 'border-[#e7e2d7] bg-[#f6f3ec] text-[#353229]'
                    : 'bg-white/10 text-mist-200 border-transparent',
                )}
              >
                {trPhrase(tag)}
              </span>
            ))}
          </div>
        </div>

        {/* Supervisor & Shift Details */}
        <div
          className={cn(
            'mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-xs',
            isLight ? 'border-[#e7e2d7]' : 'border-white/10',
          )}
        >
          <div
            className={cn(
              'rounded-xl border p-2.5 transition-colors',
              isLight ? 'border-[#e7e2d7] bg-[#fbfaf7]' : 'border-white/5 bg-white/[0.02]',
            )}
          >
            <span className={cn('text-[10px] flex items-center gap-1', isLight ? 'text-[#8c8472]' : 'text-mist-400')}>
              <UserCheck className={cn('h-3 w-3', isLight ? 'text-[#353229]' : 'text-emerald-400')} /> {tr('departmentSupervisor')}
            </span>
            <p className={cn('mt-1 font-semibold', isLight ? 'text-[#353229]' : 'text-white')}>{activeProfile.supervisorName}</p>
            <p className={cn('text-[10px]', isLight ? 'text-[#8c8472]' : 'text-mist-400')}>{activeProfile.supervisorCode} · {trPhrase(activeProfile.departmentName)}</p>
          </div>

          <div
            className={cn(
              'rounded-xl border p-2.5 transition-colors',
              isLight ? 'border-[#e7e2d7] bg-[#fbfaf7]' : 'border-white/5 bg-white/[0.02]',
            )}
          >
            <span className={cn('text-[10px] flex items-center gap-1', isLight ? 'text-[#8c8472]' : 'text-mist-400')}>
              <Clock className={cn('h-3 w-3', isLight ? 'text-[#353229]' : 'text-sky-400')} /> {tr('currentShift')}
            </span>
            <p className={cn('mt-1 font-semibold', isLight ? 'text-[#353229]' : 'text-white')}>{tr('dayShiftWindow')}</p>
            <p className={cn('text-[10px]', isLight ? 'text-[#8c8472]' : 'text-mist-400')}>{tr('activeDutyWindow')}</p>
          </div>
        </div>
      </div>

      {/* Emergency Shift Handover / Relief */}
      <div
        className={cn(
          'rounded-3xl border p-4 sm:p-5 transition-colors',
          isLight
            ? 'border-[#e7e2d7] bg-[#ffffff] shadow-[0_4px_18px_rgba(53,50,41,0.04)]'
            : 'border-amber-400/20 bg-amber-400/[0.04]',
        )}
      >
        <div className="flex items-center gap-2">
          <HeartPulse className={cn('h-4 w-4', isLight ? 'text-[#353229]' : 'text-amber-400')} />
          <h3 className={cn('text-xs font-bold', isLight ? 'text-[#353229]' : 'text-white')}>{tr('emergencyShiftRelief')}</h3>
        </div>
        <p className={cn('mt-1 text-[11px] leading-relaxed', isLight ? 'text-[#686252]' : 'text-mist-300')}>
          {tr('emergencyShiftReliefDesc')}
        </p>

        {shiftRequest ? (
          <div
            className={cn(
              'mt-3 rounded-xl border p-3 text-xs',
              isLight
                ? 'border-[#e7e2d7] bg-[#fbfaf7]'
                : 'border-amber-400/30 bg-amber-400/10',
            )}
          >
            <div className="flex items-center justify-between">
              <span className={cn('font-semibold', isLight ? 'text-[#353229]' : 'text-amber-200')}>{tr('reliefRequestLogged')}</span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase border',
                  isLight
                    ? 'border-[#e7e2d7] bg-[#f6f3ec] text-[#353229]'
                    : 'bg-amber-400/20 text-amber-300 border-amber-400/30',
                )}
              >
                {trPhrase(shiftRequest.status)}
              </span>
            </div>
            <p className={cn('mt-1 text-[11px]', isLight ? 'text-[#686252]' : 'text-mist-300')}>{tr('reasonLabel')} {trPhrase(shiftRequest.reason)}</p>
            <p className={cn('text-[10px] mt-0.5', isLight ? 'text-[#8c8472]' : 'text-mist-400')}>{tr('submittedAtTime', { time: shiftRequest.requestedAt })}</p>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEmergencyModalOpen(true)}
            className={cn(
              'mt-3 w-full rounded-xl border py-2 px-3 text-xs font-semibold transition-colors cursor-pointer',
              isLight
                ? 'border-[#b7b09e] bg-[#ffffff] text-[#353229] hover:bg-[#f6f3ec]'
                : 'border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20',
            )}
          >
            {tr('requestEmergencyHandover')}
          </button>
        )}
      </div>

      {/* Emergency Shift Relief Modal */}
      {emergencyModalOpen && (
        <FulfillerModalPortal>
          <div className="absolute inset-0 z-50 flex items-center justify-center p-3 bg-black/85 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className={cn(
              'w-full max-w-md rounded-3xl border p-5 shadow-2xl',
              isLight
                ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229]'
                : 'border-amber-400/30 bg-ink-900 text-white',
            )}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className={cn('h-5 w-5', isLight ? 'text-[#353229]' : 'text-amber-400')} />
              <h3 className={cn('font-bold text-base', isLight ? 'text-[#353229]' : 'text-white')}>{tr('emergencyModalTitle')}</h3>
            </div>
            <p className={cn('mt-1 text-xs', isLight ? 'text-[#686252]' : 'text-mist-300')}>
              {tr('emergencyModalDescPrefix')} <strong>Marcus Vance</strong> {tr('emergencyModalDescSuffix')}
            </p>

            <div className="mt-3 space-y-2">
              <p className={cn('text-[11px] font-semibold', isLight ? 'text-[#353229]' : 'text-mist-300')}>{tr('reasonLabel')}</p>
              {EMERGENCY_REASONS.map((r) => (
                <label
                  key={r}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer transition-colors',
                    emergencyReason === r
                      ? isLight
                        ? 'border-[#353229] bg-[#f6f3ec] text-[#353229] font-bold'
                        : 'border-amber-400/50 bg-amber-400/10 text-white'
                      : isLight
                        ? 'border-[#e7e2d7] bg-[#ffffff] text-[#686252] hover:bg-[#f6f3ec]'
                        : 'border-white/10 bg-white/[0.03] text-mist-300 hover:text-white',
                  )}
                >
                  <input
                    type="radio"
                    name="emerg"
                    checked={emergencyReason === r}
                    onChange={() => setEmergencyReason(r)}
                    className={isLight ? 'accent-[#353229]' : 'accent-amber-400'}
                  />
                  <span>{trPhrase(r)}</span>
                </label>
              ))}

              <p className={cn('text-[11px] font-semibold mt-2', isLight ? 'text-[#353229]' : 'text-mist-300')}>{tr('additionalNotesOptional')}</p>
              <textarea
                value={emergencyNotes}
                onChange={(e) => setEmergencyNotes(e.target.value)}
                placeholder={tr('emergencyNotesPlaceholder')}
                rows={2}
                className={cn(
                  'w-full rounded-xl border p-2.5 text-xs focus:outline-none',
                  isLight
                    ? 'border-[#e7e2d7] bg-[#fbfaf7] text-[#353229] placeholder-[#8c8472] focus:border-[#353229]'
                    : 'border-white/10 bg-white/[0.04] text-white placeholder-mist-500 focus:border-amber-400',
                )}
              />
            </div>

            <div
              className={cn(
                'mt-5 flex items-center justify-end gap-2 border-t pt-3',
                isLight ? 'border-[#e7e2d7]' : 'border-white/10',
              )}
            >
              <button
                type="button"
                onClick={() => setEmergencyModalOpen(false)}
                className={cn(
                  'rounded-xl border px-3 py-1.5 text-xs cursor-pointer',
                  isLight
                    ? 'border-[#e7e2d7] text-[#686252] hover:bg-[#f6f3ec]'
                    : 'border-white/10 text-mist-300 hover:text-white',
                )}
              >
                {tr('cancel')}
              </button>
              <button
                type="button"
                onClick={handleEmergencySubmit}
                className={cn(
                  'rounded-xl px-4 py-1.5 text-xs font-bold transition-all shadow-md cursor-pointer',
                  isLight
                    ? 'bg-[#353229] text-[#ffffff] hover:bg-[#484438]'
                    : 'bg-amber-400 text-ink-950 shadow-amber-400/30 hover:bg-amber-300',
                )}
              >
                {tr('submitReliefRequest')}
              </button>
            </div>
          </div>
          </div>
        </FulfillerModalPortal>
      )}
    </div>
  );
}
