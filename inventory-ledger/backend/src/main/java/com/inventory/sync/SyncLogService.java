package com.inventory.sync;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 同步审计日志独立提交，确保冲突/失败记录不会随业务事务回滚。
 */
@Service
@RequiredArgsConstructor
public class SyncLogService {

    private final SyncLogMapper syncLogMapper;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void log(String clientId, String baseVersion, String serverVersion, String action,
                    String result, String detail) {
        SyncLog log = new SyncLog();
        log.setClientId(clientId);
        log.setBaseVersion(baseVersion);
        log.setServerVersion(serverVersion);
        log.setAction(action);
        log.setResult(result);
        log.setDetail(detail != null && detail.length() > 1000 ? detail.substring(0, 1000) : detail);
        syncLogMapper.insert(log);
    }
}
