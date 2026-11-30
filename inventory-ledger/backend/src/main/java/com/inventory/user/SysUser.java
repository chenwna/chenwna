package com.inventory.user;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.Version;
import com.inventory.common.BaseEntity;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.time.LocalDateTime;

@Data
@EqualsAndHashCode(callSuper = true)
@TableName("sys_user")
public class SysUser extends BaseEntity {

    private String username;
    private String passwordHash;
    private String displayName;
    private String role;
    private Long departmentId;
    private String status;
    private Integer failedAttempts;
    private LocalDateTime lockedUntil;
    private Boolean mustChangePassword;

    @Version
    private Integer version;
}
