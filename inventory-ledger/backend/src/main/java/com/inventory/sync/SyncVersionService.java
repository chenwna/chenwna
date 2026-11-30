package com.inventory.sync;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class SyncVersionService {

    private final SyncStateMapper syncStateMapper;

    public long currentVersion() {
        Long version = syncStateMapper.currentVersion();
        if (version == null) {
            syncStateMapper.ensureRow();
            version = syncStateMapper.currentVersion();
        }
        return version == null ? 1L : version;
    }

    /**
     * 在当前业务事务内递增全局版本号。
     */
    public long bump() {
        syncStateMapper.ensureRow();
        syncStateMapper.bump();
        return currentVersion();
    }

    public static String format(long version) {
        return "v" + version;
    }

    public static Long parse(String version) {
        if (version == null || version.isBlank()) {
            return null;
        }
        String trimmed = version.trim();
        if (trimmed.startsWith("v") || trimmed.startsWith("V")) {
            trimmed = trimmed.substring(1);
        }
        try {
            return Long.parseLong(trimmed);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
