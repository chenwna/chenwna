package com.inventory.log;

import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import com.inventory.security.WebUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class OperationLogService {

    private final OperationLogMapper mapper;

    public void record(String actionType, String module, String content) {
        record(actionType, module, content, null, null);
    }

    public void record(String actionType, String module, String content, String before, String after) {
        UserPrincipal principal = SecurityUtils.principalOrNull();
        Long operatorId = principal != null ? principal.id() : null;
        String operatorName = principal != null ? principal.displayName() : "anonymous";
        String role = principal != null ? principal.role() : null;
        write(operatorId, operatorName, role, actionType, module, content, before, after, WebUtils.currentIp());
    }

    public void write(Long operatorId, String operatorName, String role, String actionType, String module,
                      String content, String before, String after, String ip) {
        OperationLog log = new OperationLog();
        log.setOperatorId(operatorId);
        log.setOperatorName(cut(operatorName, 100));
        log.setRole(cut(role, 20));
        log.setActionType(cut(actionType, 50));
        log.setModule(cut(module, 50));
        log.setContent(cut(content, 1000));
        log.setBeforeSummary(cut(before, 1000));
        log.setAfterSummary(cut(after, 1000));
        log.setIp(cut(ip, 64));
        mapper.insert(log);
    }

    private String cut(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() > max ? value.substring(0, max) : value;
    }
}
