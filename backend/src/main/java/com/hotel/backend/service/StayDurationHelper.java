package com.hotel.backend.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Month;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shared stay night-count parsing and formatting utilities for active hotel stays
 * and PostgreSQL legacy-row backfill.
 */
public final class StayDurationHelper {

    private static final Pattern NIGHTS_LABEL = Pattern.compile("(\\d+)\\s*night", Pattern.CASE_INSENSITIVE);
    private static final Pattern ANY_INT = Pattern.compile("(\\d+)");
    private static final Pattern ISO_DATE = Pattern.compile("(\\d{4})-(\\d{2})-(\\d{2})");
    private static final Pattern DAY_MON = Pattern.compile(
            "(?:^|\\s)(\\d{1,2})\\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\\s+(\\d{4}))?",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern MON_DAY_YEAR = Pattern.compile(
            "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+(\\d{1,2})(?:,\\s*(\\d{4}))?",
            Pattern.CASE_INSENSITIVE);

    private static final Map<String, Month> MONTHS = Map.ofEntries(
            Map.entry("jan", Month.JANUARY),
            Map.entry("feb", Month.FEBRUARY),
            Map.entry("mar", Month.MARCH),
            Map.entry("apr", Month.APRIL),
            Map.entry("may", Month.MAY),
            Map.entry("jun", Month.JUNE),
            Map.entry("jul", Month.JULY),
            Map.entry("aug", Month.AUGUST),
            Map.entry("sep", Month.SEPTEMBER),
            Map.entry("oct", Month.OCTOBER),
            Map.entry("nov", Month.NOVEMBER),
            Map.entry("dec", Month.DECEMBER)
    );

    private StayDurationHelper() {}

    public static int resolveNights(Integer explicitNights, String duration, String checkInDate, String checkOutDate) {
        if (explicitNights != null && explicitNights > 0) {
            return explicitNights;
        }
        LocalDate in = parseFlexibleDate(checkInDate);
        LocalDate out = parseFlexibleDate(checkOutDate);
        if (in != null && out != null) {
            long days = ChronoUnit.DAYS.between(in, out);
            if (days >= 1 && days <= 365) {
                return (int) days;
            }
            if (days < 0 && checkInDate != null && !checkInDate.matches(".*\\d{4}.*")) {
                // Year boundary wrap for weekday/day/month labels (e.g. Dec 29 -> Jan 02)
                long wrapped = ChronoUnit.DAYS.between(in, out.plusYears(1));
                if (wrapped >= 1 && wrapped <= 60) {
                    return (int) wrapped;
                }
            }
        }
        Integer fromDuration = parseNightsFromDuration(duration);
        return fromDuration != null ? fromDuration : 1;
    }

    public static Integer parseNightsFromDuration(String duration) {
        if (duration == null || duration.isBlank()) {
            return null;
        }
        Matcher m = NIGHTS_LABEL.matcher(duration);
        if (m.find()) {
            try {
                int v = Integer.parseInt(m.group(1));
                if (v > 0 && v <= 365) return v;
            } catch (NumberFormatException ignored) {}
        }
        Matcher any = ANY_INT.matcher(duration);
        if (any.find()) {
            try {
                int v = Integer.parseInt(any.group(1));
                if (v > 0 && v <= 365) return v;
            } catch (NumberFormatException ignored) {}
        }
        return null;
    }

    public static LocalDate parseFlexibleDate(String raw) {
        if (raw == null || raw.isBlank()) return null;
        Matcher iso = ISO_DATE.matcher(raw);
        if (iso.find()) {
            try {
                return LocalDate.of(
                        Integer.parseInt(iso.group(1)),
                        Integer.parseInt(iso.group(2)),
                        Integer.parseInt(iso.group(3)));
            } catch (Exception ignored) {}
        }
        Matcher dm = DAY_MON.matcher(raw);
        if (dm.find()) {
            Month month = MONTHS.get(dm.group(2).toLowerCase(Locale.ROOT));
            if (month != null) {
                int day = Integer.parseInt(dm.group(1));
                int year = dm.group(3) != null ? Integer.parseInt(dm.group(3)) : LocalDate.now().getYear();
                try {
                    return LocalDate.of(year, month, day);
                } catch (Exception ignored) {}
            }
        }
        Matcher mdy = MON_DAY_YEAR.matcher(raw);
        if (mdy.find()) {
            Month month = MONTHS.get(mdy.group(1).toLowerCase(Locale.ROOT));
            if (month != null) {
                int day = Integer.parseInt(mdy.group(2));
                int year = mdy.group(3) != null ? Integer.parseInt(mdy.group(3)) : LocalDate.now().getYear();
                try {
                    return LocalDate.of(year, month, day);
                } catch (Exception ignored) {}
            }
        }
        return null;
    }

    public static boolean datesOverlap(LocalDate aStart, LocalDate aEnd, LocalDate bStart, LocalDate bEnd) {
        if (aStart == null || aEnd == null || bStart == null || bEnd == null) {
            return true;
        }
        // Half-open [start, end): Dec 22-25 and Dec 25-30 do NOT overlap.
        return aStart.isBefore(bEnd) && bStart.isBefore(aEnd);
    }

    public static String formatDuration(int nights, Integer guestsCount) {
        int safeNights = Math.max(1, nights);
        int safeGuests = (guestsCount != null && guestsCount > 0) ? guestsCount : 1;
        return safeNights + (safeNights == 1 ? " Night" : " Nights")
                + " · " + safeGuests + (safeGuests == 1 ? " Guest" : " Guests");
    }

    public static String formatInr(BigDecimal amount) {
        return "\u20B9" + amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    public static BigDecimal parseMoney(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String clean = raw.replaceAll("[^0-9.]", "");
        if (clean.isEmpty()) return null;
        try {
            return new BigDecimal(clean).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }
}
