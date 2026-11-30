package com.inventory.common;

import lombok.Data;

@Data
public class PageQuery {
    private long page = 1;
    private long size = 10;

    public long safePage() {
        return Math.max(1, page);
    }

    public long safeSize() {
        return Math.min(100, Math.max(1, size));
    }
}
