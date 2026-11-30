package com.inventory.security;

public record UserPrincipal(Long id, String username, String displayName, String role,
                            Long departmentId, String csrf) {

    public boolean isAdmin() {
        return "ADMIN".equals(role);
    }
}
