package com.hotel.backend.service;

import com.hotel.backend.dto.CreateHotelRequest;
import com.hotel.backend.dto.EmployeeCredentialResponse;
import com.hotel.backend.dto.EmployeeDto;
import com.hotel.backend.dto.HotelAdminResponse;
import com.hotel.backend.dto.ResetPasswordRequest;
import com.hotel.backend.dto.UpdateHotelRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.HotelSpaConfig;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FloorRepository;
import com.hotel.backend.repository.FrontDeskNotificationRepository;
import com.hotel.backend.repository.FrontDeskRequestCategoryRepository;
import com.hotel.backend.repository.FrontDeskRequestRepository;
import com.hotel.backend.repository.GuestIdTypeRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.HotelServicePermissionRepository;
import com.hotel.backend.repository.HotelSpaConfigRepository;
import com.hotel.backend.repository.RoomDndLogRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomServiceRequestRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import com.hotel.backend.repository.SpaServiceRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.repository.VipGuestRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
public class AdminHotelService {

    private static final String TEMP_PASS_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final HotelRepository hotelRepository;
    private final UserRepository userRepository;
    private final DepartmentRepository departmentRepository;
    private final RoomRepository roomRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final GuestIdTypeRepository guestIdTypeRepository;
    private final RoomServiceRequestRepository roomServiceRequests;
    private final FloorRepository floorRepository;
    private final VipGuestRepository vipGuestRepository;
    private final FrontDeskRequestRepository frontDeskRequestRepository;
    private final FrontDeskRequestCategoryRepository frontDeskRequestCategoryRepository;
    private final FrontDeskNotificationRepository frontDeskNotificationRepository;
    private final RoomDndLogRepository roomDndLogRepository;
    private final HotelServicePermissionRepository hotelServicePermissionRepository;
    private final ServiceVisibilityService serviceVisibilityService;
    private final SpaServiceRepository spaServiceRepository;
    private final HotelSpaConfigRepository hotelSpaConfigRepository;
    private final PasswordEncoder passwordEncoder;
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    public AdminHotelService(
            HotelRepository hotelRepository,
            UserRepository userRepository,
            DepartmentRepository departmentRepository,
            RoomRepository roomRepository,
            RoomTypeRepository roomTypeRepository,
            GuestIdTypeRepository guestIdTypeRepository,
            RoomServiceRequestRepository roomServiceRequests,
            FloorRepository floorRepository,
            VipGuestRepository vipGuestRepository,
            FrontDeskRequestRepository frontDeskRequestRepository,
            FrontDeskRequestCategoryRepository frontDeskRequestCategoryRepository,
            FrontDeskNotificationRepository frontDeskNotificationRepository,
            RoomDndLogRepository roomDndLogRepository,
            HotelServicePermissionRepository hotelServicePermissionRepository,
            ServiceVisibilityService serviceVisibilityService,
            SpaServiceRepository spaServiceRepository,
            HotelSpaConfigRepository hotelSpaConfigRepository,
            PasswordEncoder passwordEncoder) {
        this.hotelRepository = hotelRepository;
        this.userRepository = userRepository;
        this.departmentRepository = departmentRepository;
        this.roomRepository = roomRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.guestIdTypeRepository = guestIdTypeRepository;
        this.roomServiceRequests = roomServiceRequests;
        this.floorRepository = floorRepository;
        this.vipGuestRepository = vipGuestRepository;
        this.frontDeskRequestRepository = frontDeskRequestRepository;
        this.frontDeskRequestCategoryRepository = frontDeskRequestCategoryRepository;
        this.frontDeskNotificationRepository = frontDeskNotificationRepository;
        this.roomDndLogRepository = roomDndLogRepository;
        this.hotelServicePermissionRepository = hotelServicePermissionRepository;
        this.serviceVisibilityService = serviceVisibilityService;
        this.spaServiceRepository = spaServiceRepository;
        this.hotelSpaConfigRepository = hotelSpaConfigRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional(readOnly = true)
    public List<HotelAdminResponse> getAllHotelsForAdmin() {
        return hotelRepository.findAll().stream()
                .map(this::toAdminResponse)
                .collect(Collectors.toList());
    }

    /**
     * Dynamically creates a new hotel tenant AND provisions its initial
     * GENERAL_MANAGER
     * atomically in a single @Transactional operation.
     */
    @Transactional
    public HotelAdminResponse createHotelWithGeneralManager(CreateHotelRequest request) {
        String cleanSlug = request.getSlug().trim().toLowerCase();
        if (hotelRepository.existsBySlug(cleanSlug)) {
            throw new IllegalArgumentException("A hotel with slug '" + cleanSlug + "' already exists.");
        }

        String cleanGmEmail = request.getGmEmail().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(cleanGmEmail)) {
            throw new IllegalArgumentException("A user with email '" + cleanGmEmail + "' already exists.");
        }

        Hotel hotel = Hotel.builder()
                .name(request.getName().trim())
                .slug(cleanSlug)
                .contactEmail(cleanOptional(request.getContactEmail()))
                .contactPhone(cleanOptional(request.getContactPhone()))
                .address(cleanOptional(request.getAddress()))
                .logoUrl(sanitizeLogoUrl(request.getLogoUrl()))
                .active(true)
                .build();
        Hotel savedHotel = hotelRepository.save(hotel);
        serviceVisibilityService.provisionDefaultsForHotel(savedHotel);
        if (hotelSpaConfigRepository.findByHotelId(savedHotel.getId()).isEmpty()) {
            hotelSpaConfigRepository.save(new HotelSpaConfig(savedHotel, true, 1L));
        }

        User gm = User.builder()
                .fullName(request.getGmName().trim())
                .email(cleanGmEmail)
                .password(passwordEncoder.encode(request.getPassword()))
                .role(Role.GENERAL_MANAGER)
                .employeeCode("GM-0001")
                .hotel(savedHotel)
                .active(true)
                .mustChangePassword(true)
                .build();
        User savedGm = userRepository.save(gm);

        return HotelAdminResponse.builder()
                .id(savedHotel.getId())
                .name(savedHotel.getName())
                .slug(savedHotel.getSlug())
                .contactEmail(savedHotel.getContactEmail())
                .contactPhone(savedHotel.getContactPhone())
                .address(savedHotel.getAddress())
                .logoUrl(savedHotel.getLogoUrl())
                .gmName(savedGm.getFullName())
                .gmEmail(savedGm.getEmail())
                .active(savedHotel.isActive())
                .createdAt(savedHotel.getCreatedAt())
                .build();
    }

    @Transactional
    public HotelAdminResponse updateHotel(Long hotelId, UpdateHotelRequest request) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));

        hotel.setName(request.getName().trim());
        hotel.setContactEmail(cleanOptional(request.getContactEmail()));
        hotel.setContactPhone(cleanOptional(request.getContactPhone()));
        hotel.setAddress(cleanOptional(request.getAddress()));
        if (request.getLogoUrl() != null) {
            hotel.setLogoUrl(sanitizeLogoUrl(request.getLogoUrl()));
        }

        Hotel updated = hotelRepository.save(hotel);
        if (realtimeService != null && updated.getId() != null) {
            realtimeService.publishHotelEventAfterCommit(updated.getId(), "HOTEL_UPDATED", null);
        }
        return toAdminResponse(updated);
    }

    @Transactional
    public void deleteHotel(Long hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
        roomServiceRequests.deleteByHotelId(hotelId);
        hotelServicePermissionRepository.deleteByHotelId(hotelId);
        roomDndLogRepository.deleteByHotelId(hotelId);
        frontDeskNotificationRepository.deleteByHotelId(hotelId);
        frontDeskRequestRepository.deleteByHotelId(hotelId);
        frontDeskRequestCategoryRepository.deleteByHotelId(hotelId);
        vipGuestRepository.deleteByHotelId(hotelId);
        spaServiceRepository.deleteByHotelId(hotelId);
        hotelSpaConfigRepository.deleteByHotelId(hotelId);
        roomRepository.deleteByHotelId(hotelId);
        roomTypeRepository.deleteByHotelId(hotelId);
        guestIdTypeRepository.deleteByHotelId(hotelId);
        floorRepository.deleteByHotelId(hotelId);
        userRepository.deleteByHotelId(hotelId);
        departmentRepository.deleteByHotelId(hotelId);
        hotelRepository.delete(hotel);
    }

    @Transactional
    public HotelAdminResponse toggleHotelActive(Long hotelId) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));

        boolean nextActive = !hotel.isActive();
        hotel.setActive(nextActive);
        Hotel updated = hotelRepository.save(hotel);

        // If suspending hotel, immediately invalidate active sessions of all staff
        // belonging to this hotel
        if (!nextActive) {
            List<User> hotelUsers = userRepository.findByHotelId(hotelId);
            for (User u : hotelUsers) {
                u.incrementTokenVersion();
            }
            userRepository.saveAll(hotelUsers);
        }

        return toAdminResponse(updated);
    }

    @Transactional
    public EmployeeCredentialResponse resetGeneralManagerPassword(Long hotelId, ResetPasswordRequest request) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
        User gm = userRepository.findFirstByHotelIdAndRole(hotel.getId(), Role.GENERAL_MANAGER)
                .orElseThrow(() -> new ResourceNotFoundException("General Manager not found for hotel id: " + hotelId));

        String tempPass = (request != null && request.getTemporaryPassword() != null
                && !request.getTemporaryPassword().isBlank())
                        ? request.getTemporaryPassword()
                        : generateSecureTempPassword(12);

        gm.setPassword(passwordEncoder.encode(tempPass));
        gm.setMustChangePassword(true);
        gm.setFailedLoginAttempts(0);
        gm.setLockedUntil(null);
        gm.incrementTokenVersion();
        User saved = userRepository.save(gm);

        return new EmployeeCredentialResponse(EmployeeDto.fromEntity(saved), tempPass);
    }

    private HotelAdminResponse toAdminResponse(Hotel hotel) {
        Optional<User> gm = userRepository.findFirstByHotelIdAndRole(hotel.getId(), Role.GENERAL_MANAGER);
        return HotelAdminResponse.builder()
                .id(hotel.getId())
                .name(hotel.getName())
                .slug(hotel.getSlug())
                .contactEmail(hotel.getContactEmail())
                .contactPhone(hotel.getContactPhone())
                .address(hotel.getAddress())
                .logoUrl(hotel.getLogoUrl())
                .gmName(gm.map(User::getFullName).orElse("Not Assigned"))
                .gmEmail(gm.map(User::getEmail).orElse("Not Assigned"))
                .active(hotel.isActive())
                .createdAt(hotel.getCreatedAt())
                .build();
    }

    private String sanitizeLogoUrl(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.equals("preset:hotel")
                || trimmed.equals("preset:crown")
                || trimmed.equals("preset:sparkles")
                || trimmed.equals("preset:palm")) {
            return trimmed;
        }
        if (trimmed.startsWith("data:image/png;base64,")
                || trimmed.startsWith("data:image/webp;base64,")
                || trimmed.startsWith("data:image/svg+xml;base64,")) {
            if (trimmed.length() > 2_800_000) {
                throw new IllegalArgumentException("Custom hotel logo is too large. Please upload an image under 1.5 MB.");
            }
            if (trimmed.startsWith("data:image/svg+xml;base64,")) {
                try {
                    String b64 = trimmed.substring("data:image/svg+xml;base64,".length());
                    String svg = new String(java.util.Base64.getDecoder().decode(b64), java.nio.charset.StandardCharsets.UTF_8);
                    String lower = svg.toLowerCase();
                    if (lower.contains("<script") || lower.contains("javascript:") || lower.matches("(?s).*\\bon[a-z]+\\s*=.*")) {
                        throw new IllegalArgumentException("Uploaded SVG logo contains unsafe script or event handler content.");
                    }
                } catch (IllegalArgumentException ex) {
                    throw ex;
                } catch (Exception ex) {
                    throw new IllegalArgumentException("Invalid SVG logo data.");
                }
            }
            return trimmed;
        }
        if ((trimmed.startsWith("https://") || trimmed.startsWith("/")) && trimmed.length() <= 500) {
            return trimmed;
        }
        throw new IllegalArgumentException("Unsupported hotel logo format. Use a built-in preset, PNG, SVG, or WebP image.");
    }

    private String cleanOptional(String val) {
        if (val == null || val.trim().isEmpty()) {
            return null;
        }
        return val.trim();
    }

    private static String generateSecureTempPassword(int length) {
        StringBuilder sb = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            sb.append(TEMP_PASS_CHARS.charAt(SECURE_RANDOM.nextInt(TEMP_PASS_CHARS.length())));
        }
        return sb.toString();
    }
}
