package com.inventory.setting;

import com.inventory.common.BizException;
import com.inventory.log.OperationLogService;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class SettingService {

    private static final Set<String> ALLOWED = Set.of("expiring_days", "system_name", "sync_poll_seconds");

    private final SysSettingMapper settingMapper;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public Map<String, String> all() {
        Map<String, String> map = new LinkedHashMap<>();
        settingMapper.selectList(null).forEach(s -> map.put(s.getSettingKey(), s.getSettingValue()));
        map.putIfAbsent("expiring_days", "30");
        map.putIfAbsent("system_name", "库存管理台账系统");
        map.putIfAbsent("sync_poll_seconds", "3");
        return map;
    }

    public int expiringDays() {
        String value = all().get("expiring_days");
        try {
            return Integer.parseInt(value);
        } catch (Exception ex) {
            return 30;
        }
    }

    @Transactional
    public Map<String, String> update(Map<String, String> values) {
        if (values == null || values.isEmpty()) {
            throw BizException.badRequest("没有需要修改的设置");
        }
        Map<String, String> before = all();
        for (Map.Entry<String, String> entry : values.entrySet()) {
            String key = entry.getKey();
            if (!ALLOWED.contains(key)) {
                throw BizException.badRequest("不支持的设置项：" + key);
            }
            String value = entry.getValue() == null ? "" : entry.getValue().trim();
            validate(key, value);
            SysSetting setting = settingMapper.selectById(key);
            if (setting == null) {
                setting = new SysSetting();
                setting.setSettingKey(key);
                setting.setSettingValue(value);
                setting.setUpdatedAt(LocalDateTime.now());
                settingMapper.insert(setting);
            } else {
                setting.setSettingValue(value);
                setting.setUpdatedAt(LocalDateTime.now());
                settingMapper.updateById(setting);
            }
        }
        syncVersionService.bump();
        Map<String, String> after = all();
        logService.record("UPDATE", "SETTINGS", "修改系统设置", before.toString(), after.toString());
        return after;
    }

    private void validate(String key, String value) {
        switch (key) {
            case "expiring_days" -> {
                int days = parseInt(value, "临期阈值");
                if (days < 0 || days > 3650) {
                    throw BizException.badRequest("临期阈值需为 0-3650 天");
                }
            }
            case "sync_poll_seconds" -> {
                int seconds = parseInt(value, "同步轮询间隔");
                if (seconds < 1 || seconds > 60) {
                    throw BizException.badRequest("同步轮询间隔需为 1-60 秒");
                }
            }
            case "system_name" -> {
                if (value.isEmpty() || value.length() > 100) {
                    throw BizException.badRequest("系统名称长度需为 1-100 个字符");
                }
            }
            default -> {
            }
        }
    }

    private int parseInt(String value, String label) {
        try {
            return Integer.parseInt(value);
        } catch (Exception ex) {
            throw BizException.badRequest(label + "必须是整数");
        }
    }
}
