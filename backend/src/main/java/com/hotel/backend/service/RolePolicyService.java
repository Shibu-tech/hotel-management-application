package com.hotel.backend.service;

import com.hotel.backend.dto.RolePolicyDtos.ReorderPoliciesRequest;
import com.hotel.backend.dto.RolePolicyDtos.RolePolicyDto;
import com.hotel.backend.dto.RolePolicyDtos.UpsertPolicyRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.RolePolicy;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.RolePolicyRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
public class RolePolicyService {

    private static final Set<String> STAFF_TARGET_ROLES = Set.of("FRONT_DESK", "SUPERVISOR", "FULFILLER");

    private final RolePolicyRepository policyRepository;
    private final HotelRepository hotelRepository;
    private final FrontDeskRealtimeService realtimeService;

    public RolePolicyService(
            RolePolicyRepository policyRepository,
            HotelRepository hotelRepository,
            FrontDeskRealtimeService realtimeService) {
        this.policyRepository = policyRepository;
        this.hotelRepository = hotelRepository;
        this.realtimeService = realtimeService;
    }

    // ------------------------------------------------------------------
    // Tier 1: Super Admin -> General Manager Policies (Global or Per-Hotel)
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RolePolicyDto> listGmPolicies(Long hotelId) {
        List<RolePolicy> list = (hotelId != null)
                ? policyRepository.findGmPoliciesForHotel(hotelId)
                : policyRepository.findAllByTargetRoleOrderBySortOrder("GENERAL_MANAGER");
        return list.stream().map(RolePolicyService::toDto).toList();
    }

    @Transactional
    public RolePolicyDto createGmPolicy(UpsertPolicyRequest req, AuthenticatedUserPrincipal admin) {
        Hotel hotel = null;
        if (req.hotelId() != null) {
            hotel = hotelRepository.findById(req.hotelId())
                    .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + req.hotelId()));
        }
        String sanitized = PolicyHtmlSanitizer.sanitize(req.contentHtml());
        if (sanitized.isBlank()) {
            throw new IllegalArgumentException("Policy content cannot be empty.");
        }

        RolePolicy entity = new RolePolicy();
        entity.setHotel(hotel);
        entity.setTargetRole("GENERAL_MANAGER");
        entity.setDepartmentName(null);
        entity.setTitle(req.title().trim());
        entity.setContentHtml(sanitized);
        entity.setPublished(req.published() == null || req.published());
        entity.setSortOrder((int) policyRepository.findAllByTargetRoleOrderBySortOrder("GENERAL_MANAGER").size());
        entity.setCreatedByName(admin != null ? admin.getFullName() : "Super Admin");
        entity.setCreatedByRole(Role.ADMIN.name());

        RolePolicy saved = policyRepository.save(entity);
        publishPolicyEvent(hotel != null ? hotel.getId() : null);
        return toDto(saved);
    }

    @Transactional
    public RolePolicyDto updateGmPolicy(Long id, UpsertPolicyRequest req) {
        RolePolicy entity = policyRepository.findById(id)
                .filter(p -> "GENERAL_MANAGER".equalsIgnoreCase(p.getTargetRole()))
                .orElseThrow(() -> new ResourceNotFoundException("GM policy not found with id: " + id));
        Long oldHotelId = entity.getHotel() != null ? entity.getHotel().getId() : null;

        if (req.hotelId() != null) {
            Hotel hotel = hotelRepository.findById(req.hotelId())
                    .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + req.hotelId()));
            entity.setHotel(hotel);
        } else {
            entity.setHotel(null);
        }

        String sanitized = PolicyHtmlSanitizer.sanitize(req.contentHtml());
        if (sanitized.isBlank()) {
            throw new IllegalArgumentException("Policy content cannot be empty.");
        }
        entity.setTitle(req.title().trim());
        entity.setContentHtml(sanitized);
        if (req.published() != null) {
            entity.setPublished(req.published());
        }

        RolePolicy saved = policyRepository.save(entity);
        Long newHotelId = saved.getHotel() != null ? saved.getHotel().getId() : null;
        if (oldHotelId == null || newHotelId == null) {
            publishPolicyEvent(null);
        } else {
            publishPolicyEvent(oldHotelId);
            if (!oldHotelId.equals(newHotelId)) {
                publishPolicyEvent(newHotelId);
            }
        }
        return toDto(saved);
    }

    @Transactional
    public void reorderGmPolicies(ReorderPoliciesRequest req) {
        if (req == null || req.orderedIds() == null || req.orderedIds().isEmpty()) {
            return;
        }
        for (int i = 0; i < req.orderedIds().size(); i++) {
            Long id = req.orderedIds().get(i);
            final int order = i;
            policyRepository.findById(id)
                    .filter(p -> "GENERAL_MANAGER".equalsIgnoreCase(p.getTargetRole()))
                    .ifPresent(p -> {
                        p.setSortOrder(order);
                        policyRepository.save(p);
                    });
        }
        publishPolicyEvent(null);
    }

    @Transactional
    public void deleteGmPolicy(Long id) {
        RolePolicy entity = policyRepository.findById(id)
                .filter(p -> "GENERAL_MANAGER".equalsIgnoreCase(p.getTargetRole()))
                .orElseThrow(() -> new ResourceNotFoundException("GM policy not found with id: " + id));
        Long hotelId = entity.getHotel() != null ? entity.getHotel().getId() : null;
        policyRepository.delete(entity);
        publishPolicyEvent(hotelId);
    }

    // ------------------------------------------------------------------
    // Tier 2: General Manager -> Department & Role Policies (Hotel-Scoped)
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RolePolicyDto> listHotelStaffPolicies(String slug, String targetRole, String departmentName) {
        Hotel hotel = findHotelOrThrow(slug);
        String normRole = targetRole != null && !targetRole.isBlank() ? normalizeStaffTargetRole(targetRole) : null;
        String normDept = normalizeDepartment(departmentName);
        return policyRepository.findStaffPoliciesByHotelId(hotel.getId()).stream()
                .filter(p -> normRole == null || normRole.equalsIgnoreCase(p.getTargetRole()))
                .filter(p -> normDept == null || (p.getDepartmentName() != null && p.getDepartmentName().equalsIgnoreCase(normDept)))
                .map(RolePolicyService::toDto)
                .toList();
    }

    @Transactional
    public RolePolicyDto createHotelStaffPolicy(String slug, UpsertPolicyRequest req, AuthenticatedUserPrincipal gm) {
        Hotel hotel = findHotelOrThrow(slug);
        String targetRole = normalizeStaffTargetRole(req.targetRole());
        String dept = "FRONT_DESK".equals(targetRole) ? null : normalizeDepartment(req.departmentName());
        validateDepartmentRolePair(targetRole, dept);
        String sanitized = PolicyHtmlSanitizer.sanitize(req.contentHtml());
        if (sanitized.isBlank()) {
            throw new IllegalArgumentException("Policy content cannot be empty.");
        }

        RolePolicy entity = new RolePolicy();
        entity.setHotel(hotel);
        entity.setTargetRole(targetRole);
        entity.setDepartmentName(dept);
        entity.setTitle(req.title().trim());
        entity.setContentHtml(sanitized);
        entity.setPublished(req.published() == null || req.published());
        entity.setSortOrder(policyRepository.findStaffPoliciesByHotelId(hotel.getId()).size());
        entity.setCreatedByName(gm != null ? gm.getFullName() : "General Manager");
        entity.setCreatedByRole(gm != null && gm.getRole() != null ? gm.getRole().name() : Role.GENERAL_MANAGER.name());

        RolePolicy saved = policyRepository.save(entity);
        publishPolicyEvent(hotel.getId());
        return toDto(saved);
    }

    @Transactional
    public RolePolicyDto updateHotelStaffPolicy(String slug, Long id, UpsertPolicyRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        RolePolicy entity = policyRepository.findById(id)
                .filter(p -> p.getHotel() != null && hotel.getId().equals(p.getHotel().getId()))
                .filter(p -> STAFF_TARGET_ROLES.contains(p.getTargetRole()))
                .orElseThrow(() -> new ResourceNotFoundException("Policy not found with id: " + id));

        if (req.targetRole() != null && !req.targetRole().isBlank()) {
            entity.setTargetRole(normalizeStaffTargetRole(req.targetRole()));
        }
        entity.setDepartmentName(
                "FRONT_DESK".equals(entity.getTargetRole()) ? null : normalizeDepartment(req.departmentName())
        );
        validateDepartmentRolePair(entity.getTargetRole(), entity.getDepartmentName());

        String sanitized = PolicyHtmlSanitizer.sanitize(req.contentHtml());
        if (sanitized.isBlank()) {
            throw new IllegalArgumentException("Policy content cannot be empty.");
        }
        entity.setTitle(req.title().trim());
        entity.setContentHtml(sanitized);
        if (req.published() != null) {
            entity.setPublished(req.published());
        }

        RolePolicy saved = policyRepository.save(entity);
        publishPolicyEvent(hotel.getId());
        return toDto(saved);
    }

    @Transactional
    public void reorderHotelStaffPolicies(String slug, ReorderPoliciesRequest req) {
        Hotel hotel = findHotelOrThrow(slug);
        if (req == null || req.orderedIds() == null || req.orderedIds().isEmpty()) {
            return;
        }
        for (int i = 0; i < req.orderedIds().size(); i++) {
            Long id = req.orderedIds().get(i);
            final int order = i;
            policyRepository.findById(id)
                    .filter(p -> p.getHotel() != null && hotel.getId().equals(p.getHotel().getId()))
                    .filter(p -> STAFF_TARGET_ROLES.contains(p.getTargetRole()))
                    .ifPresent(p -> {
                        p.setSortOrder(order);
                        policyRepository.save(p);
                    });
        }
        publishPolicyEvent(hotel.getId());
    }

    @Transactional
    public void deleteHotelStaffPolicy(String slug, Long id) {
        Hotel hotel = findHotelOrThrow(slug);
        RolePolicy entity = policyRepository.findById(id)
                .filter(p -> p.getHotel() != null && hotel.getId().equals(p.getHotel().getId()))
                .filter(p -> STAFF_TARGET_ROLES.contains(p.getTargetRole()))
                .orElseThrow(() -> new ResourceNotFoundException("Policy not found with id: " + id));
        policyRepository.delete(entity);
        publishPolicyEvent(hotel.getId());
    }

    // ------------------------------------------------------------------
    // Delivery: Active User's Published Policies (Profile Dropdown Popover)
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RolePolicyDto> getMyPublishedPolicies(AuthenticatedUserPrincipal user) {
        if (user == null || user.getRole() == null) {
            throw new AccessDeniedException("Authentication required.");
        }
        if (user.getRole() == Role.ADMIN || user.getRole() == Role.GUEST) {
            return List.of();
        }
        Long hotelId = user.getHotelId();
        if (hotelId == null) {
            return List.of();
        }

        if (user.getRole() == Role.GENERAL_MANAGER) {
            return policyRepository.findPublishedGmPoliciesForHotel(hotelId).stream()
                    .map(RolePolicyService::toDto)
                    .toList();
        }

        String userRole = user.getRole().name();
        String userDept = normalizeDepartment(user.getDepartmentName());
        return policyRepository.findPublishedByHotelIdAndTargetRole(hotelId, userRole).stream()
                .filter(p -> {
                    String policyDept = normalizeDepartment(p.getDepartmentName());
                    if (policyDept == null) {
                        return true;
                    }
                    return userDept != null && departmentsMatch(policyDept, userDept);
                })
                .map(RolePolicyService::toDto)
                .toList();
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private void publishPolicyEvent(Long hotelId) {
        if (hotelId != null) {
            realtimeService.publishHotelEvent(hotelId, "POLICY_UPDATED", null);
            return;
        }
        // Global GM policy change broadcasts to all active hotels
        hotelRepository.findAll().forEach(h -> {
            if (h.getId() != null) {
                realtimeService.publishHotelEvent(h.getId(), "POLICY_UPDATED", null);
            }
        });
    }

    private Hotel findHotelOrThrow(String slug) {
        String normalized = slug != null ? slug.trim().toLowerCase(Locale.ROOT) : "";
        return hotelRepository.findBySlug(normalized)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private static String normalizeStaffTargetRole(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Target role is required (FRONT_DESK, SUPERVISOR, or FULFILLER).");
        }
        String norm = raw.trim().toUpperCase(Locale.ROOT).replace(' ', '_').replace('-', '_');
        if (!STAFF_TARGET_ROLES.contains(norm)) {
            throw new IllegalArgumentException("Target role must be FRONT_DESK, SUPERVISOR, or FULFILLER.");
        }
        return norm;
    }

    private static void validateDepartmentRolePair(String targetRole, String departmentName) {
        if (departmentName == null || departmentName.isBlank()) {
            return;
        }
        String lower = departmentName.trim().toLowerCase(Locale.ROOT);
        boolean isDining = lower.contains("dining") || lower.contains("food") || lower.contains("f&b");
        boolean isSpa = lower.contains("spa") || lower.contains("wellness");
        if (("FULFILLER".equalsIgnoreCase(targetRole) && isDining)
                || ("SUPERVISOR".equalsIgnoreCase(targetRole) && isSpa)) {
            throw new IllegalArgumentException(
                    "Invalid policy target: " + targetRole + " is not permitted for department '" + departmentName + "'.");
        }
    }

    private static String normalizeDepartment(String raw) {
        if (raw == null || raw.isBlank() || "all".equalsIgnoreCase(raw.trim())) {
            return null;
        }
        return raw.trim();
    }

    private static boolean departmentsMatch(String a, String b) {
        String la = a.toLowerCase(Locale.ROOT);
        String lb = b.toLowerCase(Locale.ROOT);
        if (la.equals(lb)) return true;
        if (la.contains("housekeep") && lb.contains("housekeep")) return true;
        if ((la.contains("maint") || la.contains("eng")) && (lb.contains("maint") || lb.contains("eng"))) return true;
        if ((la.contains("dining") || la.contains("food") || la.contains("f&b")) && (lb.contains("dining") || lb.contains("food") || lb.contains("f&b"))) return true;
        return (la.contains("spa") || la.contains("wellness")) && (lb.contains("spa") || lb.contains("wellness"));
    }

    public static RolePolicyDto toDto(RolePolicy p) {
        Hotel h = p.getHotel();
        return new RolePolicyDto(
                p.getId(),
                h != null ? h.getId() : null,
                h != null ? h.getName() : null,
                h != null ? h.getSlug() : null,
                p.getTargetRole(),
                p.getDepartmentName(),
                p.getTitle(),
                p.getContentHtml(),
                p.getSortOrder(),
                p.isPublished(),
                p.getCreatedByName(),
                p.getCreatedByRole(),
                p.getCreatedAt(),
                p.getUpdatedAt()
        );
    }
}
