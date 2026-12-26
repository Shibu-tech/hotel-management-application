package com.hotel.backend.service;

import com.hotel.backend.dto.SlaDtos.SlaMetricsDto;
import com.hotel.backend.dto.SlaDtos.SlaRequestItemDto;
import com.hotel.backend.service.SlaCalculator.RawServiceRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class SlaCalculatorTest {

    private static Instant t(String hhmm) {
        return Instant.parse("2026-12-23T" + hhmm + ":00Z");
    }

    private RawServiceRequest towel(String id, String room, String received, String ack, String delivered, boolean cancelled) {
        return new RawServiceRequest(
                id,
                "ROOM_SERVICE",
                "RS-" + id,
                room,
                "Fresh towels",
                "Housekeeping",
                "housekeeping",
                "Housekeeping",
                ack != null ? 10L : null,
                ack != null ? "Staff A" : null,
                delivered != null ? "COMPLETED" : (ack != null ? "IN_PROGRESS" : "QUEUED"),
                false,
                false,
                cancelled,
                t(received),
                ack != null ? t(ack) : null,
                delivered != null ? t(delivered) : null,
                120, // 2 min response target
                600  // 10 min fulfilment target
        );
    }

    private List<RawServiceRequest> pdfSixRequests() {
        return List.of(
                towel("A", "204", "10:00", "10:01", "10:13", false),
                towel("B", "305", "10:02", "10:05", "10:10", false),
                towel("C", "112", "10:04", "10:06", "10:14", false),
                towel("D", "408", "10:06", null, null, false),
                towel("E", "201", "10:14", "10:15", null, false),
                towel("F", "316", "10:19", null, null, false)
        );
    }

    @Test
    @DisplayName("PDF worked example at 10:20 am matches all five metrics and exact per-request statuses")
    void pdfWorkedExampleAt1020() {
        List<SlaRequestItemDto> evaluated = SlaCalculator.evaluateAll(pdfSixRequests(), t("10:20"));
        assertEquals(6, evaluated.size());

        SlaRequestItemDto a = byId(evaluated, "A");
        SlaRequestItemDto b = byId(evaluated, "B");
        SlaRequestItemDto c = byId(evaluated, "C");
        SlaRequestItemDto d = byId(evaluated, "D");
        SlaRequestItemDto e = byId(evaluated, "E");
        SlaRequestItemDto f = byId(evaluated, "F");

        assertEquals("MET", a.responseStatus());
        assertEquals("MISSED", a.fulfilmentStatus());
        assertEquals(60L, a.responseElapsedSeconds());
        assertEquals(780L, a.fulfilmentElapsedSeconds());
        assertEquals(180L, a.overrunSeconds());
        assertTrue(a.breached());

        assertEquals("MISSED", b.responseStatus());
        assertEquals("MET", b.fulfilmentStatus());
        assertEquals(180L, b.responseElapsedSeconds());
        assertEquals(480L, b.fulfilmentElapsedSeconds());
        assertNull(b.overrunSeconds());
        assertTrue(b.breached());

        // C met BOTH deadlines exactly (2 min == 120s, 10 min == 600s)
        assertEquals("MET", c.responseStatus());
        assertEquals("MET", c.fulfilmentStatus());
        assertEquals(120L, c.responseElapsedSeconds());
        assertEquals(600L, c.fulfilmentElapsedSeconds());
        assertNull(c.overrunSeconds());
        assertFalse(c.breached());

        // D missed BOTH deadlines, counts once per SLA metric and once in combined breaches list
        assertEquals("MISSED", d.responseStatus());
        assertEquals("MISSED", d.fulfilmentStatus());
        assertEquals(840L, d.responseElapsedSeconds());
        assertEquals(840L, d.fulfilmentElapsedSeconds());
        assertEquals(240L, d.overrunSeconds());
        assertTrue(d.breached());

        assertEquals("MET", e.responseStatus());
        assertEquals("PENDING", e.fulfilmentStatus());
        assertEquals(60L, e.responseElapsedSeconds());
        assertEquals(360L, e.fulfilmentElapsedSeconds());
        assertFalse(e.breached());

        assertEquals("PENDING", f.responseStatus());
        assertEquals("PENDING", f.fulfilmentStatus());
        assertEquals(60L, f.responseElapsedSeconds());
        assertEquals(60L, f.fulfilmentElapsedSeconds());
        assertFalse(f.breached());

        SlaMetricsDto m = SlaCalculator.computeMetrics(evaluated, 95);

        // 01 Response SLA: 3 / 5 = 60%
        assertEquals(3, m.responseMetCount());
        assertEquals(2, m.responseMissedCount());
        assertEquals(5, m.responseAssessedCount());
        assertEquals(1, m.responsePendingCount());
        assertEquals(60.0, m.responseSlaPercent(), 0.001);

        // 02 Fulfilment SLA: 2 / 4 = 50%
        assertEquals(2, m.fulfilmentMetCount());
        assertEquals(2, m.fulfilmentMissedCount());
        assertEquals(4, m.fulfilmentAssessedCount());
        assertEquals(2, m.fulfilmentPendingCount());
        assertEquals(3, m.completedCount());
        assertEquals(1, m.openOverdueCount());
        assertEquals(50.0, m.fulfilmentSlaPercent(), 0.001);

        // Combined breaches list counts A, B, D once each (3 total, NOT 4)
        assertEquals(3, m.breachCount());

        // 03 Avg response time: (60 + 180 + 120 + 60) / 4 = 105s (1 min 45 sec)
        assertEquals(4, m.avgResponseCount());
        assertEquals(105.0, m.avgResponseSeconds(), 0.001);

        // 04 Avg fulfilment time: (780 + 480 + 600) / 3 = 620s (10 min 20 sec)
        assertEquals(3, m.avgFulfilmentCount());
        assertEquals(620.0, m.avgFulfilmentSeconds(), 0.001);

        // 05 Avg overrun: (180 + 240) / 2 = 210s (3 min 30 sec)
        assertEquals(2, m.missedDeadlineCount());
        assertEquals(210.0, m.avgOverrunSeconds(), 0.001);
    }

    @Test
    @DisplayName("Moving clock forward one minute to 10:21 raises D overrun to 5 min and average overrun to 4 min")
    void clockMovesForwardOneMinute() {
        List<SlaRequestItemDto> evaluated = SlaCalculator.evaluateAll(pdfSixRequests(), t("10:21"));
        SlaRequestItemDto d = byId(evaluated, "D");
        SlaRequestItemDto f = byId(evaluated, "F");

        assertEquals(300L, d.overrunSeconds());
        // F started at 10:19; at 10:21 elapsed == 120s == response target -> unfinished deadline arrived -> MISSED
        assertEquals("MISSED", f.responseStatus());

        SlaMetricsDto m = SlaCalculator.computeMetrics(evaluated, 95);
        assertEquals(240.0, m.avgOverrunSeconds(), 0.001); // (180 + 300) / 2 = 240s = 4 min
        assertEquals(50.0, m.responseSlaPercent(), 0.001); // A, C, E met (3) / 6 assessed = 50%
    }

    @Test
    @DisplayName("Zero qualifying requests produce nulls (rendered as dash) and cancelled requests are excluded")
    void emptyAndCancelledRequests() {
        List<RawServiceRequest> raws = List.of(
                towel("X", "101", "10:00", "10:05", "10:30", true)
        );
        List<SlaRequestItemDto> evaluated = SlaCalculator.evaluateAll(raws, t("10:20"));
        assertTrue(evaluated.isEmpty());

        SlaMetricsDto m = SlaCalculator.computeMetrics(evaluated, 95);
        assertNull(m.responseSlaPercent());
        assertNull(m.fulfilmentSlaPercent());
        assertNull(m.avgResponseSeconds());
        assertNull(m.avgFulfilmentSeconds());
        assertNull(m.p90FulfilmentSeconds());
        assertNull(m.avgOverrunSeconds());
        assertEquals(0, m.breachCount());
    }

    private static SlaRequestItemDto byId(List<SlaRequestItemDto> list, String id) {
        return list.stream().filter(i -> id.equals(i.id())).findFirst().orElseThrow();
    }
}
