package com.hotel.backend.service;

import com.hotel.backend.dto.CreateDepartmentRequest;
import com.hotel.backend.dto.DepartmentDto;
import com.hotel.backend.dto.UpdateDepartmentRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

@Service
public class HotelDepartmentService {

    private final HotelRepository hotelRepository;
    private final DepartmentRepository departmentRepository;
    private final UserRepository userRepository;

    public HotelDepartmentService(
            HotelRepository hotelRepository,
            DepartmentRepository departmentRepository,
            UserRepository userRepository) {
        this.hotelRepository = hotelRepository;
        this.departmentRepository = departmentRepository;
        this.userRepository = userRepository;
    }

    public static final List<String> STANDARD_DEPARTMENTS =
            List.of("Housekeeping", "Dining", "Maintenance", "Spa");

    @Transactional
    public List<DepartmentDto> listDepartments(String slug) {
        Hotel hotel = resolveHotel(slug);
        backfillStaffDepartmentsForHotel(hotel);
        return departmentRepository.findByHotelIdOrderByNameAsc(hotel.getId()).stream()
                .map(DepartmentDto::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional
    public void ensureStandardDepartments(Hotel hotel) {
        for (String name : STANDARD_DEPARTMENTS) {
            findOrCreateStandardDepartment(hotel, name);
        }
    }

    @Transactional
    public void backfillStaffDepartmentsForHotel(Hotel hotel) {
        if (hotel == null || hotel.getId() == null) {
            return;
        }
        ensureStandardDepartments(hotel);
        List<User> staff = userRepository.findByHotelIdWithDepartment(hotel.getId());
        for (User user : staff) {
            Role role = user.getRole();
            if (role == Role.SUPERVISOR || role == Role.FULFILLER) {
                String currentDept = user.getDepartment() != null ? user.getDepartment().getName() : null;
                String canonical = canonicalDepartmentName(currentDept);
                if (canonical == null) {
                    canonical = inferStandardDepartmentFromUser(user);
                }
                if (currentDept == null || !canonical.equalsIgnoreCase(currentDept.trim())) {
                    Department targetDept = findOrCreateStandardDepartment(hotel, canonical);
                    user.setDepartment(targetDept);
                    userRepository.save(user);
                }
            } else if ((role == Role.FRONT_DESK || role == Role.GENERAL_MANAGER) && user.getDepartment() != null) {
                user.setDepartment(null);
                userRepository.save(user);
            }
        }
    }

    private Department findOrCreateStandardDepartment(Hotel hotel, String name) {
        return departmentRepository.findByHotelIdAndNameIgnoreCase(hotel.getId(), name)
                .map(existing -> {
                    if (!existing.isActive()) {
                        existing.setActive(true);
                        return departmentRepository.save(existing);
                    }
                    return existing;
                })
                .orElseGet(() -> departmentRepository.save(Department.builder()
                        .hotel(hotel)
                        .name(name)
                        .active(true)
                        .build()));
    }

    public static String canonicalDepartmentName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            return null;
        }
        String lower = rawName.trim().toLowerCase(Locale.ROOT);
        if (lower.contains("house")) return "Housekeeping";
        if (lower.contains("dining") || lower.contains("food") || lower.contains("bev") || lower.contains("f&b")) return "Dining";
        if (lower.contains("maint") || lower.contains("eng")) return "Maintenance";
        if (lower.contains("spa") || lower.contains("well")) return "Spa";
        return rawName.trim();
    }

    private static String inferStandardDepartmentFromUser(User user) {
        String hint = ((user.getEmail() != null ? user.getEmail() : "") + " "
                + (user.getFullName() != null ? user.getFullName() : "")).toLowerCase(Locale.ROOT);
        if (hint.contains("maint") || hint.contains("eng")) return "Maintenance";
        if (hint.contains("spa") || hint.contains("well")) return "Spa";
        if (hint.contains("dining") || hint.contains("food") || hint.contains("fnb") || hint.contains("kitchen")) return "Dining";
        return "Housekeeping";
    }

    @Transactional
    public DepartmentDto createDepartment(String slug, CreateDepartmentRequest request) {
        Hotel hotel = resolveHotel(slug);
        String cleanName = request.getName().trim();

        if (departmentRepository.existsByHotelIdAndNameIgnoreCase(hotel.getId(), cleanName)) {
            throw new IllegalArgumentException("Department '" + cleanName + "' already exists in this hotel.");
        }

        Department department = Department.builder()
                .hotel(hotel)
                .name(cleanName)
                .active(true)
                .build();

        return DepartmentDto.fromEntity(departmentRepository.save(department));
    }

    @Transactional
    public DepartmentDto updateDepartment(String slug, Long departmentId, UpdateDepartmentRequest request) {
        Hotel hotel = resolveHotel(slug);
        Department department = departmentRepository.findByIdAndHotelId(departmentId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Department not found in this hotel."));

        String cleanName = request.getName().trim();
        if (departmentRepository.existsByHotelIdAndNameIgnoreCaseAndIdNot(hotel.getId(), cleanName, departmentId)) {
            throw new IllegalArgumentException("Another department named '" + cleanName + "' already exists in this hotel.");
        }

        department.setName(cleanName);
        return DepartmentDto.fromEntity(departmentRepository.save(department));
    }

    @Transactional
    public DepartmentDto toggleDepartmentStatus(String slug, Long departmentId) {
        Hotel hotel = resolveHotel(slug);
        Department department = departmentRepository.findByIdAndHotelId(departmentId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Department not found in this hotel."));

        department.setActive(!department.isActive());
        return DepartmentDto.fromEntity(departmentRepository.save(department));
    }

    private Hotel resolveHotel(String slug) {
        return hotelRepository.findBySlug(slug.trim().toLowerCase())
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }
}
