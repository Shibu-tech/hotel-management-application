package com.hotel.backend.config;

import com.hotel.backend.security.ServiceAccessInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class ServiceInterceptorConfig implements WebMvcConfigurer {

    private final ServiceAccessInterceptor serviceAccessInterceptor;

    public ServiceInterceptorConfig(ServiceAccessInterceptor serviceAccessInterceptor) {
        this.serviceAccessInterceptor = serviceAccessInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(serviceAccessInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns(
                        "/api/health",
                        "/api/admin/**",
                        "/api/auth/**",
                        "/api/images/**",
                        "/api/hotels/*/services/**",
                        "/api/hotels/*/public/**",
                        "/api/guest-auth/login",
                        "/api/guest-auth/session",
                        "/api/guest-auth/logout",
                        "/api/guest-auth/services"
                );
    }
}
