package com.hotel.backend.model;

import jakarta.persistence.*;

@Entity
@Table(
    name = "role_service_mappings",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_rsm_service_role_module", columnNames = {"service_key", "role_name", "module_key"})
    },
    indexes = {
        @Index(name = "idx_rsm_service", columnList = "service_key"),
        @Index(name = "idx_rsm_role", columnList = "role_name")
    }
)
public class RoleServiceMapping {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "service_key", nullable = false, length = 64)
    private String serviceKey;

    @Column(name = "role_name", nullable = false, length = 40)
    private String roleName;

    @Column(name = "department_scope", length = 80)
    private String departmentScope;

    @Column(name = "module_key", nullable = false, length = 80)
    private String moduleKey;

    @Column(name = "module_label", nullable = false, length = 140)
    private String moduleLabel;

    @Column(name = "route_pattern", length = 200)
    private String routePattern;

    public RoleServiceMapping() {}

    public RoleServiceMapping(
            String serviceKey,
            String roleName,
            String departmentScope,
            String moduleKey,
            String moduleLabel,
            String routePattern) {
        this.serviceKey = serviceKey;
        this.roleName = roleName;
        this.departmentScope = departmentScope;
        this.moduleKey = moduleKey;
        this.moduleLabel = moduleLabel;
        this.routePattern = routePattern;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getServiceKey() { return serviceKey; }
    public void setServiceKey(String serviceKey) { this.serviceKey = serviceKey; }

    public String getRoleName() { return roleName; }
    public void setRoleName(String roleName) { this.roleName = roleName; }

    public String getDepartmentScope() { return departmentScope; }
    public void setDepartmentScope(String departmentScope) { this.departmentScope = departmentScope; }

    public String getModuleKey() { return moduleKey; }
    public void setModuleKey(String moduleKey) { this.moduleKey = moduleKey; }

    public String getModuleLabel() { return moduleLabel; }
    public void setModuleLabel(String moduleLabel) { this.moduleLabel = moduleLabel; }

    public String getRoutePattern() { return routePattern; }
    public void setRoutePattern(String routePattern) { this.routePattern = routePattern; }
}
