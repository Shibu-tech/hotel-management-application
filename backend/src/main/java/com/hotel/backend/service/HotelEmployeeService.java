package com.hotel.backend.service;

import com.hotel.backend.dto.CreateEmployeeRequest;
import com.hotel.backend.dto.EmployeeCredentialResponse;
import com.hotel.backend.dto.EmployeeDto;
import com.hotel.backend.dto.ResetPasswordRequest;
import com.hotel.backend.dto.UpdateEmployeeRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class HotelEmployeeService {

    private static final Set<Role> PERMITTED_GM_ASSIGNABLE_ROLES =
            EnumSet.of(Role.SUPERVISOR, Role.FRONT_DESK, Role.FULFILLER);

    private static final String TEMP_PASS_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final HotelRepository hotelRepository;
    private final UserRepository userRepository;
    private final DepartmentRepository departmentRepository;
    private final PasswordEncoder passwordEncoder;
    private final ServiceVisibilityService serviceVisibilityService;
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    public HotelEmployeeService(
            HotelRepository hotelRepository,
            UserRepository userRepository,
            DepartmentRepository departmentRepository,
            PasswordEncoder passwordEncoder,
            ServiceVisibilityService serviceVisibilityService) {
        this.hotelRepository = hotelRepository;
        this.userRepository = userRepository;
        this.departmentRepository = departmentRepository;
        this.passwordEncoder = passwordEncoder;
        this.serviceVisibilityService = serviceVisibilityService;
    }

    private EmployeeDto toEnrichedDto(User u) {
        EmployeeDto dto = EmployeeDto.fromEntity(u);
        if (u.getHotel() != null) {
            String deptName = u.getDepartment() != null ? u.getDepartment().getName() : null;
            serviceVisibilityService.getDisabledServiceForRole(u.getHotel().getId(), u.getRole(), deptName)
                    .ifPresent(svc -> dto.withServiceStatus(true, svc.getDisplayName()));
        }
        return dto;
    }

    private void assertRoleServiceEnabled(Hotel hotel, Role role, Department department) {
        String deptName = department != null ? department.getName() : null;
        serviceVisibilityService.getDisabledServiceForRole(hotel.getId(), role, deptName)
                .ifPresent(svc -> {
                    throw new AccessDeniedException(
                            "This role is disabled because the '" + svc.getDisplayName() + "' service is turned off for this hotel.");
                });
    }

    @Transactional(readOnly = true)
    public List<EmployeeDto> listEmployees(String slug) {
        Hotel hotel = resolveHotel(slug);
        return userRepository.findByHotelIdWithDepartment(hotel.getId()).stream()
                .filter(u -> u.getRole() != Role.ADMIN && u.getRole() != Role.GUEST)
                .map(this::toEnrichedDto)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public EmployeeDto getEmployee(String slug, Long employeeId) {
        Hotel hotel = resolveHotel(slug);
        User user = userRepository.findByIdAndHotelIdWithDepartment(employeeId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Employee not found in this hotel."));
        return toEnrichedDto(user);
    }

    @Transactional
    public EmployeeCredentialResponse createEmployee(String slug, CreateEmployeeRequest request) {
        Hotel hotel = resolveHotel(slug);
        validateAssignableRole(request.getRole());

        String cleanEmail = request.getEmail().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(cleanEmail)) {
            throw new IllegalArgumentException("An account with email '" + cleanEmail + "' already exists.");
        }

        Department department = resolveAndValidateDepartment(hotel, request.getRole(), request.getDepartmentId());
        assertRoleServiceEnabled(hotel, request.getRole(), department);

        String employeeCode = (request.getEmployeeCode() != null && !request.getEmployeeCode().isBlank())
                ? request.getEmployeeCode().trim().toUpperCase()
                : generateUniqueEmployeeCode(hotel.getId(), request.getRole());

        if (userRepository.existsByHotelIdAndEmployeeCode(hotel.getId(), employeeCode)) {
            throw new IllegalArgumentException("Employee code '" + employeeCode + "' already exists in this hotel.");
        }

        String rawTempPassword = (request.getInitialPassword() != null && !request.getInitialPassword().isBlank())
                ? request.getInitialPassword()
                : generateSecureTempPassword(12);

        User employee = User.builder()
                .fullName(request.getFullName().trim())
                .email(cleanEmail)
                .password(passwordEncoder.encode(rawTempPassword))
                .role(request.getRole())
                .employeeCode(employeeCode)
                .hotel(hotel)
                .department(department)
                .active(true)
                .gender(normalizeGender(request.getGender()))
                .dutyStatus("ON_DUTY")
                .mustChangePassword(true)
                .build();

        User saved = userRepository.save(employee);
        return new EmployeeCredentialResponse(toEnrichedDto(saved), rawTempPassword);
    }

    @Transactional
    public EmployeeDto updateEmployee(String slug, Long employeeId, UpdateEmployeeRequest request, Long actorUserId) {
        Hotel hotel = resolveHotel(slug);
        User target = userRepository.findByIdAndHotelIdWithDepartment(employeeId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Employee not found in this hotel."));

        if (target.getRole() == Role.ADMIN || target.getRole() == Role.GENERAL_MANAGER) {
            throw new AccessDeniedException("Cannot modify ADMIN or GENERAL_MANAGER role via hotel employee endpoint.");
        }
        if (actorUserId != null && actorUserId.equals(target.getId())) {
            throw new AccessDeniedException("You cannot modify your own role assignment.");
        }

        validateAssignableRole(request.getRole());
        Department department = resolveAndValidateDepartment(hotel, request.getRole(), request.getDepartmentId());
        assertRoleServiceEnabled(hotel, request.getRole(), department);

        boolean roleOrDeptChanged = target.getRole() != request.getRole()
                || !sameDepartment(target.getDepartment(), department);
        boolean emailChanged = false;

        if (request.getEmail() != null && !request.getEmail().isBlank()) {
            String cleanEmail = request.getEmail().trim().toLowerCase(java.util.Locale.ROOT);
            if (!cleanEmail.equalsIgnoreCase(target.getEmail())) {
                if (userRepository.existsByEmailIgnoreCase(cleanEmail)) {
                    throw new IllegalArgumentException("An account with email '" + cleanEmail + "' already exists.");
                }
                target.setEmail(cleanEmail);
                emailChanged = true;
            }
        }

        if (request.getEmployeeCode() != null && !request.getEmployeeCode().isBlank()) {
            String cleanCode = request.getEmployeeCode().trim().toUpperCase(java.util.Locale.ROOT);
            if (!cleanCode.equalsIgnoreCase(target.getEmployeeCode())) {
                if (userRepository.existsByHotelIdAndEmployeeCode(hotel.getId(), cleanCode)) {
                    throw new IllegalArgumentException("Employee code '" + cleanCode + "' already exists in this hotel.");
                }
                target.setEmployeeCode(cleanCode);
            }
        }

        target.setFullName(request.getFullName().trim());
        target.setRole(request.getRole());
        target.setDepartment(department);
        if (request.getGender() != null) {
            target.setGender(normalizeGender(request.getGender()));
        }

        if (roleOrDeptChanged || emailChanged) {
            target.incrementTokenVersion();
        }

        return toEnrichedDto(userRepository.save(target));
    }

    @Transactional
    public EmployeeDto toggleEmployeeStatus(String slug, Long employeeId, Long actorUserId) {
        Hotel hotel = resolveHotel(slug);
        User target = userRepository.findByIdAndHotelIdWithDepartment(employeeId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Employee not found in this hotel."));

        if (target.getRole() == Role.ADMIN || target.getRole() == Role.GENERAL_MANAGER) {
            throw new AccessDeniedException("Cannot deactivate ADMIN or GENERAL_MANAGER from employee roster.");
        }
        if (actorUserId != null && actorUserId.equals(target.getId())) {
            throw new AccessDeniedException("You cannot deactivate your own account.");
        }

        if (!target.isActive()) {
            assertRoleServiceEnabled(hotel, target.getRole(), target.getDepartment());
        }

        target.setActive(!target.isActive());
        target.incrementTokenVersion(); // Immediately invalidate existing session if disabled
        User saved = userRepository.save(target);
        if (realtimeService != null && saved.getHotel() != null && saved.getHotel().getId() != null) {
            realtimeService.publishHotelEventAfterCommit(saved.getHotel().getId(), "STAFF_STATUS_UPDATED", null);
        }
        return EmployeeDto.fromEntity(saved);
    }

    /**
     * Permanently deletes a DISABLED staff account (login credentials & personal profile/device tokens).
     * Shared hotel operational data (rooms, stays, bookings, folios, requests, orders, etc.) has no
     * cascading foreign key on users(id) and remains completely intact for all other staff accounts.
     */
    @Transactional
    public void deleteDisabledEmployee(String slug, Long employeeId, Long actorUserId) {
        Hotel hotel = resolveHotel(slug);
        User target = userRepository.findByIdAndHotelIdWithDepartment(employeeId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Employee not found in this hotel."));

        if (target.getRole() == Role.ADMIN || target.getRole() == Role.GENERAL_MANAGER) {
            throw new AccessDeniedException("Cannot delete ADMIN or GENERAL_MANAGER accounts.");
        }
        if (actorUserId != null && actorUserId.equals(target.getId())) {
            throw new AccessDeniedException("You cannot delete your own account.");
        }
        if (target.isActive()) {
            throw new IllegalStateException("Disable this employee account before permanently deleting it.");
        }

        userRepository.delete(target);
        if (realtimeService != null && hotel.getId() != null) {
            realtimeService.publishHotelEventAfterCommit(hotel.getId(), "STAFF_STATUS_UPDATED", null);
        }
    }

    @Transactional
    public EmployeeDto updateDutyStatus(String slug, Long employeeId, String rawDutyStatus) {
        Hotel hotel = resolveHotel(slug);
        User target = userRepository.findByIdAndHotelIdWithDepartment(employeeId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Employee not found in this hotel."));
        target.setDutyStatus(normalizeDutyStatus(rawDutyStatus));
        User saved = userRepository.save(target);
        if (realtimeService != null && saved.getHotel() != null && saved.getHotel().getId() != null) {
            realtimeService.publishHotelEventAfterCommit(saved.getHotel().getId(), "STAFF_DUTY_UPDATED", null);
        }
        return EmployeeDto.fromEntity(saved);
    }

    public static String normalizeGender(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String norm = raw.trim().toUpperCase(java.util.Locale.ROOT);
        if ("MALE".equals(norm) || "M".equals(norm)) return "MALE";
        if ("FEMALE".equals(norm) || "F".equals(norm)) return "FEMALE";
        if ("OTHER".equals(norm)) return "OTHER";
        if ("UNSPECIFIED".equals(norm) || "NONE".equals(norm)) return null;
        throw new IllegalArgumentException("Unsupported gender value. Use MALE, FEMALE, or OTHER.");
    }

    public static String normalizeDutyStatus(String raw) {
        if (raw == null || raw.isBlank()) {
            return "ON_DUTY";
        }
        String norm = raw.trim().toUpperCase(java.util.Locale.ROOT).replace('-', '_').replace(' ', '_');
        if ("ON_DUTY".equals(norm) || "ACTIVE".equals(norm)) return "ON_DUTY";
        if ("ON_BREAK".equals(norm) || "BREAK".equals(norm)) return "ON_BREAK";
        if ("OFF_DUTY".equals(norm) || "OFF".equals(norm)) return "OFF_DUTY";
        throw new IllegalArgumentException("Unsupported duty status. Use ON_DUTY, ON_BREAK, or OFF_DUTY.");
    }

    @Transactional
    public EmployeeCredentialResponse resetEmployeePassword(
            String slug, Long employeeId, ResetPasswordRequest request, Long actorUserId) {
        Hotel hotel = resolveHotel(slug);
        User target = userRepository.findByIdAndHotelIdWithDepartment(employeeId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Employee not found in this hotel."));

        if (target.getRole() == Role.ADMIN || target.getRole() == Role.GENERAL_MANAGER) {
            throw new AccessDeniedException("Cannot reset ADMIN or GENERAL_MANAGER password from hotel employee roster.");
        }
        if (actorUserId != null && actorUserId.equals(target.getId())) {
            throw new AccessDeniedException("Use change-password to update your own password.");
        }

        String rawTempPassword = (request != null && request.getTemporaryPassword() != null && !request.getTemporaryPassword().isBlank())
                ? request.getTemporaryPassword()
                : generateSecureTempPassword(12);

        target.setPassword(passwordEncoder.encode(rawTempPassword));
        target.setMustChangePassword(true);
        target.setFailedLoginAttempts(0);
        target.setLockedUntil(null);
        target.incrementTokenVersion();

        User saved = userRepository.save(target);
        return new EmployeeCredentialResponse(toEnrichedDto(saved), rawTempPassword);
    }

    private void validateAssignableRole(Role role) {
        if (role == null || !PERMITTED_GM_ASSIGNABLE_ROLES.contains(role)) {
            throw new AccessDeniedException(
                    "Permitted employee roles are SUPERVISOR, FRONT_DESK, and FULFILLER only. Cannot assign " + role + ".");
        }
    }

    private Department resolveAndValidateDepartment(Hotel hotel, Role role, Long departmentId) {
        boolean requiresDepartment = (role == Role.SUPERVISOR || role == Role.FULFILLER);
        if (!requiresDepartment) {
            return null;
        }
        if (departmentId == null) {
            throw new IllegalArgumentException("A department is required for role " + role + ".");
        }

        Department dept = departmentRepository.findByIdAndHotelId(departmentId, hotel.getId())
                .orElseThrow(() -> new IllegalArgumentException("Selected department does not belong to this hotel."));
        if (!dept.isActive()) {
            throw new IllegalArgumentException("Cannot assign employee to an inactive department.");
        }
        String departmentName = dept.getName().trim().toLowerCase(java.util.Locale.ROOT);
        boolean dining = departmentName.contains("dining") || departmentName.contains("food") || departmentName.contains("f&b");
        boolean spa = departmentName.contains("spa") || departmentName.contains("wellness");
        if ((dining && role == Role.FULFILLER) || (spa && role == Role.SUPERVISOR)) {
            throw new IllegalArgumentException("This role is not permitted for the selected department.");
        }
        return dept;
    }

    private String generateUniqueEmployeeCode(Long hotelId, Role role) {
        String prefix = switch (role) {
            case FRONT_DESK -> "FD";
            case SUPERVISOR -> "SUP";
            case FULFILLER -> "FUL";
            default -> "EMP";
        };
        for (int attempt = 0; attempt < 20; attempt++) {
            int num = 1000 + SECURE_RANDOM.nextInt(9000);
            String candidate = prefix + "-" + num;
            if (!userRepository.existsByHotelIdAndEmployeeCode(hotelId, candidate)) {
                return candidate;
            }
        }
        return prefix + "-" + (System.currentTimeMillis() % 100000);
    }

    private boolean sameDepartment(Department a, Department b) {
        Long idA = a != null ? a.getId() : null;
        Long idB = b != null ? b.getId() : null;
        if (idA == null && idB == null) return true;
        return idA != null && idA.equals(idB);
    }

    private Hotel resolveHotel(String slug) {
        return hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private static String generateSecureTempPassword(int length) {
        StringBuilder sb = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            sb.append(TEMP_PASS_CHARS.charAt(SECURE_RANDOM.nextInt(TEMP_PASS_CHARS.length())));
        }
        return sb.toString();
    }
}
