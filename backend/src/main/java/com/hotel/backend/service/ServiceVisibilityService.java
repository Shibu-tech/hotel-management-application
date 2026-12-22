package com.hotel.backend.service;

import com.hotel.backend.dto.GuestSessionResponse;
import com.hotel.backend.dto.ServiceVisibilityDtos.*;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.HotelServicePermission;
import com.hotel.backend.model.PlatformService;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.RoleServiceMapping;
import com.hotel.backend.model.ServiceKey;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.HotelServicePermissionRepository;
import com.hotel.backend.repository.PlatformServiceRepository;
import com.hotel.backend.repository.RoleServiceMappingRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Service
public class ServiceVisibilityService {

    private static final long CACHE_TTL_MS = 15_000L;
    private static final Set<ServiceKey> ROLE_GATING_SERVICES = EnumSet.of(
            ServiceKey.ROOM_SERVICE,
            ServiceKey.DINING,
            ServiceKey.MAINTENANCE,
            ServiceKey.SPA
    );

    private record CachedHotelServices(long expiresAtMs, Map<ServiceKey, Boolean> effectiveMap) {}

    private final PlatformServiceRepository platformServiceRepository;
    private final HotelServicePermissionRepository permissionRepository;
    private final RoleServiceMappingRepository mappingRepository;
    private final HotelRepository hotelRepository;
    private final UserRepository userRepository;
    private final GuestAuthService guestAuthService;
    private final FrontDeskRealtimeService realtimeService;
    private final TransactionTemplate requiresNewTx;
    private final Object catalogSeedLock = new Object();
    private final ConcurrentHashMap<Long, CachedHotelServices> hotelServiceCache = new ConcurrentHashMap<>();

    public ServiceVisibilityService(
            PlatformServiceRepository platformServiceRepository,
            HotelServicePermissionRepository permissionRepository,
            RoleServiceMappingRepository mappingRepository,
            HotelRepository hotelRepository,
            UserRepository userRepository,
            GuestAuthService guestAuthService,
            FrontDeskRealtimeService realtimeService,
            PlatformTransactionManager transactionManager) {
        this.platformServiceRepository = platformServiceRepository;
        this.permissionRepository = permissionRepository;
        this.mappingRepository = mappingRepository;
        this.hotelRepository = hotelRepository;
        this.userRepository = userRepository;
        this.guestAuthService = guestAuthService;
        this.realtimeService = realtimeService;
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.requiresNewTx = template;
    }

    private volatile boolean catalogSeeded = false;

    @EventListener(ApplicationReadyEvent.class)
    public void seedCatalogOnStartup() {
        ensureCatalogSeeded();
    }

    /** Ensures all Master Services and their canonical role-module dependency mappings exist in DB. */
    public void ensureCatalogSeeded() {
        synchronized (catalogSeedLock) {
            if (catalogSeeded && platformServiceRepository.count() == ServiceKey.values().length) {
                return;
            }
            try {
                requiresNewTx.executeWithoutResult(status -> seedCatalogInNewTransaction());
            } catch (DataIntegrityViolationException ignored) {
                // Another concurrent instance seeded the catalog rows first; safe to continue.
            }
            catalogSeeded = true;
        }
    }

    private void seedCatalogInNewTransaction() {
        Set<String> validKeys = Arrays.stream(ServiceKey.values())
                .map(Enum::name)
                .collect(Collectors.toSet());

        List<PlatformService> existing = platformServiceRepository.findAll();
        List<PlatformService> obsoleteServices = existing.stream()
                .filter(p -> !validKeys.contains(p.getServiceKey()))
                .toList();
        if (!obsoleteServices.isEmpty()) {
            Set<String> obsoleteKeys = obsoleteServices.stream()
                    .map(PlatformService::getServiceKey)
                    .collect(Collectors.toSet());
            permissionRepository.deleteByServiceKeyIn(obsoleteKeys);
            permissionRepository.flush();
            platformServiceRepository.deleteAllInBatch(obsoleteServices);
            platformServiceRepository.flush();
        }

        Map<String, PlatformService> byKey = existing.stream()
                .filter(p -> validKeys.contains(p.getServiceKey()))
                .collect(Collectors.toMap(PlatformService::getServiceKey, p -> p, (a, b) -> a));

        List<PlatformService> missingServices = new ArrayList<>();
        for (ServiceKey key : ServiceKey.values()) {
            if (!byKey.containsKey(key.name())) {
                missingServices.add(new PlatformService(
                        key.name(),
                        key.getDisplayName(),
                        key.getDescription(),
                        key.getCategory(),
                        key.getSortOrder(),
                        true
                ));
            }
        }
        if (!missingServices.isEmpty()) {
            platformServiceRepository.saveAllAndFlush(missingServices);
        }

        List<RoleServiceMapping> allMappings = mappingRepository.findAllByOrderByIdAsc();
        List<RoleServiceMapping> obsoleteMappings = allMappings.stream()
                .filter(m -> !validKeys.contains(m.getServiceKey()))
                .toList();
        if (!obsoleteMappings.isEmpty()) {
            mappingRepository.deleteAllInBatch(obsoleteMappings);
            mappingRepository.flush();
        }

        Set<String> existingMappingKeys = allMappings.stream()
                .filter(m -> validKeys.contains(m.getServiceKey()))
                .map(m -> m.getServiceKey() + "|" + m.getRoleName() + "|" + m.getModuleKey())
                .collect(Collectors.toSet());

        List<RoleServiceMapping> missingMappings = new ArrayList<>();
        for (ServiceKey key : ServiceKey.values()) {
            for (ServiceKey.RoleModuleSpec dep : key.getDependencies()) {
                String composite = key.name() + "|" + dep.roleName() + "|" + dep.moduleKey();
                if (!existingMappingKeys.contains(composite)) {
                    missingMappings.add(new RoleServiceMapping(
                            key.name(),
                            dep.roleName(),
                            dep.departmentScope(),
                            dep.moduleKey(),
                            dep.moduleLabel(),
                            dep.routePattern()
                    ));
                    existingMappingKeys.add(composite);
                }
            }
        }
        if (!missingMappings.isEmpty()) {
            mappingRepository.saveAllAndFlush(missingMappings);
        }
    }

    @Transactional
    public void provisionDefaultsForHotel(Hotel hotel) {
        if (hotel == null || hotel.getId() == null) return;
        ensureCatalogSeeded();
        List<HotelServicePermission> current = permissionRepository.findByHotelIdOrderByIdAsc(hotel.getId());
        Set<String> existingKeys = current.stream()
                .map(HotelServicePermission::getServiceKey)
                .collect(Collectors.toSet());
        List<HotelServicePermission> missing = new ArrayList<>();
        for (ServiceKey key : ServiceKey.values()) {
            if (!existingKeys.contains(key.name())) {
                missing.add(new HotelServicePermission(hotel, key.name(), true, true, "System"));
            }
        }
        if (!missing.isEmpty()) {
            permissionRepository.saveAll(missing);
        }
    }

    private Map<String, HotelServicePermission> ensureHotelPermissions(Hotel hotel) {
        synchronized (("hsp-lock-" + hotel.getId()).intern()) {
            List<HotelServicePermission> existing = permissionRepository.findByHotelIdOrderByIdAsc(hotel.getId());
            Map<String, HotelServicePermission> map = new LinkedHashMap<>();
            for (HotelServicePermission p : existing) {
                map.put(p.getServiceKey(), p);
            }
            boolean hasMissing = false;
            for (ServiceKey key : ServiceKey.values()) {
                if (!map.containsKey(key.name())) {
                    hasMissing = true;
                    break;
                }
            }
            if (!hasMissing) {
                return map;
            }
            try {
                requiresNewTx.executeWithoutResult(status -> {
                    List<HotelServicePermission> current = permissionRepository.findByHotelIdOrderByIdAsc(hotel.getId());
                    Set<String> existingKeys = current.stream()
                            .map(HotelServicePermission::getServiceKey)
                            .collect(Collectors.toSet());
                    List<HotelServicePermission> missing = new ArrayList<>();
                    for (ServiceKey key : ServiceKey.values()) {
                        if (!existingKeys.contains(key.name())) {
                            missing.add(new HotelServicePermission(hotel, key.name(), true, true, "System"));
                        }
                    }
                    if (!missing.isEmpty()) {
                        permissionRepository.saveAllAndFlush(missing);
                    }
                });
            } catch (DataIntegrityViolationException ignored) {
                // Concurrent thread/instance inserted the same hotel_service_permissions rows; re-read below.
            }
            List<HotelServicePermission> committed = permissionRepository.findByHotelIdOrderByIdAsc(hotel.getId());
            Map<String, HotelServicePermission> result = new LinkedHashMap<>();
            for (HotelServicePermission p : committed) {
                result.put(p.getServiceKey(), p);
            }
            return result;
        }
    }

    // -------------------------------------------------------------------------
    // 1. SUPER ADMIN LEVEL (Global Kill-Switch & Per-Hotel Service Assignment)
    // -------------------------------------------------------------------------

    @Transactional
    public List<PlatformServiceDto> getGlobalServicesForAdmin() {
        ensureCatalogSeeded();
        List<PlatformService> all = platformServiceRepository.findAllByOrderBySortOrderAsc();
        Map<String, List<RoleDependencyDto>> depsByKey = groupDependenciesByService();
        return all.stream()
                .map(ps -> new PlatformServiceDto(
                        ps.getServiceKey(),
                        ps.getDisplayName(),
                        ps.getDescription(),
                        ps.getCategory(),
                        ps.getSortOrder(),
                        ps.isGloballyEnabled(),
                        depsByKey.getOrDefault(ps.getServiceKey(), List.of())
                ))
                .toList();
    }

    @Transactional
    public PlatformServiceDto setGlobalServiceEnabled(String rawKey, boolean enabled, String actor) {
        ServiceKey key = ServiceKey.fromKey(rawKey)
                .orElseThrow(() -> new IllegalArgumentException("Unknown service key: " + rawKey));
        ensureCatalogSeeded();
        PlatformService ps = platformServiceRepository.findById(key.name())
                .orElseThrow(() -> new ResourceNotFoundException("Service not found: " + key.name()));
        ps.setGloballyEnabled(enabled);
        ps.setUpdatedBy(actor);
        PlatformService saved = platformServiceRepository.saveAndFlush(ps);
        hotelServiceCache.clear();

        if (!enabled && ROLE_GATING_SERVICES.contains(key)) {
            revokeSessionsForDisabledService(null, key);
        }

        // Broadcast real-time cascade across every active hotel portal (GM, Staff & Guest)
        for (Hotel h : hotelRepository.findAll()) {
            realtimeService.publishHotelEventAfterCommit(h.getId(), "SERVICES_UPDATED", null);
        }

        return new PlatformServiceDto(
                saved.getServiceKey(),
                saved.getDisplayName(),
                saved.getDescription(),
                saved.getCategory(),
                saved.getSortOrder(),
                saved.isGloballyEnabled(),
                groupDependenciesByService().getOrDefault(saved.getServiceKey(), List.of())
        );
    }

    @Transactional
    public List<HotelServiceControlDto> getHotelServicesForAdmin(Long hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
        return buildHotelMatrix(hotel);
    }

    @Transactional
    public HotelServiceControlDto setHotelSuperAdminAllowed(Long hotelId, String rawKey, boolean allowed, String actor) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
        ServiceKey key = ServiceKey.fromKey(rawKey)
                .orElseThrow(() -> new IllegalArgumentException("Unknown service key: " + rawKey));
        ensureCatalogSeeded();
        Map<String, HotelServicePermission> perms = ensureHotelPermissions(hotel);
        HotelServicePermission perm = perms.get(key.name());
        perm.setSuperAdminAllowed(allowed);
        perm.setUpdatedBy(actor);
        permissionRepository.saveAndFlush(perm);
        hotelServiceCache.remove(hotel.getId());

        if (!allowed && ROLE_GATING_SERVICES.contains(key)) {
            revokeSessionsForDisabledService(hotel.getId(), key);
        }

        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "SERVICES_UPDATED", null);
        return buildHotelMatrix(hotel).stream()
                .filter(dto -> dto.serviceKey().equals(key.name()))
                .findFirst()
                .orElseThrow();
    }

    @Transactional
    public List<HotelServiceControlDto> bulkAssignHotelServices(Long hotelId, List<String> allowedKeys, String actor) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
        ensureCatalogSeeded();
        Map<String, HotelServicePermission> perms = ensureHotelPermissions(hotel);

        Set<String> allowedSet = new HashSet<>();
        if (allowedKeys != null) {
            for (String raw : allowedKeys) {
                ServiceKey.fromKey(raw).ifPresent(k -> allowedSet.add(k.name()));
            }
        }
        for (HotelServicePermission perm : perms.values()) {
            boolean nextAllowed = allowedSet.contains(perm.getServiceKey());
            perm.setSuperAdminAllowed(nextAllowed);
            perm.setUpdatedBy(actor);
            permissionRepository.save(perm);
            if (!nextAllowed) {
                ServiceKey.fromKey(perm.getServiceKey())
                        .filter(ROLE_GATING_SERVICES::contains)
                        .ifPresent(k -> revokeSessionsForDisabledService(hotel.getId(), k));
            }
        }
        permissionRepository.flush();
        hotelServiceCache.remove(hotel.getId());
        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "SERVICES_UPDATED", null);
        return buildHotelMatrix(hotel);
    }

    // -------------------------------------------------------------------------
    // 2. GENERAL MANAGER LEVEL (Hotel-Scoped Toggles for Permitted Services)
    // -------------------------------------------------------------------------

    @Transactional
    public List<HotelServiceControlDto> getHotelServicesForGm(String slug, AuthenticatedUserPrincipal principal) {
        Hotel hotel = requireHotelStaffAccess(slug, principal, true);
        // Strict rule: GM ONLY sees services enabled globally AND allowed to their hotel by Super Admin
        return buildHotelMatrix(hotel).stream()
                .filter(HotelServiceControlDto::gmVisible)
                .toList();
    }

    @Transactional
    public HotelServiceControlDto setHotelGmEnabled(
            String slug,
            String rawKey,
            boolean enabled,
            AuthenticatedUserPrincipal principal) {
        Hotel hotel = requireHotelStaffAccess(slug, principal, true);
        ServiceKey key = ServiceKey.fromKey(rawKey)
                .orElseThrow(() -> new IllegalArgumentException("Unknown service key: " + rawKey));
        ensureCatalogSeeded();
        PlatformService ps = platformServiceRepository.findById(key.name())
                .orElseThrow(() -> new ResourceNotFoundException("Service not found: " + key.name()));
        Map<String, HotelServicePermission> perms = ensureHotelPermissions(hotel);
        HotelServicePermission perm = perms.get(key.name());

        if (!ps.isGloballyEnabled()) {
            throw new AccessDeniedException(
                    "Service '" + ps.getDisplayName() + "' is globally disabled by the Super Admin.");
        }
        if (!perm.isSuperAdminAllowed()) {
            throw new AccessDeniedException(
                    "Service '" + ps.getDisplayName() + "' is not assigned to this hotel by the Super Admin.");
        }

        perm.setGmEnabled(enabled);
        perm.setUpdatedBy(principal != null ? principal.getEmail() : "General Manager");
        permissionRepository.saveAndFlush(perm);
        hotelServiceCache.remove(hotel.getId());

        if (!enabled && ROLE_GATING_SERVICES.contains(key)) {
            revokeSessionsForDisabledService(hotel.getId(), key);
        }

        realtimeService.publishHotelEventAfterCommit(hotel.getId(), "SERVICES_UPDATED", null);
        return buildHotelMatrix(hotel).stream()
                .filter(dto -> dto.serviceKey().equals(key.name()))
                .findFirst()
                .orElseThrow();
    }

    // -------------------------------------------------------------------------
    // 3. CROSS-ROLE & GUEST PORTAL EFFECTIVE CASCADE RESOLUTION
    // -------------------------------------------------------------------------

    @Transactional
    public EffectiveServicesResponse getEffectiveServicesForStaff(String slug, AuthenticatedUserPrincipal principal) {
        Hotel hotel = requireHotelStaffAccess(slug, principal, false);
        String roleName = principal != null && principal.getRole() != null
                ? principal.getRole().name()
                : Role.FRONT_DESK.name();
        String dept = principal != null ? principal.getDepartmentName() : null;
        return buildEffectiveResponse(hotel, roleName, dept, principal != null && principal.getRole() == Role.GENERAL_MANAGER);
    }

    @Transactional
    public EffectiveServicesResponse getEffectiveServicesForGuest(String guestToken) {
        GuestSessionResponse session = guestAuthService.verifyGuestSession(guestToken);
        Hotel hotel = hotelRepository.findById(session.getHotelId())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found."));
        return buildEffectiveResponse(hotel, "GUEST", null, false);
    }

    @Transactional
    public EffectiveServicesResponse getPublicEffectiveServices(String slug) {
        Hotel hotel = hotelRepository.findBySlug(slug.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
        return buildEffectiveResponse(hotel, "GUEST", null, false);
    }

    @Transactional
    public boolean isServiceEnabledForHotel(Long hotelId, ServiceKey key) {
        if (hotelId == null || key == null) return false;
        ensureCatalogSeeded();
        PlatformService ps = platformServiceRepository.findById(key.name()).orElse(null);
        if (ps == null || !ps.isGloballyEnabled()) {
            return false;
        }
        Hotel hotel = hotelRepository.findById(hotelId).orElse(null);
        if (hotel == null) return false;
        HotelServicePermission perm = ensureHotelPermissions(hotel).get(key.name());
        return perm != null && perm.isSuperAdminAllowed() && perm.isGmEnabled();
    }

    @Transactional
    public void assertServiceEnabled(Long hotelId, ServiceKey key) {
        if (!isServiceEnabledForHotel(hotelId, key)) {
            throw new AccessDeniedException(
                    "Service '" + key.getDisplayName() + "' is disabled for this property.");
        }
    }

    @Transactional
    public void assertServiceEnabledBySlug(String slug, ServiceKey key) {
        if (slug == null || slug.isBlank()) return;
        Hotel hotel = hotelRepository.findBySlug(slug.trim().toLowerCase(Locale.ROOT)).orElse(null);
        if (hotel != null) {
            assertServiceEnabled(hotel.getId(), key);
        }
    }

    // -------------------------------------------------------------------------
    // 4. STRICT SERVICE-TO-ROLE DEPENDENCY GATING
    // -------------------------------------------------------------------------

    /**
     * Maps department-scoped staff roles to the master department service that governs them.
     * Front Desk, General Manager, Admin, and Guest roles are NEVER disabled by sub-module toggles.
     */
    public static Optional<ServiceKey> resolveRequiredServiceForRole(Role role, String departmentName) {
        if (role != Role.SUPERVISOR && role != Role.FULFILLER) {
            return Optional.empty();
        }
        if (departmentName == null || departmentName.isBlank()) {
            return Optional.empty();
        }
        String norm = departmentName.trim().toLowerCase(Locale.ROOT);
        if (norm.contains("house") || norm.contains("room service") || norm.contains("room_service")) {
            return Optional.of(ServiceKey.ROOM_SERVICE);
        }
        if (norm.contains("dining") || norm.contains("food") || norm.contains("bev") || norm.contains("f&b")) {
            return role == Role.SUPERVISOR ? Optional.of(ServiceKey.DINING) : Optional.empty();
        }
        if (norm.contains("maint") || norm.contains("eng")) {
            return Optional.of(ServiceKey.MAINTENANCE);
        }
        if (norm.contains("spa") || norm.contains("well")) {
            return role == Role.FULFILLER ? Optional.of(ServiceKey.SPA) : Optional.empty();
        }
        return Optional.empty();
    }

    @Transactional(readOnly = true)
    public Map<ServiceKey, Boolean> getEffectiveServiceMapCached(Long hotelId) {
        if (hotelId == null) {
            return Map.of();
        }
        long now = System.currentTimeMillis();
        CachedHotelServices cached = hotelServiceCache.get(hotelId);
        if (cached != null && cached.expiresAtMs() > now) {
            return cached.effectiveMap();
        }
        Map<String, Boolean> globalByKey = new HashMap<>();
        for (PlatformService ps : platformServiceRepository.findAll()) {
            globalByKey.put(ps.getServiceKey(), ps.isGloballyEnabled());
        }
        Map<String, HotelServicePermission> permsByKey = new HashMap<>();
        for (HotelServicePermission p : permissionRepository.findByHotelIdOrderByIdAsc(hotelId)) {
            permsByKey.put(p.getServiceKey(), p);
        }
        Map<ServiceKey, Boolean> effective = new EnumMap<>(ServiceKey.class);
        for (ServiceKey key : ServiceKey.values()) {
            boolean globalOn = globalByKey.getOrDefault(key.name(), true);
            HotelServicePermission perm = permsByKey.get(key.name());
            boolean saAllowed = perm == null || perm.isSuperAdminAllowed();
            boolean gmOn = perm == null || perm.isGmEnabled();
            effective.put(key, globalOn && saAllowed && gmOn);
        }
        hotelServiceCache.put(hotelId, new CachedHotelServices(now + CACHE_TTL_MS, effective));
        return effective;
    }

    @Transactional(readOnly = true)
    public Optional<ServiceKey> getDisabledServiceForRole(Long hotelId, Role role, String departmentName) {
        if (hotelId == null) {
            return Optional.empty();
        }
        Optional<ServiceKey> required = resolveRequiredServiceForRole(role, departmentName);
        if (required.isEmpty()) {
            return Optional.empty();
        }
        Map<ServiceKey, Boolean> map = getEffectiveServiceMapCached(hotelId);
        boolean enabled = map.getOrDefault(required.get(), true);
        return enabled ? Optional.empty() : required;
    }

    @Transactional(readOnly = true)
    public boolean isStaffRolePermitted(Long hotelId, Role role, String departmentName) {
        return getDisabledServiceForRole(hotelId, role, departmentName).isEmpty();
    }

    private void revokeSessionsForDisabledService(Long hotelId, ServiceKey key) {
        List<User> candidates;
        if (hotelId != null) {
            candidates = userRepository.findByHotelIdWithDepartment(hotelId);
        } else {
            candidates = new ArrayList<>();
            for (Hotel h : hotelRepository.findAll()) {
                candidates.addAll(userRepository.findByHotelIdWithDepartment(h.getId()));
            }
        }
        List<User> toUpdate = new ArrayList<>();
        for (User u : candidates) {
            if (!u.isActive()) continue;
            String deptName = u.getDepartment() != null ? u.getDepartment().getName() : null;
            Optional<ServiceKey> required = resolveRequiredServiceForRole(u.getRole(), deptName);
            if (required.isPresent() && required.get() == key) {
                u.incrementTokenVersion();
                toUpdate.add(u);
            }
        }
        if (!toUpdate.isEmpty()) {
            userRepository.saveAll(toUpdate);
        }
    }

    // -------------------------------------------------------------------------
    // INTERNAL HELPERS
    // -------------------------------------------------------------------------

    private List<HotelServiceControlDto> buildHotelMatrix(Hotel hotel) {
        ensureCatalogSeeded();
        Map<String, HotelServicePermission> perms = ensureHotelPermissions(hotel);
        List<PlatformService> services = platformServiceRepository.findAllByOrderBySortOrderAsc();
        Map<String, List<RoleDependencyDto>> deps = groupDependenciesByService();

        List<HotelServiceControlDto> result = new ArrayList<>();
        for (PlatformService ps : services) {
            HotelServicePermission p = perms.get(ps.getServiceKey());
            boolean globalOn = ps.isGloballyEnabled();
            boolean saAllowed = p == null || p.isSuperAdminAllowed();
            boolean gmOn = p == null || p.isGmEnabled();
            boolean gmVisible = globalOn && saAllowed;
            boolean effective = globalOn && saAllowed && gmOn;

            result.add(new HotelServiceControlDto(
                    ps.getServiceKey(),
                    ps.getDisplayName(),
                    ps.getDescription(),
                    ps.getCategory(),
                    ps.getSortOrder(),
                    globalOn,
                    saAllowed,
                    gmVisible,
                    gmOn,
                    effective,
                    deps.getOrDefault(ps.getServiceKey(), List.of())
            ));
        }
        return result;
    }

    private EffectiveServicesResponse buildEffectiveResponse(
            Hotel hotel,
            String roleName,
            String departmentName,
            boolean filterMatrixForGm) {
        List<HotelServiceControlDto> matrix = buildHotelMatrix(hotel);
        Map<String, Boolean> servicesMap = new LinkedHashMap<>();
        List<String> enabledKeys = new ArrayList<>();
        List<String> allowedModules = new ArrayList<>();
        List<String> hiddenModules = new ArrayList<>();

        for (HotelServiceControlDto dto : matrix) {
            servicesMap.put(dto.serviceKey(), dto.effectiveEnabled());
            if (dto.effectiveEnabled()) {
                enabledKeys.add(dto.serviceKey());
            }
            for (RoleDependencyDto dep : dto.dependencies()) {
                if (matchesRoleAndDept(dep, roleName, departmentName)) {
                    if (dto.effectiveEnabled()) {
                        allowedModules.add(dep.moduleKey());
                    } else {
                        hiddenModules.add(dep.moduleKey());
                    }
                }
            }
        }

        List<HotelServiceControlDto> visibleMatrix = filterMatrixForGm
                ? matrix.stream().filter(HotelServiceControlDto::gmVisible).toList()
                : matrix;

        return new EffectiveServicesResponse(
                hotel.getId(),
                hotel.getSlug(),
                roleName,
                departmentName,
                enabledKeys,
                servicesMap,
                allowedModules,
                hiddenModules,
                visibleMatrix
        );
    }

    private static boolean matchesRoleAndDept(RoleDependencyDto dep, String roleName, String departmentName) {
        if (!Objects.equals(dep.roleName(), roleName)) {
            return false;
        }
        if (dep.departmentScope() == null || dep.departmentScope().isBlank()) {
            return true;
        }
        if (departmentName == null || departmentName.isBlank()) {
            return false;
        }
        String scope = normalizeDept(dep.departmentScope());
        String actual = normalizeDept(departmentName);
        return scope.equals(actual);
    }

    private static String normalizeDept(String raw) {
        String lower = raw.toLowerCase(Locale.ROOT);
        if (lower.contains("house")) return "HOUSEKEEPING";
        if (lower.contains("maint") || lower.contains("eng")) return "MAINTENANCE";
        if (lower.contains("well") || lower.contains("spa")) return "WELLNESS";
        if (lower.contains("food") || lower.contains("bev") || lower.contains("dining") || lower.contains("f&b")) {
            return "FNB";
        }
        return lower.trim();
    }

    private Map<String, List<RoleDependencyDto>> groupDependenciesByService() {
        List<RoleServiceMapping> all = mappingRepository.findAllByOrderByIdAsc();
        Map<String, List<RoleDependencyDto>> grouped = new LinkedHashMap<>();
        for (RoleServiceMapping m : all) {
            grouped.computeIfAbsent(m.getServiceKey(), k -> new ArrayList<>())
                    .add(new RoleDependencyDto(
                            m.getRoleName(),
                            m.getDepartmentScope(),
                            m.getModuleKey(),
                            m.getModuleLabel(),
                            m.getRoutePattern()
                    ));
        }
        return grouped;
    }

    private Hotel requireHotelStaffAccess(String slug, AuthenticatedUserPrincipal principal, boolean gmOnly) {
        if (principal == null || !principal.isActive()) {
            throw new AccessDeniedException("Authentication required.");
        }
        String cleanSlug = slug.trim().toLowerCase(Locale.ROOT);
        Hotel hotel = hotelRepository.findBySlug(cleanSlug)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
        if (principal.getRole() != Role.ADMIN) {
            if (principal.getHotelId() == null || !Objects.equals(principal.getHotelId(), hotel.getId())) {
                throw new AccessDeniedException("Cross-hotel service access is prohibited.");
            }
        }
        if (gmOnly && principal.getRole() != Role.GENERAL_MANAGER && principal.getRole() != Role.ADMIN) {
            throw new AccessDeniedException("Only General Manager or Super Admin can modify hotel service toggles.");
        }
        return hotel;
    }
}
