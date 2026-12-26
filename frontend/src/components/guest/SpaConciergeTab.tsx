'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Flower2,
  Compass,
  Palmtree,
  Sparkles,
  Search,
  Clock,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Users,
  Car,
  Plane,
  UtensilsCrossed,
  MapPin,
  Gift,
  Briefcase,
  ShieldCheck,
  X,
  Check,
  ArrowRight,
  Info,
  ChevronRight,
  Heart,
  SlidersHorizontal,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import {
  bookGuestSpaService,
  fetchAuthenticatedGuestSpaCatalog,
  fetchGuestSpaSlotAvailability,
  fetchPublicHotelSpaCatalog,
  fetchPublicSpaSlotAvailability,
  subscribeSpaCatalogUpdates,
  type SpaPricingMode,
  type SpaServiceRecord,
  type SpaSlotAvailabilityResponse,
  type SpaSlotStatus,
} from '@/lib/hotelSpaApi';
import { money } from '@/lib/utils';
import { GuestSheet } from '@/components/guest/guestUi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import type { GuestTabProps } from '@/components/guest/types';
import {
  SPA_TREATMENTS,
  CONCIERGE_SERVICES,
  RECREATION_ACTIVITIES,
  SPA_SLOT_BUFFER_MINS,
  generateSpaTimeSlots,
  type SpaTreatment,
  type ConciergeService,
  type RecreationActivity,
} from './spaConciergeData';

interface LiveSpaTreatment extends SpaTreatment {
  pricingMode?: SpaPricingMode;
  appliedRoomType?: string | null;
  hasCustomRoomPrice?: boolean;
}

function mapServerSpaService(item: SpaServiceRecord): LiveSpaTreatment {
  const effectiveSingle = Number(item.effectivePrice ?? item.uniformPrice) || 0;
  const effectiveCouple = Number(item.effectiveCouplePrice ?? item.uniformCouplePrice ?? effectiveSingle) || 0;
  return {
    id: String(item.sourceKey || item.id),
    name: item.name,
    category: (item.category as SpaTreatment['category']) || 'Essential Spa',
    duration: item.duration || `${item.durationMins || 60} min`,
    durationMins: item.durationMins || 60,
    price: effectiveSingle,
    couplePrice: item.supportsCouple ? effectiveCouple : effectiveSingle,
    supportsCouple: Boolean(item.supportsCouple),
    desc: item.desc || '',
    image: item.image || 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80',
    isAvailable: Boolean(item.available),
    pricingMode: item.pricingMode,
    appliedRoomType: item.appliedRoomType ?? null,
    hasCustomRoomPrice: Boolean(item.hasCustomRoomPrice),
  };
}

export function SpaConciergeTab({
  room,
  roomType,
  hotelSlug,
  isAuthenticatedGuest,
  guestName,
  onNavigate,
  initialSubtab,
}: GuestTabProps) {
  const { state, submitGuestRequest, currentHotelSlug } = useDemo();
  const effectiveHotelSlug = hotelSlug || currentHotelSlug || 'grand-adp';
  const [liveSpaCatalog, setLiveSpaCatalog] = useState<LiveSpaTreatment[] | null>(null);
  const [liveSpaCategories, setLiveSpaCategories] = useState<string[] | null>(null);
  const [resolvedRoomType, setResolvedRoomType] = useState<string | null>(roomType ?? null);

  // Top Section Navigation: Spa & Wellness | Concierge | Recreation
  const [activeSection, setActiveSection] = useState<'spa' | 'concierge' | 'recreation'>(
    initialSubtab === 'concierge'
      ? 'concierge'
      : initialSubtab === 'recreation'
      ? 'recreation'
      : 'spa',
  );

  // Category filter state per section
  const [spaCategory, setSpaCategory] = useState<string>('all');
  const [conciergeCategory, setConciergeCategory] = useState<string>('all');
  const [recreationCategory, setRecreationCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // 1. Spa Booking Modal State
  const [bookingSpa, setBookingSpa] = useState<LiveSpaTreatment | null>(null);
  const [spaPeopleCount, setSpaPeopleCount] = useState<number>(1);
  const [spaBookingBusy, setSpaBookingBusy] = useState(false);
  const [spaBookingError, setSpaBookingError] = useState<string | null>(null);
  const [spaDate, setSpaDate] = useState<'today' | 'tomorrow' | 'day_after'>('today');
  const [spaTimeSlot, setSpaTimeSlot] = useState<string>('03:00 PM');
  const [therapistPref, setTherapistPref] = useState<'female' | 'male'>('female');
  const [femaleTherapists, setFemaleTherapists] = useState<number>(1);
  const [maleTherapists, setMaleTherapists] = useState<number>(0);
  const [spaSpecialNotes, setSpaSpecialNotes] = useState('');
  const [liveSlotAvailability, setLiveSlotAvailability] =
    useState<SpaSlotAvailabilityResponse | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [availabilityRevision, setAvailabilityRevision] = useState(0);

  // 2. Concierge Request Modal State
  const [activeConcierge, setActiveConcierge] = useState<ConciergeService | null>(null);
  const [isCustomConciergeOpen, setIsCustomConciergeOpen] = useState(false);
  const [ccDate, setCcDate] = useState('Tomorrow');
  const [ccTime, setCcTime] = useState('11:00 AM');
  const [ccFlightNo, setCcFlightNo] = useState('');
  const [ccPickupLocation, setCcPickupLocation] = useState('Resort Main Lobby');
  const [ccDestination, setCcDestination] = useState('');
  const [ccGuests, setCcGuests] = useState(2);
  const [ccLuggageCount, setCcLuggageCount] = useState(2);
  const [ccVehiclePref, setCcVehiclePref] = useState('Mercedes E-Class Executive Sedan');
  const [ccOccasionType, setCcOccasionType] = useState('Birthday Celebration');
  const [ccSpecialNote, setCcSpecialNote] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [customDescription, setCustomDescription] = useState('');

  // 3. Recreation Reservation & Facility Modal State
  const [bookingRec, setBookingRec] = useState<RecreationActivity | null>(null);
  const [viewingFacility, setViewingFacility] = useState<RecreationActivity | null>(null);
  const [recDate, setRecDate] = useState<'today' | 'tomorrow'>('today');
  const [recTimeSlot, setRecTimeSlot] = useState<string>('10:00 AM');
  const [recParticipants, setRecParticipants] = useState<number>(2);
  const [recSpecialNote, setRecSpecialNote] = useState('');
  const [recChargeFolio, setRecChargeFolio] = useState(true);

  // Confirmation banner state
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null);
  const [confirmedType, setConfirmedType] = useState<string>('');
  const [spaBookedModal, setSpaBookedModal] = useState<{
    reference: string;
    serviceName: string;
    sessionLabel: string;
    peopleCount: number;
    requestedFor: string;
    therapistLabel: string;
    routingStatus: 'dispatched' | 'queued';
    totalPrice: number;
  } | null>(null);

  const nowDateObj = new Date();
  const nowHour = nowDateObj.getHours();
  const nowMins = nowHour * 60 + nowDateObj.getMinutes();

  const fallbackSpaSlots: SpaSlotStatus[] = useMemo(() => {
    if (!bookingSpa) return [];
    return generateSpaTimeSlots(bookingSpa.durationMins, SPA_SLOT_BUFFER_MINS).map((slot) => {
      const isPast = spaDate === 'today' && slot.startMins <= nowMins;
      return {
        time: slot.time,
        startTime: slot.startTime,
        endTime: slot.endTime,
        startMins: slot.startMins,
        endMins: slot.endMins,
        availableFemale: 1,
        availableMale: 1,
        available: !isPast,
        past: isPast,
        unavailableReason: isPast ? 'Past' : null,
      };
    });
  }, [bookingSpa, spaDate, nowMins]);

  const effectiveSpaSlots: SpaSlotStatus[] = useMemo(() => {
    if (
      liveSlotAvailability &&
      liveSlotAvailability.date === spaDate &&
      liveSlotAvailability.durationMins === Math.max(15, Math.min(360, Math.round(bookingSpa?.durationMins || 60))) &&
      Array.isArray(liveSlotAvailability.slots)
    ) {
      return liveSlotAvailability.slots;
    }
    return fallbackSpaSlots;
  }, [liveSlotAvailability, spaDate, bookingSpa, fallbackSpaSlots]);

  useEffect(() => {
    if (!bookingSpa) {
      setLiveSlotAvailability(null);
      setSlotsLoading(false);
      return;
    }

    let cancelled = false;
    const peopleCount = Math.max(1, Math.min(12, spaPeopleCount));
    const neededFemale =
      peopleCount === 1
        ? therapistPref === 'female'
          ? 1
          : 0
        : Math.max(0, Math.min(peopleCount, femaleTherapists));
    const neededMale =
      peopleCount === 1
        ? therapistPref === 'male'
          ? 1
          : 0
        : peopleCount - neededFemale;

    setSlotsLoading(true);
    const requestPromise = isAuthenticatedGuest
      ? fetchGuestSpaSlotAvailability({
          date: spaDate,
          durationMins: bookingSpa.durationMins,
          femaleTherapists: neededFemale,
          maleTherapists: neededMale,
        })
      : fetchPublicSpaSlotAvailability(effectiveHotelSlug, {
          date: spaDate,
          durationMins: bookingSpa.durationMins,
          femaleTherapists: neededFemale,
          maleTherapists: neededMale,
        });

    void requestPromise.then((res) => {
      if (cancelled) return;
      setLiveSlotAvailability(res);
      setSlotsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    bookingSpa,
    spaDate,
    spaPeopleCount,
    therapistPref,
    femaleTherapists,
    maleTherapists,
    isAuthenticatedGuest,
    effectiveHotelSlug,
    availabilityRevision,
  ]);

  useEffect(() => {
    if (!bookingSpa || effectiveSpaSlots.length === 0) return;
    const currentStillValid = effectiveSpaSlots.some(
      (s) => s.time === spaTimeSlot && s.available,
    );
    if (!currentStillValid) {
      const nextValid = effectiveSpaSlots.find((s) => s.available);
      setSpaTimeSlot(nextValid ? nextValid.time : '');
    }
  }, [bookingSpa, effectiveSpaSlots, spaTimeSlot]);

  const loadLiveSpa = useCallback(async () => {
    const catalog = isAuthenticatedGuest
      ? await fetchAuthenticatedGuestSpaCatalog()
      : await fetchPublicHotelSpaCatalog(effectiveHotelSlug, {
          roomNumber: room,
          roomType: roomType ?? undefined,
        });

    if (catalog && Array.isArray(catalog.services)) {
      const mapped = catalog.services.map(mapServerSpaService);
      setLiveSpaCatalog(mapped);
      if (Array.isArray(catalog.categories)) {
        const nextCats = catalog.categories.filter((c) => Boolean(c && c.trim()));
        setLiveSpaCategories(nextCats);
        setSpaCategory((prev) =>
          prev === 'all' || nextCats.some((c) => c === prev) ? prev : 'all',
        );
      } else {
        setLiveSpaCategories(null);
      }
      if (catalog.roomType) {
        setResolvedRoomType(catalog.roomType);
      } else if (roomType) {
        setResolvedRoomType(roomType);
      }
      setBookingSpa((prev) => {
        if (!prev) return null;
        return mapped.find((m) => m.id === prev.id) ?? null;
      });
    }
  }, [isAuthenticatedGuest, effectiveHotelSlug, room, roomType]);

  useEffect(() => {
    setResolvedRoomType(roomType ?? null);
  }, [roomType]);

  useEffect(() => {
    void loadLiveSpa();
    const unsub = subscribeSpaCatalogUpdates(effectiveHotelSlug, () => {
      void loadLiveSpa();
    });
    if (isAuthenticatedGuest) {
      const detach = attachRealtimeListeners({
        scope: 'guest',
        eventPrefixes: ['SPA_', 'ROOM_SERVICE_', 'STAFF_'],
        onSync: () => {
          void loadLiveSpa();
          setAvailabilityRevision((prev) => prev + 1);
        },
      });
      return () => {
        unsub();
        detach();
      };
    }
    const onFocus = () => {
      void loadLiveSpa();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadLiveSpa();
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [effectiveHotelSlug, loadLiveSpa, isAuthenticatedGuest]);

  const allowDemoSeedFallback = !isAuthenticatedGuest && effectiveHotelSlug === 'grand-adp';

  const activeSpaTreatments: LiveSpaTreatment[] = useMemo(() => {
    const source =
      liveSpaCatalog !== null
        ? liveSpaCatalog
        : allowDemoSeedFallback
          ? SPA_TREATMENTS
          : [];
    return source.filter((t) => t.isAvailable);
  }, [liveSpaCatalog, allowDemoSeedFallback]);

  const spaCategories = useMemo(() => {
    const base =
      liveSpaCatalog !== null && liveSpaCategories !== null
        ? liveSpaCategories
        : allowDemoSeedFallback
          ? ['Essential Spa', 'Exotic & Luxury Experiences', 'Wellness']
          : [];
    const extras = activeSpaTreatments
      .map((t) => t.category)
      .filter((c) => c && !base.includes(c));
    return ['all', ...base, ...Array.from(new Set(extras))];
  }, [activeSpaTreatments, liveSpaCatalog, liveSpaCategories, allowDemoSeedFallback]);

  // Filtered Spa Treatments
  const filteredSpa = useMemo(() => {
    return activeSpaTreatments.filter((t) => {
      if (spaCategory !== 'all' && t.category !== spaCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.desc.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeSpaTreatments, spaCategory, searchQuery]);

  // Filtered Concierge Services
  const filteredConcierge = useMemo(() => {
    return CONCIERGE_SERVICES.filter((c) => {
      if (!c.isAvailable) return false;
      if (conciergeCategory !== 'all' && c.category !== conciergeCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.desc.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [conciergeCategory, searchQuery]);

  // Filtered Recreation Activities
  const filteredRecreation = useMemo(() => {
    return RECREATION_ACTIVITIES.filter((r) => {
      if (!r.isAvailable) return false;
      if (recreationCategory !== 'all' && r.category !== recreationCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          r.name.toLowerCase().includes(q) ||
          r.desc.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [recreationCategory, searchQuery]);

  function resolveSpaPricing(treatment: LiveSpaTreatment) {
    const peopleCount = Math.max(1, Math.min(12, spaPeopleCount));
    const totalPrice = Math.round(treatment.price * peopleCount * 100) / 100;
    return {
      peopleCount,
      totalPrice,
      sessionLabel: `${peopleCount} ${peopleCount === 1 ? 'Person' : 'People'}`,
    };
  }

  function updateSpaPeopleCount(nextRaw: number) {
    const next = Math.max(1, Math.min(12, nextRaw));
    if (next === spaPeopleCount) return;
    setSpaPeopleCount(next);

    if (next === 1) {
      const singleChoice: 'female' | 'male' =
        maleTherapists > femaleTherapists
          ? 'male'
          : femaleTherapists > 0
            ? 'female'
            : therapistPref;
      setTherapistPref(singleChoice);
      setFemaleTherapists(singleChoice === 'female' ? 1 : 0);
      setMaleTherapists(singleChoice === 'male' ? 1 : 0);
      return;
    }

    if (spaPeopleCount === 1) {
      if (therapistPref === 'male') {
        setFemaleTherapists(0);
        setMaleTherapists(next);
      } else {
        setFemaleTherapists(next);
        setMaleTherapists(0);
      }
      return;
    }

    if (next > spaPeopleCount) {
      const diff = next - spaPeopleCount;
      if (maleTherapists > femaleTherapists) {
        setMaleTherapists(maleTherapists + diff);
      } else {
        setFemaleTherapists(femaleTherapists + diff);
      }
      return;
    }

    const clampedFemale = Math.min(femaleTherapists, next);
    setFemaleTherapists(clampedFemale);
    setMaleTherapists(next - clampedFemale);
  }

  function adjustTherapistGenderCount(gender: 'female' | 'male', delta: 1 | -1) {
    const total = Math.max(2, Math.min(12, spaPeopleCount));
    if (gender === 'female') {
      const nextFemale = Math.max(0, Math.min(total, femaleTherapists + delta));
      setFemaleTherapists(nextFemale);
      setMaleTherapists(total - nextFemale);
    } else {
      const nextMale = Math.max(0, Math.min(total, maleTherapists + delta));
      setMaleTherapists(nextMale);
      setFemaleTherapists(total - nextMale);
    }
  }

  function resolveTherapistSelection(peopleCount: number): {
    preference: 'female' | 'male' | 'mixed';
    femaleCount: number;
    maleCount: number;
    label: string;
  } {
    if (peopleCount === 1) {
      return therapistPref === 'male'
        ? { preference: 'male', femaleCount: 0, maleCount: 1, label: 'Male Therapist' }
        : { preference: 'female', femaleCount: 1, maleCount: 0, label: 'Female Therapist' };
    }
    const clampedFemale = Math.max(0, Math.min(peopleCount, femaleTherapists));
    const clampedMale = peopleCount - clampedFemale;
    if (clampedFemale > 0 && clampedMale > 0) {
      return {
        preference: 'mixed',
        femaleCount: clampedFemale,
        maleCount: clampedMale,
        label: `${clampedFemale} Female, ${clampedMale} Male Therapists`,
      };
    }
    if (clampedMale > 0) {
      return {
        preference: 'male',
        femaleCount: 0,
        maleCount: clampedMale,
        label: `${clampedMale} Male Therapists`,
      };
    }
    return {
      preference: 'female',
      femaleCount: clampedFemale,
      maleCount: 0,
      label: `${clampedFemale} Female Therapists`,
    };
  }

  // Handle Spa Booking Submission
  async function handleConfirmSpa() {
    if (!bookingSpa || spaBookingBusy) return;
    const selectedSlot = effectiveSpaSlots.find(
      (s) => s.time === spaTimeSlot && s.available,
    );
    if (!selectedSlot) {
      setSpaBookingError(
        'Selected time slot is unavailable for your therapist preference. Please select another available slot.',
      );
      return;
    }

    const { peopleCount, totalPrice, sessionLabel } = resolveSpaPricing(bookingSpa);
    const dateStr =
      spaDate === 'today' ? 'Today' : spaDate === 'tomorrow' ? 'Tomorrow' : 'Day After';
    const requestedFor = `${dateStr} at ${selectedSlot.time}`;
    const therapistSelection = resolveTherapistSelection(peopleCount);
    const therapistLabel = therapistSelection.label;

    setSpaBookingError(null);

    if (isAuthenticatedGuest) {
      setSpaBookingBusy(true);
      try {
        const created = await bookGuestSpaService({
          requestId: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          spaServiceId: bookingSpa.id,
          sessionType: peopleCount === 1 ? 'single' : 'group',
          peopleCount,
          requestedFor,
          appointmentDate: spaDate,
          slotStartMins: selectedSlot.startMins,
          slotEndMins: selectedSlot.endMins,
          therapistPreference: therapistSelection.preference,
          femaleTherapists: therapistSelection.femaleCount,
          maleTherapists: therapistSelection.maleCount,
          chargeToFolio: true,
          note: spaSpecialNotes.trim() || undefined,
        });
        setAvailabilityRevision((prev) => prev + 1);
        setConfirmedRef(created.reference);
        setConfirmedType('Spa Appointment');
        setSpaBookedModal({
          reference: created.reference,
          serviceName: bookingSpa.name,
          sessionLabel,
          peopleCount,
          requestedFor,
          therapistLabel,
          routingStatus: created.status === 'ASSIGNED' ? 'dispatched' : 'queued',
          totalPrice,
        });
        setBookingSpa(null);
        setSpaSpecialNotes('');
      } catch (err) {
        setAvailabilityRevision((prev) => prev + 1);
        setSpaBookingError(
          err instanceof Error ? err.message : 'Unable to complete your spa booking. Please try again.',
        );
      } finally {
        setSpaBookingBusy(false);
      }
      return;
    }

    const descLines = [
      `Treatment: ${bookingSpa.name} (${sessionLabel})`,
      `Guests: ${peopleCount} ${peopleCount === 1 ? 'person' : 'people'}`,
      `Duration: ${bookingSpa.duration}`,
      `Appointment Time: ${requestedFor}`,
      `Therapist Preference: ${therapistLabel}`,
      `Billing: Billed to Room ${room} folio upon completion (₹${totalPrice})`,
      spaSpecialNotes.trim() && `Guest Notes / Sensitivities: "${spaSpecialNotes.trim()}"`,
    ].filter(Boolean);

    const ref = submitGuestRequest({
      room,
      title: `Spa · ${bookingSpa.name} (${sessionLabel})`,
      meta: `Spa & Wellness · ${requestedFor}`,
      category: 'spa',
      description: descLines.join('\n\n'),
      priority: 'normal',
      pendingFolioCharge: { label: `Spa · ${bookingSpa.name} (${sessionLabel})`, amount: totalPrice },
    });

    setConfirmedRef(ref);
    setConfirmedType('Spa Appointment');
    setSpaBookedModal({
      reference: ref,
      serviceName: bookingSpa.name,
      sessionLabel,
      peopleCount,
      requestedFor,
      therapistLabel,
      routingStatus: 'dispatched',
      totalPrice,
    });
    setBookingSpa(null);
    setSpaSpecialNotes('');
  }

  // Handle Concierge Request Submission
  function handleConfirmConcierge() {
    if (!activeConcierge && !isCustomConciergeOpen) return;

    const isCustom = isCustomConciergeOpen;
    const title = isCustom ? customSubject || 'General Concierge Request' : activeConcierge!.name;
    const descLines: string[] = [];

    if (isCustom) {
      descLines.push(`Request Details: ${customDescription.trim() || 'General inquiry'}`);
    } else {
      descLines.push(`Service: ${activeConcierge!.name} (${activeConcierge!.category})`);
      descLines.push(`Scheduled Date & Time: ${ccDate} at ${ccTime}`);

      if (activeConcierge!.requiresFlight && ccFlightNo.trim()) {
        descLines.push(`Flight / Train Details: ${ccFlightNo.trim()}`);
      }
      if (activeConcierge!.requiresDestination && ccDestination.trim()) {
        descLines.push(`Pickup / Destination: ${ccPickupLocation} → ${ccDestination.trim()}`);
      }
      if (activeConcierge!.requiresGuests) {
        descLines.push(`Number of Guests: ${ccGuests}`);
      }
      if (activeConcierge!.requiresVehicle) {
        descLines.push(`Vehicle Preference: ${ccVehiclePref} (Baggage: ${ccLuggageCount} pieces)`);
      }
      if (activeConcierge!.requiresOccasion) {
        descLines.push(`Special Occasion: ${ccOccasionType}`);
      }
      if (ccSpecialNote.trim()) {
        descLines.push(`Guest Special Instructions: "${ccSpecialNote.trim()}"`);
      }
    }

    const ref = submitGuestRequest({
      room,
      title,
      meta: `Concierge · Room ${room} · ${ccDate}`,
      category: 'concierge',
      description: descLines.join('\n\n'),
      priority: 'normal',
    });

    setConfirmedRef(ref);
    setConfirmedType('Concierge Request');
    setActiveConcierge(null);
    setIsCustomConciergeOpen(false);
    setCcSpecialNote('');
    setCustomSubject('');
    setCustomDescription('');
  }

  // Handle Recreation Reservation Submission
  function handleConfirmRecreation() {
    if (!bookingRec) return;

    const dateStr = recDate === 'today' ? 'Today' : 'Tomorrow';
    const descLines = [
      `Activity: ${bookingRec.name} (${bookingRec.category})`,
      `Location: ${bookingRec.location}`,
      `Reserved Slot: ${dateStr} at ${recTimeSlot}`,
      `Participants: ${recParticipants} guest(s)`,
      bookingRec.ageRestriction && `Age / Supervision: ${bookingRec.ageRestriction}`,
      `Charges: ${
        bookingRec.price > 0
          ? recChargeFolio
            ? `₹${bookingRec.price * recParticipants} billed to Room ${room}`
            : `₹${bookingRec.price * recParticipants} pay on arrival`
          : 'Complimentary Guest Activity'
      }`,
      recSpecialNote.trim() && `Special Requests: "${recSpecialNote.trim()}"`,
    ].filter(Boolean);

    const ref = submitGuestRequest({
      room,
      title: `${bookingRec.name} reservation`,
      meta: `Recreation · ${dateStr} at ${recTimeSlot}`,
      category: 'recreation',
      description: descLines.join('\n\n'),
      priority: 'normal',
      folioCharge:
        bookingRec.price > 0 && recChargeFolio
          ? { label: `Recreation · ${bookingRec.name}`, amount: bookingRec.price * recParticipants }
          : undefined,
    });

    setConfirmedRef(ref);
    setConfirmedType('Activity Reservation');
    setBookingRec(null);
    setRecSpecialNote('');
  }

  return (
    <div className="space-y-6 sm:space-y-8 pb-32 max-w-7xl mx-auto w-full">
      {/* CONFIRMATION BANNER */}
      {confirmedRef && (
        <div className="guest-card p-4 border-purple-400/50 bg-purple-400/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg animate-in fade-in duration-300">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-purple-400/20 text-purple-300 shrink-0 mt-0.5">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <span>{confirmedType} Confirmed</span>
                <span className="font-mono text-amber-300 font-black">[{confirmedRef}]</span>
              </p>
              <p className="text-[11px] text-purple-200">
                Dispatched to our Guest Services &amp; Lifestyle team. Track live progress under Requests.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="px-3 py-1.5 rounded-xl bg-purple-400 text-ink-950 text-xs font-bold hover:bg-purple-300 shadow-sm transition-colors"
            >
              View in Requests
            </button>
            <button
              type="button"
              onClick={() => setConfirmedRef(null)}
              className="p-1.5 text-mist-400 hover:text-white"
              title="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1. 3-SEGMENT NAVIGATION TOGGLE (First prominent element) */}
      <div className="space-y-3 pt-1">
        <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-ink-900/90 border border-white/10 shadow-md">
          <button
            type="button"
            onClick={() => {
              setActiveSection('spa');
              setSearchQuery('');
            }}
            className={`py-2.5 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
              activeSection === 'spa'
                ? 'bg-cyan-400 text-ink-950 font-black shadow-md'
                : 'text-mist-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Flower2 className="h-4 w-4 shrink-0" />
            <span className="truncate">Spa &amp; Wellness</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSection('concierge');
              setSearchQuery('');
            }}
            className={`py-2.5 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
              activeSection === 'concierge'
                ? 'bg-cyan-400 text-ink-950 font-black shadow-md'
                : 'text-mist-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Compass className="h-4 w-4 shrink-0" />
            <span className="truncate">Concierge</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSection('recreation');
              setSearchQuery('');
            }}
            className={`py-2.5 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
              activeSection === 'recreation'
                ? 'bg-cyan-400 text-ink-950 font-black shadow-md'
                : 'text-mist-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Palmtree className="h-4 w-4 shrink-0" />
            <span className="truncate">Recreation</span>
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-mist-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${activeSection === 'spa' ? 'spa treatments' : activeSection === 'concierge' ? 'concierge services' : 'activities & facilities'}...`}
            className="w-full rounded-xl bg-ink-900/80 border border-white/10 pl-9 pr-8 py-2.5 text-xs text-white placeholder-mist-400 focus:outline-none focus:border-cyan-400/50 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-mist-400 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* SECTION 1: SPA & WELLNESS                                */}
      {/* ======================================================== */}
      {activeSection === 'spa' && (
        <div className="space-y-4">
          {resolvedRoomType && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-purple-400/25 bg-purple-400/10 px-3 py-2 text-[11px] text-purple-200">
              <span>
                Spa rates shown for <strong className="text-white">Room {room}</strong> ({resolvedRoomType})
              </span>
              {activeSpaTreatments.some((t) => t.hasCustomRoomPrice) && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-semibold text-[10px]">
                  Room-Type Custom Pricing Active
                </span>
              )}
            </div>
          )}

          {/* Category Navigation Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar border-b border-white/5">
            {spaCategories.map((catId) => {
              const label =
                catId === 'all'
                  ? 'All Treatments'
                  : catId === 'Exotic & Luxury Experiences'
                    ? 'Exotic & Luxury'
                    : catId === 'Wellness'
                      ? 'Wellness Sessions'
                      : catId;
              const isActive = spaCategory === catId;
              const count =
                catId === 'all'
                  ? activeSpaTreatments.length
                  : activeSpaTreatments.filter((t) => t.category === catId).length;

              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setSpaCategory(catId)}
                  className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-purple-400/20 text-purple-300 font-bold border-b-2 border-purple-400'
                      : 'text-mist-400 hover:text-white'
                  }`}
                >
                  <span>{label}</span>
                  <span className="text-[10px] opacity-60">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Treatments Grid */}
          {filteredSpa.length === 0 ? (
            <div className="guest-card p-8 text-center space-y-1.5 border border-white/10">
              <Flower2 className="h-7 w-7 mx-auto text-purple-400/75" />
              <p className="text-sm font-bold text-white">
                {activeSpaTreatments.length === 0
                  ? 'No Spa services available yet'
                  : 'No Spa treatments in this category yet'}
              </p>
              <p className="text-xs text-mist-400">
                {activeSpaTreatments.length === 0
                  ? 'Spa treatments added by this hotel’s General Manager will appear here.'
                  : 'Try another category or clear your search filter.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5.5">
              {filteredSpa.map((treatment) => (
                <div
                  key={treatment.id}
                  className="guest-card p-3.5 flex flex-col justify-between gap-3 hover:border-purple-400/40 transition-all group"
                >
                  <div className="space-y-2.5">
                    {/* Media */}
                    <div className="relative h-40 w-full rounded-2xl overflow-hidden bg-ink-950 border border-white/10 shadow-md">
                      <img
                        src={treatment.image}
                        alt={treatment.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-ink-950/80 backdrop-blur-md border border-white/10 text-[10px] font-bold text-purple-300">
                        {treatment.category}
                      </div>
                      {treatment.hasCustomRoomPrice && treatment.appliedRoomType && (
                        <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-purple-500/85 backdrop-blur-md border border-purple-300/40 text-[10px] font-bold text-white">
                          {treatment.appliedRoomType} Rate
                        </div>
                      )}
                      <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-ink-950/90 text-amber-300 font-mono font-bold text-xs border border-white/10">
                        ₹{treatment.price}
                      </div>
                    </div>

                    {/* Info */}
                    <div>
                      <h3 className="text-sm font-bold text-white group-hover:text-purple-300 transition-colors">
                        {treatment.name}
                      </h3>
                      <p className="text-[11px] text-mist-400 mt-1 line-clamp-2 leading-relaxed">
                        {treatment.desc}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/5 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs text-mist-400">
                      <Clock className="h-3.5 w-3.5 text-purple-400" />
                      <span>{treatment.duration}</span>
                      {treatment.supportsCouple && (
                        <span className="text-[10px] text-purple-300 font-semibold ml-1">
                          &bull; Couple Option
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const initialSlots = generateSpaTimeSlots(
                          treatment.durationMins,
                          SPA_SLOT_BUFFER_MINS,
                        );
                        const currentNowMins = new Date().getHours() * 60 + new Date().getMinutes();
                        const nextTodaySlot = initialSlots.find((s) => s.startMins > currentNowMins);
                        setBookingSpa(treatment);
                        setSpaPeopleCount(1);
                        setTherapistPref('female');
                        setFemaleTherapists(1);
                        setMaleTherapists(0);
                        setSpaDate(nextTodaySlot ? 'today' : 'tomorrow');
                        setSpaTimeSlot((nextTodaySlot ?? initialSlots[0])?.time ?? '');
                        setSpaBookingError(null);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-purple-500 text-white font-bold text-xs hover:bg-purple-400 active:scale-95 transition-all shadow-md"
                    >
                      Book
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* SECTION 2: CONCIERGE                                     */}
      {/* ======================================================== */}
      {activeSection === 'concierge' && (
        <div className="space-y-4">
          {/* Category Navigation Chips */}
          <div className="flex items-center justify-between border-b border-white/5 pb-1">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'All Services' },
                { id: 'Travel & Transport', label: 'Travel & Transport' },
                { id: 'Reservations', label: 'Reservations' },
                { id: 'Explore & Experiences', label: 'Explore & Tours' },
                { id: 'Personal Assistance', label: 'Personal Assistance' },
                { id: 'Business Assistance', label: 'Business Support' },
              ].map((cat) => {
                const isActive = conciergeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setConciergeCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all ${
                      isActive
                        ? 'bg-purple-400/20 text-purple-300 font-bold border-b-2 border-purple-400'
                        : 'text-mist-400 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setIsCustomConciergeOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
            >
              + Custom Request
            </button>
          </div>

          {/* Concierge Service Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5.5">
            {filteredConcierge.map((service) => (
              <div
                key={service.id}
                className="guest-card p-3.5 flex flex-col justify-between gap-3 hover:border-purple-400/40 transition-all group"
              >
                <div className="space-y-2.5">
                  <div className="relative h-36 w-full rounded-2xl overflow-hidden bg-ink-950 border border-white/10">
                    <img
                      src={service.image}
                      alt={service.name}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-ink-950/80 backdrop-blur-md border border-white/10 text-[10px] font-bold text-sky-300">
                      {service.category}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-white group-hover:text-purple-300 transition-colors">
                      {service.name}
                    </h3>
                    <p className="text-[11px] text-mist-400 mt-1 line-clamp-2 leading-relaxed">
                      {service.desc}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-300">
                    {service.pricingLabel}
                  </span>

                  <button
                    type="button"
                    onClick={() => setActiveConcierge(service)}
                    className="px-3.5 py-1.5 rounded-xl bg-purple-500 text-white font-bold text-xs hover:bg-purple-400 active:scale-95 transition-all shadow-md"
                  >
                    Request
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SECTION 3: RECREATION                                    */}
      {/* ======================================================== */}
      {activeSection === 'recreation' && (
        <div className="space-y-4">
          {/* Category Navigation Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar border-b border-white/5">
            {[
              { id: 'all', label: 'All Activities' },
              { id: 'Fitness & Sports', label: 'Fitness & Sports' },
              { id: 'Indoor Entertainment', label: 'Indoor Entertainment' },
              { id: 'Outdoor Activities', label: 'Outdoor Activities' },
              { id: 'Leisure & Experiences', label: 'Leisure & Experiences' },
            ].map((cat) => {
              const isActive = recreationCategory === cat.id;
              const count =
                cat.id === 'all'
                  ? RECREATION_ACTIVITIES.length
                  : RECREATION_ACTIVITIES.filter((r) => r.category === cat.id).length;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setRecreationCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-purple-400/20 text-purple-300 font-bold border-b-2 border-purple-400'
                      : 'text-mist-400 hover:text-white'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="text-[10px] opacity-60">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Activities Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5.5">
            {filteredRecreation.map((activity) => (
              <div
                key={activity.id}
                className="guest-card p-3.5 flex flex-col justify-between gap-3 hover:border-purple-400/40 transition-all group"
              >
                <div className="space-y-2.5">
                  <div className="relative h-40 w-full rounded-2xl overflow-hidden bg-ink-950 border border-white/10 shadow-md">
                    <img
                      src={activity.image}
                      alt={activity.name}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-ink-950/80 backdrop-blur-md border border-white/10 text-[10px] font-bold text-teal-300">
                      {activity.category}
                    </div>

                    <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-ink-950/90 text-white font-mono font-bold text-xs border border-white/10">
                      {activity.isComplimentary ? (
                        <span className="text-emerald-400">Complimentary</span>
                      ) : (
                        <span className="text-amber-300">₹{activity.price}</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-white group-hover:text-purple-300 transition-colors">
                      {activity.name}
                    </h3>
                    <p className="text-[11px] text-mist-400 mt-1 line-clamp-2 leading-relaxed">
                      {activity.desc}
                    </p>

                    {activity.ageRestriction && (
                      <span className="inline-block mt-1.5 px-2 py-0.5 rounded bg-white/5 text-[10px] text-mist-300">
                        {activity.ageRestriction}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/5 flex items-center justify-between">
                  <span className="text-[11px] text-mist-400 flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-purple-400 shrink-0" />
                    <span className="truncate max-w-[140px]">{activity.location}</span>
                  </span>

                  {activity.isOpenAccess ? (
                    <button
                      type="button"
                      onClick={() => setViewingFacility(activity)}
                      className="px-3 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs hover:bg-white/20 transition-all"
                    >
                      Facility Info
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setBookingRec(activity)}
                      className="px-3.5 py-1.5 rounded-xl bg-purple-500 text-white font-bold text-xs hover:bg-purple-400 active:scale-95 transition-all shadow-md"
                    >
                      Reserve
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 1: SPA BOOKING SHEET                               */}
      {/* ======================================================== */}
      {bookingSpa && (() => {
        const pricing = resolveSpaPricing(bookingSpa);

        return (
        <GuestSheet
          onClose={() => {
            if (!spaBookingBusy) setBookingSpa(null);
          }}
          title={`Book ${bookingSpa.name}`}
        >
          <div className="space-y-4">
            {/* Treatment Summary Pill */}
            <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-purple-400/10 border border-purple-400/30">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={bookingSpa.image}
                  alt={bookingSpa.name}
                  className="h-12 w-12 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{bookingSpa.name}</p>
                  <p className="text-[11px] text-purple-200">
                    {bookingSpa.duration} &bull; ₹{bookingSpa.price} / person
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] uppercase tracking-wider text-purple-200 block">Total</span>
                <span className="text-sm font-mono font-bold text-amber-300">₹{pricing.totalPrice}</span>
              </div>
            </div>

            {spaBookingError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{spaBookingError}</span>
              </div>
            )}

            {/* Session Type: Number of People Stepper */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-purple-400" />
                <span>Session Type</span>
              </label>

              <div className="p-3 rounded-xl border border-purple-400/30 bg-purple-400/10 flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-white block">
                    Number of People
                  </span>
                  <span className="text-[11px] text-purple-200 font-mono">
                    ₹{bookingSpa.price} &times; {pricing.peopleCount} {pricing.peopleCount === 1 ? 'person' : 'people'} = ₹{pricing.totalPrice}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Decrease number of people"
                    onClick={() => updateSpaPeopleCount(pricing.peopleCount - 1)}
                    disabled={pricing.peopleCount <= 1}
                    className="h-8 w-8 rounded-lg border border-white/15 bg-white/10 text-white font-bold text-sm hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-8 text-center font-mono text-sm font-bold text-white">
                    {pricing.peopleCount}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase number of people"
                    onClick={() => updateSpaPeopleCount(pricing.peopleCount + 1)}
                    disabled={pricing.peopleCount >= 12}
                    className="h-8 w-8 rounded-lg border border-white/15 bg-white/10 text-white font-bold text-sm hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Date Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-purple-400" />
                <span>Appointment Date</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'today', label: 'Today' },
                  { id: 'tomorrow', label: 'Tomorrow' },
                  { id: 'day_after', label: 'Day After' },
                ] as const).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSpaDate(d.id)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold text-center transition-all ${
                      spaDate === d.id
                        ? 'bg-purple-400/20 text-purple-300 border border-purple-400/40'
                        : 'bg-white/5 text-mist-300 hover:text-white border border-white/5'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Therapist Gender Preference */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-white">Therapist Preference</label>
                {pricing.peopleCount > 1 && (
                  <span className="text-[11px] text-purple-200 font-mono">
                    {femaleTherapists} Female &middot; {maleTherapists} Male ({pricing.peopleCount} total)
                  </span>
                )}
              </div>

              {pricing.peopleCount === 1 ? (
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'female', label: 'Female Therapist' },
                    { id: 'male', label: 'Male Therapist' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const choice = opt.id as 'female' | 'male';
                        setTherapistPref(choice);
                        setFemaleTherapists(choice === 'female' ? 1 : 0);
                        setMaleTherapists(choice === 'male' ? 1 : 0);
                      }}
                      className={`py-2 px-2 rounded-xl text-xs font-semibold text-center transition-all cursor-pointer ${
                        therapistPref === opt.id
                          ? 'bg-purple-400/20 text-purple-300 border border-purple-400/40 font-bold'
                          : 'bg-white/5 text-mist-300 hover:text-white border border-white/5'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-white/10 bg-white/5">
                    <span className="text-xs font-semibold text-white">Female Therapist</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Decrease female therapists"
                        onClick={() => adjustTherapistGenderCount('female', -1)}
                        disabled={femaleTherapists <= 0}
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/10 text-white font-bold text-xs hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold text-purple-200">
                        {femaleTherapists}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase female therapists"
                        onClick={() => adjustTherapistGenderCount('female', 1)}
                        disabled={femaleTherapists >= pricing.peopleCount}
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/10 text-white font-bold text-xs hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-white/10 bg-white/5">
                    <span className="text-xs font-semibold text-white">Male Therapist</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Decrease male therapists"
                        onClick={() => adjustTherapistGenderCount('male', -1)}
                        disabled={maleTherapists <= 0}
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/10 text-white font-bold text-xs hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold text-purple-200">
                        {maleTherapists}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase male therapists"
                        onClick={() => adjustTherapistGenderCount('male', 1)}
                        disabled={maleTherapists >= pricing.peopleCount}
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/10 text-white font-bold text-xs hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Allergy & Sensitivity Advisory */}
            <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-400/30 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertCircle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
              <p>
                <strong>Spa Advisory:</strong> Please inform our therapists about any allergies, skin sensitivities, or treatment pressure preferences prior to your session.
              </p>
            </div>

            {/* Special Request Notes */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-white">Special Requests / Preferences</label>
              <textarea
                value={spaSpecialNotes}
                onChange={(e) => setSpaSpecialNotes(e.target.value)}
                placeholder="e.g. Focus on lower back and shoulders, gentle pressure..."
                rows={2}
                className="w-full rounded-xl bg-ink-950 border border-white/10 p-2.5 text-xs text-white placeholder-mist-500 focus:outline-none focus:border-purple-400/50"
              />
            </div>

            {/* Time Slot Grid */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-purple-400" />
                  <span>
                    Available Treatment Slot ({bookingSpa.duration} &middot; 08:30 AM – 09:00 PM)
                  </span>
                </label>
                {liveSlotAvailability && (
                  <span className="text-[11px] font-mono text-emerald-300">
                    {slotsLoading
                      ? 'Checking availability...'
                      : `On-Duty: ${liveSlotAvailability.activeFemaleTherapists} Female · ${liveSlotAvailability.activeMaleTherapists} Male`}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1">
                {effectiveSpaSlots.map((slot) => {
                  const isDisabled = !slot.available;
                  const isSelected = slot.available && spaTimeSlot === slot.time;
                  return (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={isDisabled}
                      title={slot.unavailableReason || undefined}
                      onClick={() => setSpaTimeSlot(slot.time)}
                      className={`p-2 rounded-xl text-xs font-mono font-semibold transition-all text-center ${
                        isDisabled
                          ? 'opacity-40 bg-white/5 cursor-not-allowed text-mist-400 border border-white/5'
                          : isSelected
                          ? 'bg-purple-400 text-ink-950 font-bold shadow-md'
                          : 'bg-white/5 text-mist-300 hover:text-white border border-white/5 cursor-pointer'
                      }`}
                    >
                      <span className={slot.past ? 'block line-through' : 'block'}>
                        {slot.startTime}
                      </span>
                      <span className="block text-[10px] opacity-75">to {slot.endTime}</span>
                      {!slot.available && slot.unavailableReason && (
                        <span className="block text-[9px] font-sans font-semibold text-rose-300 mt-0.5 truncate">
                          {slot.unavailableReason}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {!slotsLoading && effectiveSpaSlots.every((slot) => !slot.available) && (
                <p className="text-[11px] text-amber-300">
                  No available slots for your selected therapist preference on{' '}
                  {spaDate === 'today' ? 'Today' : spaDate === 'tomorrow' ? 'Tomorrow' : 'Day After'}.
                  Try another date or adjust therapist counts.
                </p>
              )}
            </div>

            {/* Confirm Button */}
            <button
              type="button"
              disabled={spaBookingBusy || slotsLoading || !spaTimeSlot}
              onClick={() => void handleConfirmSpa()}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-500 text-white font-black text-xs hover:brightness-110 active:scale-[0.99] transition-all shadow-xl disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {spaBookingBusy
                ? 'Confirming Spa Booking...'
                : `Confirm Spa Booking • ₹${pricing.totalPrice} (${pricing.peopleCount} ${pricing.peopleCount === 1 ? 'Person' : 'People'})`}
            </button>
          </div>
        </GuestSheet>
        );
      })()}

      {/* ======================================================== */}
      {/* MODAL 1B: SERVICE BOOKED CONFIRMATION BOX                */}
      {/* ======================================================== */}
      {spaBookedModal && (
        <GuestSheet
          onClose={() => setSpaBookedModal(null)}
          title="Service Booked"
        >
          <div className="space-y-4">
            <div className="flex flex-col items-center text-center pt-1 pb-2 space-y-2">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-400 shadow-lg">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <h3 className="text-base font-extrabold text-white">Service Booked</h3>
              <p className="text-xs text-mist-300 max-w-sm">
                Your spa appointment has been confirmed and sent to our Spa &amp; Wellness team.
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-400/15 border border-purple-400/30 px-3 py-1 text-[11px] font-mono font-bold text-amber-300">
                Ref #{spaBookedModal.reference}
              </span>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-mist-400">Treatment</span>
                <span className="font-bold text-white text-right">{spaBookedModal.serviceName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-mist-400">Session</span>
                <span className="font-semibold text-white text-right">{spaBookedModal.sessionLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-mist-400">Schedule</span>
                <span className="font-semibold text-white text-right">{spaBookedModal.requestedFor}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-mist-400">Therapist</span>
                <span className="font-semibold text-purple-200 text-right">{spaBookedModal.therapistLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-mist-400">Dispatch</span>
                <span className="font-semibold text-emerald-300 text-right">
                  {spaBookedModal.routingStatus === 'dispatched'
                    ? 'Sent to Active On-Duty Spa Fulfiller'
                    : 'Queued for Spa & Wellness Team'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                <span className="text-mist-400">
                  Room {room} Folio (added after completion)
                </span>
                <span className="font-mono font-bold text-amber-300">₹{spaBookedModal.totalPrice}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSpaBookedModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-white hover:bg-white/10 transition-colors"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpaBookedModal(null);
                  onNavigate('activity');
                }}
                style={{ color: '#ffffff' }}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-500 text-xs font-black text-white hover:brightness-110 transition-all shadow-lg"
              >
                View in Requests
              </button>
            </div>
          </div>
        </GuestSheet>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: CONCIERGE REQUEST SHEET                         */}
      {/* ======================================================== */}
      {(activeConcierge || isCustomConciergeOpen) && (
        <GuestSheet
          onClose={() => {
            setActiveConcierge(null);
            setIsCustomConciergeOpen(false);
          }}
          title={
            isCustomConciergeOpen
              ? 'Personal Concierge Request'
              : `Request ${activeConcierge?.name}`
          }
        >
          <div className="space-y-4 text-xs">
            {/* Service Headline */}
            {activeConcierge && (
              <div className="p-3 rounded-xl bg-sky-400/10 border border-sky-400/30 flex items-center justify-between">
                <div>
                  <p className="font-bold text-white">{activeConcierge.name}</p>
                  <p className="text-[11px] text-sky-200">{activeConcierge.desc}</p>
                </div>
                <span className="text-xs font-mono font-bold text-amber-300 shrink-0 ml-2">
                  {activeConcierge.pricingLabel}
                </span>
              </div>
            )}

            {/* Custom Request Subject & Body */}
            {isCustomConciergeOpen && (
              <>
                <div className="space-y-1">
                  <label className="font-bold text-white">Request Subject *</label>
                  <input
                    type="text"
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    placeholder="e.g. Helicopter tour, Private yacht charter, Tailoring..."
                    className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white placeholder-mist-500 focus:outline-none focus:border-purple-400/50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-white">Detailed Description *</label>
                  <textarea
                    rows={3}
                    value={customDescription}
                    onChange={(e) => setCustomDescription(e.target.value)}
                    placeholder="Please explain what you require and any specific preferences or dates..."
                    className="w-full rounded-xl bg-ink-950 border border-white/10 p-2.5 text-white placeholder-mist-500 focus:outline-none focus:border-purple-400/50"
                  />
                </div>
              </>
            )}

            {/* Dynamic Contextual Fields for Pre-defined Services */}
            {activeConcierge && (
              <>
                {/* Date & Time */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="font-bold text-white">Preferred Date</label>
                    <input
                      type="text"
                      value={ccDate}
                      onChange={(e) => setCcDate(e.target.value)}
                      placeholder="e.g. Tomorrow"
                      className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-white">Preferred Time</label>
                    <input
                      type="text"
                      value={ccTime}
                      onChange={(e) => setCcTime(e.target.value)}
                      placeholder="e.g. 11:30 AM"
                      className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white"
                    />
                  </div>
                </div>

                {/* Airport / Transfer Fields */}
                {activeConcierge.requiresFlight && (
                  <div className="space-y-1">
                    <label className="font-bold text-white">Flight / Train Number</label>
                    <input
                      type="text"
                      value={ccFlightNo}
                      onChange={(e) => setCcFlightNo(e.target.value)}
                      placeholder="e.g. AI-804 / 6E-243"
                      className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white uppercase"
                    />
                  </div>
                )}

                {activeConcierge.requiresDestination && (
                  <div className="space-y-1">
                    <label className="font-bold text-white">Destination / Venue Name</label>
                    <input
                      type="text"
                      value={ccDestination}
                      onChange={(e) => setCcDestination(e.target.value)}
                      placeholder="e.g. Terminal 2, The Olive Terrace, City Palace..."
                      className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white"
                    />
                  </div>
                )}

                {/* Vehicle Selection */}
                {activeConcierge.requiresVehicle && (
                  <div className="space-y-1">
                    <label className="font-bold text-white">Vehicle Class</label>
                    <select
                      value={ccVehiclePref}
                      onChange={(e) => setCcVehiclePref(e.target.value)}
                      className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white"
                    >
                      <option value="Mercedes E-Class Executive Sedan">Mercedes E-Class Executive Sedan</option>
                      <option value="BMW 7 Series Luxury Flagship">BMW 7 Series Luxury Flagship</option>
                      <option value="Toyota Vellfire VIP Lounge MPV">Toyota Vellfire VIP Lounge MPV</option>
                    </select>
                  </div>
                )}

                {/* Number of Guests & Luggage */}
                {activeConcierge.requiresGuests && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="font-bold text-white">Number of Guests</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={ccGuests}
                        onChange={(e) => setCcGuests(Number(e.target.value))}
                        className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white"
                      />
                    </div>
                    {activeConcierge.requiresVehicle && (
                      <div className="space-y-1">
                        <label className="font-bold text-white">Luggage Count</label>
                        <input
                          type="number"
                          min={0}
                          max={8}
                          value={ccLuggageCount}
                          onChange={(e) => setCcLuggageCount(Number(e.target.value))}
                          className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Occasion details */}
                {activeConcierge.requiresOccasion && (
                  <div className="space-y-1">
                    <label className="font-bold text-white">Occasion Type</label>
                    <select
                      value={ccOccasionType}
                      onChange={(e) => setCcOccasionType(e.target.value)}
                      className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white"
                    >
                      <option value="Birthday Celebration">Birthday Celebration</option>
                      <option value="Anniversary Dinner">Anniversary Dinner</option>
                      <option value="Romantic Proposal">Romantic Proposal</option>
                      <option value="Family Gathering">Family Gathering</option>
                    </select>
                  </div>
                )}

                {/* Instructions */}
                <div className="space-y-1">
                  <label className="font-bold text-white">Special Notes / Requirements</label>
                  <textarea
                    rows={2}
                    value={ccSpecialNote}
                    onChange={(e) => setCcSpecialNote(e.target.value)}
                    placeholder="Specific requests, dietary restrictions, preferred seating..."
                    className="w-full rounded-xl bg-ink-950 border border-white/10 p-2.5 text-white placeholder-mist-500 focus:outline-none focus:border-purple-400/50"
                  />
                </div>
              </>
            )}

            <button
              type="button"
              onClick={handleConfirmConcierge}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-500 text-white font-black text-xs hover:brightness-110 active:scale-[0.99] transition-all shadow-xl"
            >
              Submit Concierge Request
            </button>
          </div>
        </GuestSheet>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: RECREATION FACILITY INFO SHEET                  */}
      {/* ======================================================== */}
      {viewingFacility && (
        <GuestSheet
          onClose={() => setViewingFacility(null)}
          title={viewingFacility.name}
        >
          <div className="space-y-4">
            <div className="relative h-44 w-full rounded-2xl overflow-hidden bg-ink-950 border border-white/10">
              <img
                src={viewingFacility.image}
                alt={viewingFacility.name}
                className="h-full w-full object-cover"
              />
              <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-ink-950/80 backdrop-blur-md border border-white/10 text-xs font-bold text-emerald-300">
                Open Access Facility
              </div>
            </div>

            <p className="text-xs text-mist-200 leading-relaxed">
              {viewingFacility.desc}
            </p>

            <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-mist-400">Operating Hours:</span>
                <span className="font-bold text-white">{viewingFacility.operatingHours}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-mist-400">Location:</span>
                <span className="font-bold text-white">{viewingFacility.location}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-mist-400">Access Rules:</span>
                <span className="font-bold text-white">{viewingFacility.ageRestriction}</span>
              </div>
            </div>

            {viewingFacility.rules && viewingFacility.rules.length > 0 && (
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-400" />
                  <span>Facility Guidelines &amp; Etiquette</span>
                </h4>
                <ul className="space-y-1 text-xs text-mist-300 list-disc list-inside">
                  {viewingFacility.rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setViewingFacility(null)}
              className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-colors"
            >
              Close
            </button>
          </div>
        </GuestSheet>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: RECREATION ACTIVITY RESERVATION SHEET           */}
      {/* ======================================================== */}
      {bookingRec && (
        <GuestSheet
          onClose={() => setBookingRec(null)}
          title={`Reserve ${bookingRec.name}`}
        >
          <div className="space-y-4">
            <div className="p-3 rounded-2xl bg-teal-400/10 border border-teal-400/30 flex items-center gap-3">
              <img
                src={bookingRec.image}
                alt={bookingRec.name}
                className="h-12 w-12 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{bookingRec.name}</p>
                <p className="text-[11px] text-teal-200">
                  {bookingRec.location} &bull;{' '}
                  {bookingRec.isComplimentary ? 'Complimentary' : `₹${bookingRec.price} / person`}
                </p>
              </div>
            </div>

            {/* Date Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-teal-400" />
                <span>Reservation Date</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRecDate('today')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold text-center transition-all ${
                    recDate === 'today'
                      ? 'bg-teal-400/20 text-teal-300 border border-teal-400/40'
                      : 'bg-white/5 text-mist-300 hover:text-white border border-white/5'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setRecDate('tomorrow')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold text-center transition-all ${
                    recDate === 'tomorrow'
                      ? 'bg-teal-400/20 text-teal-300 border border-teal-400/40'
                      : 'bg-white/5 text-mist-300 hover:text-white border border-white/5'
                  }`}
                >
                  Tomorrow
                </button>
              </div>
            </div>

            {/* Time Slot Input */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-white">Preferred Time Slot</label>
              <input
                type="text"
                value={recTimeSlot}
                onChange={(e) => setRecTimeSlot(e.target.value)}
                placeholder="e.g. 10:00 AM"
                className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>

            {/* Participants */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-white">Number of Participants</label>
              <input
                type="number"
                min={1}
                max={8}
                value={recParticipants}
                onChange={(e) => setRecParticipants(Number(e.target.value))}
                className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>

            {bookingRec.ageRestriction && (
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-[11px] text-mist-300">
                <strong>Restriction Notice:</strong> {bookingRec.ageRestriction}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-bold text-white">Special Requests / Equipment notes</label>
              <textarea
                rows={2}
                value={recSpecialNote}
                onChange={(e) => setRecSpecialNote(e.target.value)}
                placeholder="e.g. Left-handed tennis racquet, dietary needs for cooking class..."
                className="w-full rounded-xl bg-ink-950 border border-white/10 p-2.5 text-xs text-white placeholder-mist-500"
              />
            </div>

            <button
              type="button"
              onClick={handleConfirmRecreation}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-ink-950 font-black text-xs hover:brightness-110 active:scale-[0.99] transition-all shadow-xl"
            >
              Confirm Reservation &bull;{' '}
              {bookingRec.price > 0 ? `₹${bookingRec.price * recParticipants}` : 'Complimentary'}
            </button>
          </div>
        </GuestSheet>
      )}
    </div>
  );
}
