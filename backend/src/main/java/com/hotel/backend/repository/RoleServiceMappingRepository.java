package com.hotel.backend.repository;

import com.hotel.backend.model.RoleServiceMapping;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface RoleServiceMappingRepository extends JpaRepository<RoleServiceMapping, Long> {

    List<RoleServiceMapping> findAllByOrderByIdAsc();

    List<RoleServiceMapping> findByServiceKeyOrderByIdAsc(String serviceKey);

    Optional<RoleServiceMapping> findByServiceKeyAndRoleNameAndModuleKey(
            String serviceKey, String roleName, String moduleKey);
}
