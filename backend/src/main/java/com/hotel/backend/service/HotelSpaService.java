package com.hotel.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.backend.dto.SpaCatalogResponse;
import com.hotel.backend.dto.SpaRoomTypePriceDto;
import com.hotel.backend.dto.SpaServiceDto;
import com.hotel.backend.dto.UpsertSpaServiceRequest;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.HotelSpaConfig;
import com.hotel.backend.model.Room;
import com.hotel.backend.model.RoomType;
import com.hotel.backend.model.SpaPricingMode;
import com.hotel.backend.model.SpaService;
import com.hotel.backend.model.SpaServiceRoomPrice;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.HotelSpaConfigRepository;
import com.hotel.backend.repository.RoomRepository;
import com.hotel.backend.repository.RoomTypeRepository;
import com.hotel.backend.repository.SpaServiceRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Service
public class HotelSpaService {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    private static final List<String> DEFAULT_CATEGORIES = List.of(
            "Essential Spa",
            "Exotic & Luxury Experiences",
            "Wellness");

    private static final List<String> TIER_KEYWORDS = List.of(
            "presidential",
            "penthouse",
            "executive",
            "suite",
            "deluxe",
            "standard",
            "accessible",
            "villa");

    private record SeedTreatment(
            String sourceKey,
            String name,
            String category,
            String duration,
            int durationMins,
            int price,
            int couplePrice,
            boolean supportsCouple,
            String desc,
            String image) {
    }

    private static final List<SeedTreatment> BASELINE_TREATMENTS = List.of(
            new SeedTreatment("spa-es-1", "Classic Swedish Relaxation Massage", "Essential Spa", "60 min", 60, 2800,
                    5200, true,
                    "Gentle rhythmic gliding strokes with organic cold-pressed jojoba oil to ease daily fatigue and boost circulation.",
                    "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-es-2", "Aromatherapy Harmonizing Massage", "Essential Spa", "60 min", 60, 3200, 5800,
                    true,
                    "Custom-blended pure botanical essential oils (French Lavender, Sweet Orange & Bergamot) restoring inner equilibrium.",
                    "https://images.unsplash.com/photo-1600334129128-685c5582fd35?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-es-3", "Deep Tissue Muscle Recovery", "Essential Spa", "60 min", 60, 3400, 6200,
                    true,
                    "Firm, targeted neuromuscular acupressure and warm compresses targeting deep knots and postural tension.",
                    "https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-es-4", "Head, Neck & Shoulder De-Stressor", "Essential Spa", "45 min", 45, 1800,
                    3400, true,
                    "Focused acupressure on scalp, neck vertebrae and shoulder blades with cooling peppermint balm.",
                    "https://images.unsplash.com/photo-1515377905703-c4788e51af15?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-es-5", "Revitalizing Foot Reflexology", "Essential Spa", "45 min", 45, 1600, 3000,
                    true,
                    "Therapeutic foot soak with Epsom salts followed by zone acupressure to stimulate vital organ meridians.",
                    "https://images.unsplash.com/photo-1519824145371-296894a0dc91?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-es-6", "Himalayan Pink Rock Salt Body Scrub", "Essential Spa", "45 min", 45, 2200,
                    4000, true,
                    "Exfoliating mineral crystal scrub infused with sweet almond oil and rosemary, revealing soft, radiant skin.",
                    "https://images.unsplash.com/photo-1507652313519-d4e9174996dd?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-es-7", "Hydra-Marine Radiance Facial", "Essential Spa", "60 min", 60, 2900, 5400,
                    true,
                    "Botanical deep cleanse, hyaluronic ultrasound infusion, and marine collagen mask restoring moisture balance.",
                    "https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-es-8", "Thermal Steam, Cedar Sauna & Jacuzzi", "Essential Spa", "45 min", 45, 950,
                    1700, true,
                    "Eucalyptus steam room, Finnish dry cedar sauna, and hydrotherapy thermal jacuzzi session.",
                    "https://images.unsplash.com/photo-1584132967334-10e028bd69f7?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-ex-1", "Volcanic Basalt Hot Stone Therapy", "Exotic & Luxury Experiences", "90 min",
                    90, 4200, 7800, true,
                    "Heated river stones placed along chakra energy centers combined with warm herbal oil body massage.",
                    "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-ex-2", "Authentic Balinese Floral Ritual", "Exotic & Luxury Experiences", "75 min",
                    75, 3600, 6800, true,
                    "Indonesian skin rolling, gentle palm pressure, and aromatic frangipani balm promoting serenity.",
                    "https://images.unsplash.com/photo-1596178065887-1198b6148b2b?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-ex-3", "Traditional Royal Thai Herbal Massage", "Exotic & Luxury Experiences",
                    "90 min", 90, 3800, 7200, true,
                    "Passive yoga stretches, rhythmic Sen energy line pressure, and warm herbal compress poultices (loose attire provided).",
                    "https://images.unsplash.com/photo-1512290900672-1f5be6e25586?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-ex-4", "Ayurvedic Abhyanga & Shirodhara", "Exotic & Luxury Experiences", "90 min",
                    90, 4800, 8900, true,
                    "Two-hand warm dosha oil massage followed by continuous rhythmic stream of medicinal herb oil on the third eye.",
                    "https://images.unsplash.com/photo-1616394584738-fc6e612e71b9?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-ex-5", "24K Pure Gold Cellular Facial", "Exotic & Luxury Experiences", "75 min", 75,
                    5500, 9900, true,
                    "Prestige anti-aging therapy with 24-karat gold leaf sheets, micro-current lifting, and caviar collagen serum.",
                    "https://images.unsplash.com/photo-1512290903048-791e8f81711d?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-ex-6", "The Grand Azure Couples Romance Journey", "Exotic & Luxury Experiences",
                    "120 min", 120, 8500, 8500, true,
                    "Private VIP Spa Pavilion, dual side-by-side aromatherapy massage, rose petal milk bath, and vintage champagne flutes.",
                    "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-wl-1", "Morning Beachfront Hatha Yoga", "Wellness", "60 min", 60, 1200, 2200, true,
                    "Gentle sunrise asanas, pranayama breathing, and restorative stretches conducted in our sea-facing open pavilion.",
                    "https://images.unsplash.com/photo-1545205597-3d9d02c29597?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-wl-2", "Sound Bath & Mindfulness Meditation", "Wellness", "45 min", 45, 1400, 2600,
                    true,
                    "Acoustic healing session with Tibetan singing bowls and guided visualization to dissolve mental fatigue.",
                    "https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-wl-3", "Pranayama Breathwork & Stress Detox", "Wellness", "45 min", 45, 1100, 2000,
                    true,
                    "Ancient yogic breath control techniques promoting lung capacity and parasympathetic calming.",
                    "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=600&q=80"),
            new SeedTreatment("spa-wl-4", "Personal Holistic Wellness Consultation", "Wellness", "60 min", 60, 2500,
                    4500, true,
                    "One-on-one session with our master wellness director: posture check, Ayurvedic body typing, and custom routine.",
                    "https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=600&q=80"));

    private final HotelRepository hotelRepository;
    private final RoomRepository roomRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final SpaServiceRepository spaServiceRepository;
    private final HotelSpaConfigRepository hotelSpaConfigRepository;
    private final TransactionTemplate requiresNewTx;
    private final ConcurrentHashMap<Long, Object> hotelSeedLocks = new ConcurrentHashMap<>();
    private FrontDeskRealtimeService realtimeService;

    @Autowired(required = false)
    public void setRealtimeService(FrontDeskRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    private void publishSpaUpdate(Long hotelId) {
        if (realtimeService != null && hotelId != null) {
            realtimeService.publishHotelEventAfterCommit(hotelId, "SPA_UPDATED", null);
        }
    }

    public HotelSpaService(
            HotelRepository hotelRepository,
            RoomRepository roomRepository,
            RoomTypeRepository roomTypeRepository,
            SpaServiceRepository spaServiceRepository,
            HotelSpaConfigRepository hotelSpaConfigRepository,
            PlatformTransactionManager transactionManager) {
        this.hotelRepository = hotelRepository;
        this.roomRepository = roomRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.spaServiceRepository = spaServiceRepository;
        this.hotelSpaConfigRepository = hotelSpaConfigRepository;
        TransactionTemplate tt = new TransactionTemplate(transactionManager);
        tt.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.requiresNewTx = tt;
    }

    @Transactional
    public SpaCatalogResponse getManagerCatalog(String slug) {
        Hotel hotel = resolveHotel(slug);
        HotelSpaConfig config = ensureCatalogInitialized(hotel);
        List<SpaService> entities = spaServiceRepository.findByHotelIdOrderByCategoryAscIdAsc(hotel.getId());
        return buildManagerCatalogResponse(hotel, config, entities);
    }

    private SpaCatalogResponse buildManagerCatalogResponse(
            Hotel hotel, HotelSpaConfig config, List<SpaService> entities) {
        List<String> categories = resolveCategories(config, entities);
        List<String> roomTypes = collectHotelRoomTypes(hotel, entities);

        SpaCatalogResponse response = new SpaCatalogResponse();
        response.setHotelId(hotel.getId());
        response.setHotelSlug(hotel.getSlug());
        response.setHotelName(hotel.getName());
        response.setCatalogVersion(config.getCatalogVersion());
        response.setCategories(categories);
        response.setAvailableRoomTypes(roomTypes);
        response.setServices(entities.stream().map(s -> toDto(s, null)).collect(Collectors.toList()));
        return response;
    }

    @Transactional
    public SpaCatalogResponse getGuestCatalog(String slug, String roomNumber, String explicitRoomType) {
        Hotel hotel = resolveHotel(slug);
        return getGuestCatalogForHotel(hotel, roomNumber, explicitRoomType);
    }

    @Transactional
    public SpaCatalogResponse getGuestCatalogForHotel(Hotel hotel, String roomNumber, String explicitRoomType) {
        HotelSpaConfig config = ensureCatalogInitialized(hotel);
        String resolvedRoomType = resolveRoomType(hotel, roomNumber, explicitRoomType);
        List<SpaService> allEntities = spaServiceRepository.findByHotelIdOrderByCategoryAscIdAsc(hotel.getId());
        List<String> categories = resolveCategories(config, allEntities);
        List<SpaService> activeEntities = allEntities.stream()
                .filter(SpaService::isAvailable)
                .collect(Collectors.toList());
        List<String> roomTypes = collectHotelRoomTypes(hotel, activeEntities);

        SpaCatalogResponse response = new SpaCatalogResponse();
        response.setHotelId(hotel.getId());
        response.setHotelSlug(hotel.getSlug());
        response.setHotelName(hotel.getName());
        response.setCatalogVersion(config.getCatalogVersion());
        response.setRoomNumber(roomNumber);
        response.setRoomType(resolvedRoomType);
        response.setCategories(categories);
        response.setAvailableRoomTypes(roomTypes);
        response.setServices(activeEntities.stream().map(s -> toDto(s, resolvedRoomType)).collect(Collectors.toList()));
        return response;
    }

    @Transactional
    public SpaServiceDto createService(String slug, UpsertSpaServiceRequest req) {
        Hotel hotel = resolveHotel(slug);
        HotelSpaConfig config = ensureCatalogInitialized(hotel);

        SpaService entity = new SpaService();
        entity.setHotel(hotel);
        entity.setSourceKey("custom-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
        applyServiceFields(entity, req, true);

        SpaService saved = spaServiceRepository.saveAndFlush(entity);
        ensureCategoryPresent(config, saved.getCategory());
        hotelSpaConfigRepository.incrementCatalogVersion(hotel.getId());
        publishSpaUpdate(hotel.getId());
        return toDto(saved, null);
    }

    @Transactional
    public SpaServiceDto updateService(String slug, Long serviceId, UpsertSpaServiceRequest req) {
        Hotel hotel = resolveHotel(slug);
        HotelSpaConfig config = ensureCatalogInitialized(hotel);

        SpaService entity = spaServiceRepository.findByIdAndHotelId(serviceId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Spa service not found for hotel " + slug));

        applyServiceFields(entity, req, false);
        SpaService saved = spaServiceRepository.saveAndFlush(entity);
        ensureCategoryPresent(config, saved.getCategory());
        hotelSpaConfigRepository.incrementCatalogVersion(hotel.getId());
        publishSpaUpdate(hotel.getId());
        return toDto(saved, null);
    }

    @Transactional
    public SpaCatalogResponse addCategory(String slug, String rawName) {
        Hotel hotel = resolveHotel(slug);
        HotelSpaConfig config = ensureCatalogInitialized(hotel);
        String clean = normalizeCategoryInput(rawName);

        List<SpaService> entities = spaServiceRepository.findByHotelIdOrderByCategoryAscIdAsc(hotel.getId());
        List<String> categories = resolveCategories(config, entities);

        boolean duplicate = categories.stream().anyMatch(c -> c.equalsIgnoreCase(clean));
        if (duplicate) {
            throw new IllegalArgumentException("Category already exists: " + clean);
        }

        categories.add(clean);
        config.setCategoriesJson(serializeCategories(categories));
        config.bumpVersion();
        HotelSpaConfig savedConfig = hotelSpaConfigRepository.saveAndFlush(config);
        publishSpaUpdate(hotel.getId());
        return buildManagerCatalogResponse(hotel, savedConfig, entities);
    }

    @Transactional
    public SpaCatalogResponse deleteCategory(String slug, String rawName, String reassignTo, boolean deleteServices) {
        Hotel hotel = resolveHotel(slug);
        HotelSpaConfig config = ensureCatalogInitialized(hotel);
        String targetName = rawName != null ? rawName.trim() : "";
        if (targetName.isEmpty()) {
            throw new IllegalArgumentException("Category name is required.");
        }

        List<SpaService> entities = spaServiceRepository.findByHotelIdOrderByCategoryAscIdAsc(hotel.getId());
        List<String> categories = resolveCategories(config, entities);

        int matchIndex = -1;
        for (int i = 0; i < categories.size(); i++) {
            if (categories.get(i).equalsIgnoreCase(targetName)) {
                matchIndex = i;
                break;
            }
        }
        if (matchIndex < 0) {
            throw new ResourceNotFoundException("Spa category not found: " + targetName);
        }

        String exactDeletedCategory = categories.remove(matchIndex);
        List<SpaService> matchingServices = entities.stream()
                .filter(s -> s.getCategory() != null && s.getCategory().trim().equalsIgnoreCase(exactDeletedCategory))
                .collect(Collectors.toList());

        if (!matchingServices.isEmpty()) {
            String cleanReassign = reassignTo != null ? reassignTo.trim() : "";
            if (!cleanReassign.isEmpty()) {
                if (cleanReassign.equalsIgnoreCase(exactDeletedCategory)) {
                    throw new IllegalArgumentException(
                            "Replacement category must be different from the deleted category.");
                }
                String canonicalTarget = categories.stream()
                        .filter(c -> c.equalsIgnoreCase(cleanReassign))
                        .findFirst()
                        .orElse(cleanReassign);
                if (categories.stream().noneMatch(c -> c.equalsIgnoreCase(canonicalTarget))) {
                    categories.add(canonicalTarget);
                }
                for (SpaService svc : matchingServices) {
                    svc.setCategory(canonicalTarget);
                }
                spaServiceRepository.saveAll(matchingServices);
                spaServiceRepository.flush();
            } else if (deleteServices) {
                spaServiceRepository.deleteAll(matchingServices);
                spaServiceRepository.flush();
                entities = spaServiceRepository.findByHotelIdOrderByCategoryAscIdAsc(hotel.getId());
            } else {
                throw new IllegalArgumentException(
                        "Category \"" + exactDeletedCategory + "\" has " + matchingServices.size()
                                + " service(s). Reassign them or confirm removing the services.");
            }
        }

        config.setCategoriesJson(serializeCategories(categories));
        config.bumpVersion();
        HotelSpaConfig savedConfig = hotelSpaConfigRepository.saveAndFlush(config);
        publishSpaUpdate(hotel.getId());
        return buildManagerCatalogResponse(hotel, savedConfig, entities);
    }

    @Transactional
    public SpaServiceDto toggleAvailability(String slug, Long serviceId, Boolean available) {
        Hotel hotel = resolveHotel(slug);
        ensureCatalogInitialized(hotel);

        SpaService entity = spaServiceRepository.findByIdAndHotelId(serviceId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Spa service not found for hotel " + slug));

        boolean next = available != null ? available : !entity.isAvailable();
        entity.setAvailable(next);
        SpaService saved = spaServiceRepository.saveAndFlush(entity);
        hotelSpaConfigRepository.incrementCatalogVersion(hotel.getId());
        publishSpaUpdate(hotel.getId());
        return toDto(saved, null);
    }

    @Transactional
    public void deleteService(String slug, Long serviceId) {
        Hotel hotel = resolveHotel(slug);
        ensureCatalogInitialized(hotel);

        SpaService entity = spaServiceRepository.findByIdAndHotelId(serviceId, hotel.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Spa service not found for hotel " + slug));

        spaServiceRepository.delete(entity);
        hotelSpaConfigRepository.incrementCatalogVersion(hotel.getId());
        publishSpaUpdate(hotel.getId());
    }

    private void applyServiceFields(SpaService entity, UpsertSpaServiceRequest req, boolean isCreate) {
        String cleanName = req.getName() != null ? req.getName().trim() : "";
        String cleanCategory = req.getCategory() != null ? req.getCategory().trim() : "";
        if (cleanName.isEmpty()) {
            throw new IllegalArgumentException("Service name is required.");
        }
        if (cleanCategory.isEmpty()) {
            throw new IllegalArgumentException("Category is required.");
        }

        int durationMins = req.getDurationMins() != null && req.getDurationMins() >= 5 ? req.getDurationMins() : 60;
        String durationLabel = req.getDuration() != null && !req.getDuration().trim().isEmpty()
                ? req.getDuration().trim()
                : durationMins + " min";

        BigDecimal uniformPrice = sanitizePrice(req.getUniformPrice(), "Uniform price");
        boolean supportsCouple = req.getSupportsCouple() != null ? req.getSupportsCouple() : true;
        BigDecimal uniformCouplePrice = req.getUniformCouplePrice() != null
                ? sanitizePrice(req.getUniformCouplePrice(), "Couple price")
                : uniformPrice.multiply(BigDecimal.valueOf(2));

        SpaPricingMode pricingMode = req.getPricingMode() != null ? req.getPricingMode() : SpaPricingMode.UNIFORM;

        entity.setName(cleanName);
        entity.setCategory(cleanCategory);
        entity.setDurationLabel(durationLabel);
        entity.setDurationMins(durationMins);
        entity.setDescription(req.getDesc() != null ? req.getDesc().trim() : "");
        entity.setImageUrl(req.getImage() != null && !req.getImage().trim().isEmpty()
                ? req.getImage().trim()
                : "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80");
        entity.setPricingMode(pricingMode);
        entity.setUniformPrice(uniformPrice);
        entity.setUniformCouplePrice(supportsCouple ? uniformCouplePrice : uniformPrice);
        entity.setSupportsCouple(supportsCouple);
        entity.setAvailable(req.getAvailable() != null ? req.getAvailable() : (isCreate || entity.isAvailable()));

        // Preserve configured custom room prices when switching back to UNIFORM unless
        // explicit list is supplied.
        // On create in UNIFORM mode, only persist room-type rows if any active custom
        // override was explicitly sent.
        if (req.getRoomTypePrices() != null) {
            boolean shouldSync = !isCreate
                    || pricingMode == SpaPricingMode.ROOM_TYPE_SPECIFIC
                    || req.getRoomTypePrices().stream().anyMatch(r -> r != null && r.isActive());
            if (shouldSync) {
                syncRoomPrices(entity, req.getRoomTypePrices(), supportsCouple);
            }
        }
    }

    private void syncRoomPrices(SpaService entity, List<SpaRoomTypePriceDto> requested, boolean supportsCouple) {
        Map<String, SpaServiceRoomPrice> existingByNorm = new LinkedHashMap<>();
        for (SpaServiceRoomPrice existing : entity.getRoomPrices()) {
            existingByNorm.put(existing.getNormalizedRoomType(), existing);
        }

        Map<String, SpaRoomTypePriceDto> dedupedInput = new LinkedHashMap<>();
        for (SpaRoomTypePriceDto dto : requested) {
            if (dto == null || dto.getRoomType() == null || dto.getRoomType().trim().isEmpty()) {
                continue;
            }
            String norm = normalizeRoomType(dto.getRoomType());
            dedupedInput.put(norm, dto);
        }

        List<SpaServiceRoomPrice> nextList = new ArrayList<>();
        for (Map.Entry<String, SpaRoomTypePriceDto> entry : dedupedInput.entrySet()) {
            String norm = entry.getKey();
            SpaRoomTypePriceDto dto = entry.getValue();
            BigDecimal single = sanitizePrice(dto.getSinglePrice(),
                    "Room type single price (" + dto.getRoomType().trim() + ")");
            BigDecimal couple = dto.getCouplePrice() != null
                    ? sanitizePrice(dto.getCouplePrice(), "Room type couple price (" + dto.getRoomType().trim() + ")")
                    : single.multiply(BigDecimal.valueOf(2));

            SpaServiceRoomPrice row = existingByNorm.getOrDefault(norm, new SpaServiceRoomPrice());
            row.setSpaService(entity);
            row.setRoomType(dto.getRoomType().trim());
            row.setNormalizedRoomType(norm);
            row.setSinglePrice(single);
            row.setCouplePrice(supportsCouple ? couple : single);
            row.setActive(dto.isActive());
            nextList.add(row);
        }

        entity.getRoomPrices().clear();
        entity.getRoomPrices().addAll(nextList);
    }

    private BigDecimal sanitizePrice(BigDecimal raw, String label) {
        if (raw == null) {
            throw new IllegalArgumentException(label + " is required.");
        }
        if (raw.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException(label + " cannot be negative.");
        }
        return raw.setScale(2, RoundingMode.HALF_UP);
    }

    private SpaServiceDto toDto(SpaService entity, String targetRoomType) {
        SpaServiceDto dto = new SpaServiceDto();
        dto.setId(entity.getId());
        dto.setSourceKey(entity.getSourceKey());
        dto.setName(entity.getName());
        dto.setCategory(entity.getCategory());
        dto.setDuration(entity.getDurationLabel());
        dto.setDurationMins(entity.getDurationMins());
        dto.setDesc(entity.getDescription());
        dto.setImage(entity.getImageUrl());
        dto.setPricingMode(entity.getPricingMode());
        dto.setUniformPrice(entity.getUniformPrice());
        dto.setUniformCouplePrice(entity.getUniformCouplePrice());
        dto.setSupportsCouple(entity.isSupportsCouple());
        dto.setAvailable(entity.isAvailable());
        dto.setRoomTypePrices(entity.getRoomPrices().stream()
                .map(SpaRoomTypePriceDto::fromEntity)
                .collect(Collectors.toList()));

        if (entity.getPricingMode() == SpaPricingMode.ROOM_TYPE_SPECIFIC && targetRoomType != null
                && !targetRoomType.isBlank()) {
            SpaServiceRoomPrice matched = matchRoomPrice(entity.getRoomPrices(), targetRoomType);
            if (matched != null) {
                dto.setEffectivePrice(matched.getSinglePrice());
                dto.setEffectiveCouplePrice(
                        entity.isSupportsCouple() ? matched.getCouplePrice() : matched.getSinglePrice());
                dto.setAppliedRoomType(matched.getRoomType());
                dto.setHasCustomRoomPrice(true);
                return dto;
            }
        }

        dto.setEffectivePrice(entity.getUniformPrice());
        dto.setEffectiveCouplePrice(
                entity.isSupportsCouple() ? entity.getUniformCouplePrice() : entity.getUniformPrice());
        dto.setAppliedRoomType(null);
        dto.setHasCustomRoomPrice(false);
        return dto;
    }

    private SpaServiceRoomPrice matchRoomPrice(List<SpaServiceRoomPrice> prices, String targetRoomType) {
        String normalizedTarget = normalizeRoomType(targetRoomType);
        if (normalizedTarget.isEmpty() || prices == null || prices.isEmpty()) {
            return null;
        }

        // 1. Exact normalized room-type match (e.g. "Deluxe King" -> "Deluxe King")
        for (SpaServiceRoomPrice rp : prices) {
            if (rp.isActive() && normalizedTarget.equals(rp.getNormalizedRoomType())) {
                return rp;
            }
        }

        // 2. Tier/category match (e.g. "Executive Suite" matches "Suite" or vice versa,
        // "Deluxe King" matches "Deluxe")
        for (String tier : TIER_KEYWORDS) {
            if (normalizedTarget.contains(tier)) {
                for (SpaServiceRoomPrice rp : prices) {
                    if (rp.isActive() && rp.getNormalizedRoomType().contains(tier)) {
                        return rp;
                    }
                }
            }
        }
        return null;
    }

    private String resolveRoomType(Hotel hotel, String roomNumber, String explicitRoomType) {
        if (explicitRoomType != null && !explicitRoomType.trim().isEmpty()) {
            return explicitRoomType.trim();
        }
        if (roomNumber != null && !roomNumber.trim().isEmpty()) {
            Optional<Room> roomOpt = roomRepository.findByHotelAndRoomNumber(hotel, roomNumber.trim());
            if (roomOpt.isPresent()) {
                Room r = roomOpt.get();
                if (r.getTypeFull() != null && !r.getTypeFull().isBlank()) {
                    return r.getTypeFull().trim();
                }
                if (r.getTypeTag() != null && !r.getTypeTag().isBlank()) {
                    return r.getTypeTag().trim();
                }
            }
        }
        return null;
    }

    private List<String> collectHotelRoomTypes(Hotel hotel, List<SpaService> services) {
        LinkedHashMap<String, String> byNorm = new LinkedHashMap<>();
        if (roomTypeRepository != null) {
            for (RoomType roomType : roomTypeRepository.findByHotelOrderByNameAsc(hotel)) {
                String candidate = roomType.getName() != null && !roomType.getName().isBlank()
                        ? roomType.getName()
                        : roomType.getTag();
                if (candidate != null && !candidate.isBlank()) {
                    String clean = candidate.trim();
                    byNorm.putIfAbsent(normalizeRoomType(clean), clean);
                }
            }
        }
        return new ArrayList<>(byNorm.values());
    }

    private static boolean shouldSeedBaselineDefaults(Hotel hotel) {
        String slug = hotel != null && hotel.getSlug() != null ? hotel.getSlug().trim() : "";
        return "grand-adp".equalsIgnoreCase(slug);
    }

    private HotelSpaConfig ensureCatalogInitialized(Hotel hotel) {
        Optional<HotelSpaConfig> currentTxConfig = hotelSpaConfigRepository.findByHotelId(hotel.getId());
        if (currentTxConfig.isPresent() && currentTxConfig.get().isCatalogSeeded()) {
            return currentTxConfig.get();
        }

        Object lock = hotelSeedLocks.computeIfAbsent(hotel.getId(), ignored -> new Object());
        synchronized (lock) {
            try {
                requiresNewTx.execute(status -> {
                    Optional<HotelSpaConfig> existingOpt = hotelSpaConfigRepository.findByHotelId(hotel.getId());
                    if (existingOpt.isPresent()) {
                        HotelSpaConfig existing = existingOpt.get();
                        if (!existing.isCatalogSeeded() && spaServiceRepository.countByHotelId(hotel.getId()) == 0) {
                            if (shouldSeedBaselineDefaults(hotel)) {
                                seedBaselineServices(hotel);
                            }
                            existing.setCatalogSeeded(true);
                            existing.bumpVersion();
                            return hotelSpaConfigRepository.save(existing);
                        }
                        return existing;
                    }

                    boolean alreadyHasRows = spaServiceRepository.countByHotelId(hotel.getId()) > 0;
                    if (!alreadyHasRows && shouldSeedBaselineDefaults(hotel)) {
                        seedBaselineServices(hotel);
                    }
                    HotelSpaConfig created = new HotelSpaConfig(hotel, true, 1L);
                    created.setCategoriesJson(serializeCategories(DEFAULT_CATEGORIES));
                    return hotelSpaConfigRepository.save(created);
                });
            } catch (DataIntegrityViolationException ex) {
                return hotelSpaConfigRepository.findByHotelId(hotel.getId())
                        .orElseThrow(() -> ex);
            }
            return hotelSpaConfigRepository.findByHotelId(hotel.getId())
                    .orElseGet(() -> new HotelSpaConfig(hotel, true, 1L));
        }
    }

    private void seedBaselineServices(Hotel hotel) {
        List<SpaService> batch = new ArrayList<>();
        for (SeedTreatment seed : BASELINE_TREATMENTS) {
            SpaService service = new SpaService();
            service.setHotel(hotel);
            service.setSourceKey(seed.sourceKey());
            service.setName(seed.name());
            service.setCategory(seed.category());
            service.setDurationLabel(seed.duration());
            service.setDurationMins(seed.durationMins());
            service.setDescription(seed.desc());
            service.setImageUrl(seed.image());
            service.setPricingMode(SpaPricingMode.UNIFORM);
            service.setUniformPrice(BigDecimal.valueOf(seed.price()));
            service.setUniformCouplePrice(BigDecimal.valueOf(seed.couplePrice()));
            service.setSupportsCouple(seed.supportsCouple());
            service.setAvailable(true);
            batch.add(service);
        }
        spaServiceRepository.saveAll(batch);
    }

    private Hotel resolveHotel(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new IllegalArgumentException("Hotel slug is required.");
        }
        String trimmed = slug.trim();
        return hotelRepository.findBySlug(trimmed.toLowerCase(Locale.ROOT))
                .or(() -> hotelRepository.findBySlug(trimmed))
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with slug: " + slug));
    }

    private String normalizeCategoryInput(String raw) {
        String clean = raw != null ? raw.trim().replaceAll("\\s+", " ") : "";
        if (clean.isEmpty()) {
            throw new IllegalArgumentException("Category name is required.");
        }
        if (clean.length() > 80) {
            throw new IllegalArgumentException("Category name must be 80 characters or fewer.");
        }
        return clean;
    }

    private List<String> resolveCategories(HotelSpaConfig config, List<SpaService> hotelServices) {
        if (config.getCategoriesJson() == null) {
            LinkedHashMap<String, String> merged = new LinkedHashMap<>();
            for (String preset : DEFAULT_CATEGORIES) {
                merged.putIfAbsent(preset.toLowerCase(Locale.ROOT), preset);
            }
            if (hotelServices != null) {
                for (SpaService svc : hotelServices) {
                    if (svc.getCategory() != null && !svc.getCategory().isBlank()) {
                        String clean = svc.getCategory().trim();
                        merged.putIfAbsent(clean.toLowerCase(Locale.ROOT), clean);
                    }
                }
            }
            List<String> initial = new ArrayList<>(merged.values());
            config.setCategoriesJson(serializeCategories(initial));
            hotelSpaConfigRepository.saveAndFlush(config);
            return initial;
        }

        try {
            List<String> parsed = OBJECT_MAPPER.readValue(config.getCategoriesJson(),
                    new TypeReference<List<String>>() {
                    });
            LinkedHashMap<String, String> deduped = new LinkedHashMap<>();
            if (parsed != null) {
                for (String item : parsed) {
                    if (item != null && !item.trim().isEmpty()) {
                        String clean = item.trim();
                        deduped.putIfAbsent(clean.toLowerCase(Locale.ROOT), clean);
                    }
                }
            }
            return new ArrayList<>(deduped.values());
        } catch (Exception ex) {
            return new ArrayList<>(DEFAULT_CATEGORIES);
        }
    }

    private void ensureCategoryPresent(HotelSpaConfig config, String category) {
        if (category == null || category.trim().isEmpty()) {
            return;
        }
        List<String> existing = resolveCategories(config, List.of());
        String clean = category.trim();
        if (existing.stream().noneMatch(c -> c.equalsIgnoreCase(clean))) {
            existing.add(clean);
            config.setCategoriesJson(serializeCategories(existing));
            hotelSpaConfigRepository.saveAndFlush(config);
        }
    }

    private String serializeCategories(List<String> categories) {
        try {
            return OBJECT_MAPPER.writeValueAsString(categories != null ? categories : List.of());
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to serialize Spa categories.", ex);
        }
    }

    public record SpaBookingQuote(
            Long serviceId,
            String serviceName,
            String duration,
            String sessionType,
            int peopleCount,
            BigDecimal totalAmountInr) {
    }

    @Transactional(readOnly = true)
    public SpaBookingQuote resolveGuestSpaQuote(
            Long hotelId,
            String roomType,
            String spaServiceIdOrKey,
            String rawSessionType,
            int rawPeopleCount) {
        Hotel hotel = hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel not found with id: " + hotelId));
        ensureCatalogInitialized(hotel);

        String lookup = spaServiceIdOrKey != null ? spaServiceIdOrKey.trim() : "";
        if (lookup.isEmpty()) {
            throw new IllegalArgumentException("Spa service identifier is required.");
        }

        List<SpaService> all = spaServiceRepository.findByHotelIdOrderByCategoryAscIdAsc(hotelId);
        SpaService matched = null;
        for (SpaService svc : all) {
            if (svc.getSourceKey() != null && svc.getSourceKey().equalsIgnoreCase(lookup)) {
                matched = svc;
                break;
            }
            if (svc.getId() != null && String.valueOf(svc.getId()).equals(lookup)) {
                matched = svc;
                break;
            }
        }
        if (matched == null || !matched.isAvailable()) {
            throw new ResourceNotFoundException("This spa treatment is currently unavailable.");
        }

        SpaServiceDto priced = toDto(matched, roomType);
        BigDecimal singlePrice = priced.getEffectivePrice() != null ? priced.getEffectivePrice() : BigDecimal.ZERO;
        BigDecimal couplePrice = priced.getEffectiveCouplePrice() != null ? priced.getEffectiveCouplePrice() : singlePrice;

        String normSession = rawSessionType != null ? rawSessionType.trim().toLowerCase(Locale.ROOT) : "single";
        String resolvedSession;
        int resolvedPeople;
        BigDecimal totalAmount;

        if ("couple".equals(normSession) && matched.isSupportsCouple()) {
            resolvedSession = "couple";
            resolvedPeople = 2;
            totalAmount = couplePrice;
        } else if ("group".equals(normSession) || "multiple".equals(normSession) || rawPeopleCount >= 2) {
            resolvedSession = "group";
            resolvedPeople = Math.max(2, Math.min(20, rawPeopleCount));
            totalAmount = singlePrice.multiply(BigDecimal.valueOf(resolvedPeople));
        } else {
            resolvedSession = "single";
            resolvedPeople = 1;
            totalAmount = singlePrice;
        }

        return new SpaBookingQuote(
                matched.getId(),
                matched.getName(),
                matched.getDurationLabel() != null && !matched.getDurationLabel().isBlank()
                        ? matched.getDurationLabel()
                        : (matched.getDurationMins() != null ? matched.getDurationMins() + " min" : "60 min"),
                resolvedSession,
                resolvedPeople,
                totalAmount.setScale(2, RoundingMode.HALF_UP));
    }

    public static String normalizeRoomType(String raw) {
        if (raw == null)
            return "";
        return raw.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }
}
