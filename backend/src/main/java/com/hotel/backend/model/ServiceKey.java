package com.hotel.backend.model;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Canonical Master List of platform services and their cross-role module/route
 * dependency matrix.
 */
public enum ServiceKey {

        EVENT_CELEBRATION(
                        "Event Celebration",
                        "Banquets, weddings, galas, and custom celebration bookings across Guest Portal and hotel planning teams.",
                        "Celebrations & Events",
                        1,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_events_celebrations",
                                                        "Events & Celebrations Catalog",
                                                        "/guest/services/events_celebrations"),
                                        new RoleModuleSpec("GENERAL_MANAGER", null, "gm_events_config",
                                                        "Events & Celebrations Configuration", "/gm/overview"),
                                        new RoleModuleSpec("SUPERVISOR", "Food & Beverages", "sup_fnb_events",
                                                        "Banquet & Event Catering Tasks", "/supervisor/queue"),
                                        new RoleModuleSpec("FULFILLER", "Food & Beverages", "ful_fnb_events",
                                                        "Event & Celebration Execution", "/fulfiller/tasks"))),
        ROOM_SERVICE(
                        "Room Service",
                        "In-room celebrations, housekeeping room-service requests, and linen/towel refresh workflows.",
                        "Room Experience",
                        2,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_room_service",
                                                        "Room Celebration & Care", "/api/guest-auth/room-service/**"),
                                        new RoleModuleSpec("FRONT_DESK", null, "fd_guest_cleaning_requests",
                                                        "On Guest Request Cleaning Filter",
                                                        "/front-desk/rooms#guest_request"),
                                        new RoleModuleSpec("SUPERVISOR", "Housekeeping", "sup_hk_room_service",
                                                        "Housekeeping Service & Celebration Queue",
                                                        "/api/hotels/*/room-service/**"),
                                        new RoleModuleSpec("FULFILLER", "Housekeeping", "ful_hk_tasks",
                                                        "Housekeeping Task Fulfillment", "/fulfiller/tasks"))),
        DINING(
                        "Dining",
                        "In-room gourmet dining ordering, kitchen menu catalog, and Food & Beverages fulfillment pipeline.",
                        "Culinary",
                        3,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_dining", "In-Room Dining & Menu",
                                                        "/api/guest-auth/orders/**"),
                                        new RoleModuleSpec("GENERAL_MANAGER", null, "gm_dining_menu",
                                                        "Dining & Kitchen Menu Management", "/api/hotels/*/dishes/**"),
                                        new RoleModuleSpec("SUPERVISOR", "Food & Beverages", "sup_fnb_orders",
                                                        "F&B Menu & Live Orders", "/api/hotels/*/orders/**"),
                                        new RoleModuleSpec("FULFILLER", "Food & Beverages", "ful_fnb_tasks",
                                                        "Kitchen & Delivery Fulfillment", "/fulfiller/tasks"))),
        MAINTENANCE(
                        "Maintenance & Technical Support",
                        "Guest issue reporting and Engineering / Maintenance dispatch & repair queues.",
                        "Engineering",
                        4,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_maintenance",
                                                        "Maintenance & Technical Support",
                                                        "/api/guest-auth/maintenance-issues/**"),
                                        new RoleModuleSpec("SUPERVISOR", "Maintenance & Engineering", "sup_maint_queue",
                                                        "Maintenance Issue Dispatch",
                                                        "/api/hotels/*/maintenance-issues/**"),
                                        new RoleModuleSpec("FULFILLER", "Maintenance & Engineering", "ful_maint_tasks",
                                                        "Engineering Repair Queue", "/fulfiller/tasks"))),
        SPA(
                        "Spa",
                        "Wellness therapies, medical/therapy dispatch, concierge bookings, and spa staff schedules.",
                        "Wellness & Spa",
                        5,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_spa", "Spa, Concierge & Recreation",
                                                        "/guest/services/spa"),
                                        new RoleModuleSpec("SUPERVISOR", "Wellness", "sup_wellness_queue",
                                                        "Spa & Medical/Therapy Dispatch",
                                                        "/supervisor/medical_therapy"),
                                        new RoleModuleSpec("FULFILLER", "Wellness", "ful_wellness_tasks",
                                                        "Wellness & Spa Treatment Queue", "/fulfiller/tasks"))),
        FRONT_DESK_REQUEST(
                        "Front Desk Request",
                        "Direct Front Desk service tickets, guest messaging, custom request categories, and GM escalations.",
                        "Front Office",
                        6,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_front_desk_requests",
                                                        "Front Desk Requests & Messaging",
                                                        "/api/guest-auth/front-desk-requests/**"),
                                        new RoleModuleSpec("FRONT_DESK", null, "fd_requests_tab",
                                                        "Front Desk Requests Module",
                                                        "/api/hotels/*/front-desk-requests/**"),
                                        new RoleModuleSpec("GENERAL_MANAGER", null, "gm_escalations",
                                                        "GM Escalated Guest Requests", "/gm/escalations"))),
        REMINDER(
                        "Reminder",
                        "Guest wake-up calls, transfers, scheduled alarms, and Front Desk reminder notifications.",
                        "Front Office",
                        7,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_reminders",
                                                        "Reminders & Wake-Up Calls", "/api/guest-reminders/**"),
                                        new RoleModuleSpec("FRONT_DESK", null, "fd_reminders_tab",
                                                        "Front Desk Alarms & Reminders",
                                                        "/api/hotels/*/reminders/**"))),
        DND(
                        "Do Not Disturb (DND)",
                        "Live bidirectional guest privacy DND controls synchronized with Front Desk Rooms.",
                        "Room Experience",
                        8,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_dnd", "Guest Do Not Disturb Control",
                                                        "/api/guest-auth/dnd"),
                                        new RoleModuleSpec("FRONT_DESK", null, "fd_room_dnd",
                                                        "Front Desk DND Filter & Controls",
                                                        "/api/hotels/*/rooms/*/dnd"))),
        LOST_AND_FOUND(
                        "Lost and Found",
                        "Missing item reports, found item catalog, verification claims, and Front Desk custody workflows.",
                        "Custody & Desk",
                        9,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_lost_found", "Lost & Found Portal",
                                                        "/api/guest-lost-found/**"),
                                        new RoleModuleSpec("FRONT_DESK", null, "fd_lost_found_tab",
                                                        "Front Desk Lost & Found Custody",
                                                        "/api/hotels/*/lost-found/**"))),
        AI_ASSISTANT(
                        "AI Assistant",
                        "24/7 Gemini-powered Guest Portal AI Concierge widget and guided support endpoints.",
                        "Guest Concierge",
                        10,
                        List.of(
                                        new RoleModuleSpec("GUEST", null, "guest_ai_assistant",
                                                        "AI Concierge Assistant Widget",
                                                        "/api/v1/guest/help/**"))),
        SLA_MONITOR(
                        "SLA Monitor",
                        "Live response & fulfilment SLA tracking across General Manager, Supervisor, and Task Fulfiller portals.",
                        "Operations & Analytics",
                        11,
                        List.of(
                                        new RoleModuleSpec("GENERAL_MANAGER", null, "gm_sla_monitor",
                                                        "GM SLA Monitor", "/gm/sla-monitor"),
                                        new RoleModuleSpec("SUPERVISOR", null, "sup_sla_monitor",
                                                        "Supervisor SLA Monitor", "/supervisor/sla"),
                                        new RoleModuleSpec("FULFILLER", null, "ful_sla_monitor",
                                                        "Fulfiller SLA Monitor", "/fulfiller/sla")));

        public record RoleModuleSpec(
                        String roleName,
                        String departmentScope,
                        String moduleKey,
                        String moduleLabel,
                        String routePattern) {
        }

        private final String displayName;
        private final String description;
        private final String category;
        private final int sortOrder;
        private final List<RoleModuleSpec> dependencies;

        ServiceKey(
                        String displayName,
                        String description,
                        String category,
                        int sortOrder,
                        List<RoleModuleSpec> dependencies) {
                this.displayName = displayName;
                this.description = description;
                this.category = category;
                this.sortOrder = sortOrder;
                this.dependencies = dependencies;
        }

        public String getDisplayName() {
                return displayName;
        }

        public String getDescription() {
                return description;
        }

        public String getCategory() {
                return category;
        }

        public int getSortOrder() {
                return sortOrder;
        }

        public List<RoleModuleSpec> getDependencies() {
                return dependencies;
        }

        public static Optional<ServiceKey> fromKey(String raw) {
                if (raw == null || raw.isBlank())
                        return Optional.empty();
                String norm = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
                return Arrays.stream(values()).filter(k -> k.name().equals(norm)).findFirst();
        }
}
