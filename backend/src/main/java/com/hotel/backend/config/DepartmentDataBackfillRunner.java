package com.hotel.backend.config;

import com.hotel.backend.model.Hotel;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.service.HotelDepartmentService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Ensures every existing hotel has the 4 standard operational department dashboards
 * (Housekeeping, Dining, Maintenance, Spa) and normalizes any legacy Supervisor or
 * Fulfiller accounts that were originally seeded without an assigned department_id.
 */
@Component
public class DepartmentDataBackfillRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DepartmentDataBackfillRunner.class);

    private final HotelRepository hotelRepository;
    private final HotelDepartmentService hotelDepartmentService;

    public DepartmentDataBackfillRunner(
            HotelRepository hotelRepository,
            HotelDepartmentService hotelDepartmentService) {
        this.hotelRepository = hotelRepository;
        this.hotelDepartmentService = hotelDepartmentService;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        for (Hotel hotel : hotelRepository.findAll()) {
            try {
                hotelDepartmentService.backfillStaffDepartmentsForHotel(hotel);
            } catch (Exception ex) {
                log.warn("Failed to backfill departments for hotel {}: {}", hotel.getSlug(), ex.getMessage());
            }
        }
    }
}
