-- 库存管理台账系统 · MySQL 8.0 建表脚本
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS department (
    id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_department_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='部门';

CREATE TABLE IF NOT EXISTS sys_user (
    id BIGINT NOT NULL,
    username VARCHAR(50) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    display_name VARCHAR(100) DEFAULT NULL,
    role VARCHAR(20) NOT NULL,
    department_id BIGINT DEFAULT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until DATETIME(3) DEFAULT NULL,
    must_change_password TINYINT(1) NOT NULL DEFAULT 0,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_username (username),
    KEY idx_user_role (role),
    KEY idx_user_department (department_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户';

CREATE TABLE IF NOT EXISTS goods (
    id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    barcode VARCHAR(64) DEFAULT NULL,
    name VARCHAR(100) NOT NULL,
    department_id BIGINT NOT NULL,
    spec VARCHAR(200) DEFAULT NULL,
    main_unit VARCHAR(20) NOT NULL,
    min_unit VARCHAR(20) DEFAULT NULL,
    conversion_rate INT NOT NULL DEFAULT 1,
    location VARCHAR(100) NOT NULL,
    unit_price DECIMAL(12,2) NOT NULL,
    supplier VARCHAR(100) NOT NULL,
    inbound_date DATE NOT NULL,
    shelf_life_days INT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'IN_STOCK',
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_goods_sku (sku),
    UNIQUE KEY uk_goods_barcode (barcode),
    KEY idx_goods_department (department_id),
    KEY idx_goods_status (status),
    KEY idx_goods_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='货物台账';

CREATE TABLE IF NOT EXISTS goods_image (
    id BIGINT NOT NULL,
    goods_id BIGINT NOT NULL,
    url VARCHAR(500) NOT NULL,
    sort INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_image_goods (goods_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='货物图片';

CREATE TABLE IF NOT EXISTS batch (
    id BIGINT NOT NULL,
    goods_id BIGINT NOT NULL,
    batch_no VARCHAR(64) NOT NULL,
    production_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    inbound_qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    current_qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    location VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_batch_goods_expiry (goods_id, expiry_date),
    KEY idx_batch_status_expiry (status, expiry_date),
    KEY idx_batch_no (batch_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='批次';

CREATE TABLE IF NOT EXISTS stock (
    id BIGINT NOT NULL,
    goods_id BIGINT NOT NULL,
    location VARCHAR(100) NOT NULL,
    qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_stock_goods_location (goods_id, location),
    KEY idx_stock_location (location)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='库位库存';

CREATE TABLE IF NOT EXISTS stock_flow (
    id BIGINT NOT NULL,
    biz_type VARCHAR(20) NOT NULL,
    biz_id BIGINT DEFAULT NULL,
    goods_id BIGINT NOT NULL,
    goods_name VARCHAR(100) DEFAULT NULL,
    main_unit VARCHAR(20) DEFAULT NULL,
    before_qty DECIMAL(18,9) NOT NULL,
    after_qty DECIMAL(18,9) NOT NULL,
    change_qty DECIMAL(18,9) NOT NULL,
    batch_no VARCHAR(64) DEFAULT NULL,
    location VARCHAR(100) DEFAULT NULL,
    operator_id BIGINT DEFAULT NULL,
    operator_name VARCHAR(100) DEFAULT NULL,
    reason VARCHAR(500) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_flow_goods_time (goods_id, created_at),
    KEY idx_flow_biz (biz_type, biz_id),
    KEY idx_flow_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='库存流水';

CREATE TABLE IF NOT EXISTS outbound_request (
    id BIGINT NOT NULL,
    request_no VARCHAR(40) NOT NULL,
    goods_id BIGINT NOT NULL,
    goods_name VARCHAR(100) DEFAULT NULL,
    main_qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    min_qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    total_main_qty DECIMAL(18,9) NOT NULL,
    conversion_rate INT NOT NULL DEFAULT 1,
    department_id BIGINT DEFAULT NULL,
    requester_id BIGINT NOT NULL,
    requester_name VARCHAR(100) DEFAULT NULL,
    apply_time DATETIME(3) DEFAULT NULL,
    reason VARCHAR(500) DEFAULT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    reject_reason VARCHAR(200) DEFAULT NULL,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ob_no (request_no),
    KEY idx_ob_goods (goods_id),
    KEY idx_ob_status_time (status, created_at),
    KEY idx_ob_requester (requester_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='出库申请';

CREATE TABLE IF NOT EXISTS inbound_order (
    id BIGINT NOT NULL,
    order_no VARCHAR(40) NOT NULL,
    goods_id BIGINT NOT NULL,
    supplier VARCHAR(100) DEFAULT NULL,
    qty DECIMAL(18,9) NOT NULL,
    main_unit VARCHAR(20) DEFAULT NULL,
    location VARCHAR(100) NOT NULL,
    production_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    batch_no VARCHAR(64) NOT NULL,
    unit_price DECIMAL(12,2) NOT NULL,
    reason VARCHAR(500) DEFAULT NULL,
    operator_id BIGINT DEFAULT NULL,
    operator_name VARCHAR(100) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_in_no (order_no),
    KEY idx_in_goods_time (goods_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='入库单';

CREATE TABLE IF NOT EXISTS transfer_order (
    id BIGINT NOT NULL,
    order_no VARCHAR(40) NOT NULL,
    goods_id BIGINT NOT NULL,
    from_location VARCHAR(100) NOT NULL,
    to_location VARCHAR(100) NOT NULL,
    qty DECIMAL(18,9) NOT NULL,
    reason VARCHAR(500) DEFAULT NULL,
    operator_id BIGINT DEFAULT NULL,
    operator_name VARCHAR(100) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_tr_no (order_no),
    KEY idx_tr_goods_time (goods_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='调拨单';

CREATE TABLE IF NOT EXISTS stocktake_order (
    id BIGINT NOT NULL,
    order_no VARCHAR(40) NOT NULL,
    scope_type VARCHAR(20) NOT NULL,
    scope_value VARCHAR(100) DEFAULT NULL,
    goods_id BIGINT NOT NULL,
    location VARCHAR(100) DEFAULT NULL,
    batch_no VARCHAR(64) DEFAULT NULL,
    book_qty DECIMAL(18,9) NOT NULL,
    actual_qty DECIMAL(18,9) NOT NULL,
    diff_qty DECIMAL(18,9) NOT NULL,
    reason VARCHAR(200) NOT NULL,
    operator_id BIGINT DEFAULT NULL,
    operator_name VARCHAR(100) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_st_no (order_no),
    KEY idx_st_goods_time (goods_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='盘点单';

CREATE TABLE IF NOT EXISTS operation_log (
    id BIGINT NOT NULL,
    operator_id BIGINT DEFAULT NULL,
    operator_name VARCHAR(100) DEFAULT NULL,
    role VARCHAR(20) DEFAULT NULL,
    action_type VARCHAR(50) NOT NULL,
    module VARCHAR(50) NOT NULL,
    content VARCHAR(1000) DEFAULT NULL,
    before_summary VARCHAR(1000) DEFAULT NULL,
    after_summary VARCHAR(1000) DEFAULT NULL,
    ip VARCHAR(64) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_log_time (created_at),
    KEY idx_log_operator (operator_id),
    KEY idx_log_module (module)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='操作日志';

CREATE TABLE IF NOT EXISTS notification (
    id BIGINT NOT NULL,
    recipient_id BIGINT NOT NULL,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(200) NOT NULL,
    content VARCHAR(1000) DEFAULT NULL,
    biz_type VARCHAR(40) DEFAULT NULL,
    biz_id BIGINT DEFAULT NULL,
    read_at DATETIME(3) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_notif_recipient_read (recipient_id, read_at),
    KEY idx_notif_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知';

CREATE TABLE IF NOT EXISTS sys_setting (
    setting_key VARCHAR(64) NOT NULL,
    setting_value VARCHAR(500) DEFAULT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统设置';

CREATE TABLE IF NOT EXISTS sync_state (
    id INT NOT NULL,
    version BIGINT NOT NULL DEFAULT 1,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='同步版本';

CREATE TABLE IF NOT EXISTS sync_log (
    id BIGINT NOT NULL,
    client_id VARCHAR(64) DEFAULT NULL,
    base_version VARCHAR(40) DEFAULT NULL,
    server_version VARCHAR(40) DEFAULT NULL,
    action VARCHAR(50) DEFAULT NULL,
    result VARCHAR(20) DEFAULT NULL,
    detail VARCHAR(1000) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_synclog_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='同步日志';
