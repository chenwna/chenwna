package com.inventory.security;

import com.inventory.common.BizException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

public final class SecurityUtils {

    private SecurityUtils() {
    }

    public static UserPrincipal principalOrNull() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof UserPrincipal p) {
            return p;
        }
        return null;
    }

    public static UserPrincipal principal() {
        UserPrincipal p = principalOrNull();
        if (p == null) {
            throw BizException.unauthorized("未登录或登录已过期");
        }
        return p;
    }

    public static Long userId() {
        return principal().id();
    }

    public static boolean isAdmin() {
        UserPrincipal p = principalOrNull();
        return p != null && p.isAdmin();
    }
}
