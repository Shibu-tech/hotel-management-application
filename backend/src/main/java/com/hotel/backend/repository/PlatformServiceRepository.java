package com.hotel.backend.repository;

import com.hotel.backend.model.PlatformService;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface PlatformServiceRepository extends JpaRepository<PlatformService, String> {

    List<PlatformService> findAllByOrderBySortOrderAsc();
}
