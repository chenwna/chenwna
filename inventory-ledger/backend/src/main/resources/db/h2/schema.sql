-- 库存管理台账系统 · H2 (MySQL 兼容模式) 建表脚本
-- 生产环境请使用 db/mysql/schema.sql

CREATE TABLE IF NOT EXISTS department (
    id BIGINT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_department_name ON department(name);

CREATE TABLE IF NOT EXISTS sys_user (
    id BIGINT PRIMARY KEY,
    username VARCHAR(50) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    display_name VARCHAR(100),
    role VARCHAR(20) NOT NULL,
    department_id BIGINT,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until DATETIME(3),
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_username ON sys_user(username);
CREATE INDEX IF NOT EXISTS idx_user_role ON sys_user(role);
CREATE INDEX IF NOT EXISTS idx_user_department ON sys_user(department_id);

CREATE TABLE IF NOT EXISTS goods (
    id BIGINT PRIMARY KEY,
    sku VARCHAR(32) NOT NULL,
    barcode VARCHAR(64),
    name VARCHAR(100) NOT NULL,
    department_id BIGINT NOT NULL,
    spec VARCHAR(200),
    main_unit VARCHAR(20) NOT NULL,
    min_unit VARCHAR(20),
    conversion_rate INT NOT NULL DEFAULT 1,
    location VARCHAR(100) NOT NULL,
    unit_price DECIMAL(12,2) NOT NULL,
    supplier VARCHAR(100) NOT NULL,
    inbound_date DATE NOT NULL,
    shelf_life_days INT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'IN_STOCK',
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_goods_sku ON goods(sku);
CREATE UNIQUE INDEX IF NOT EXISTS uk_goods_barcode ON goods(barcode);
CREATE INDEX IF NOT EXISTS idx_goods_department ON goods(department_id);
CREATE INDEX IF NOT EXISTS idx_goods_status ON goods(status);
CREATE INDEX IF NOT EXISTS idx_goods_name ON goods(name);

CREATE TABLE IF NOT EXISTS goods_image (
    id BIGINT PRIMARY KEY,
    goods_id BIGINT NOT NULL,
    url VARCHAR(500) NOT NULL,
    sort INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS idx_image_goods ON goods_image(goods_id);

CREATE TABLE IF NOT EXISTS batch (
    id BIGINT PRIMARY KEY,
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
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS idx_batch_goods_expiry ON batch(goods_id, expiry_date);
CREATE INDEX IF NOT EXISTS idx_batch_status_expiry ON batch(status, expiry_date);
CREATE INDEX IF NOT EXISTS idx_batch_no ON batch(batch_no);

CREATE TABLE IF NOT EXISTS stock (
    id BIGINT PRIMARY KEY,
    goods_id BIGINT NOT NULL,
    location VARCHAR(100) NOT NULL,
    qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_stock_goods_location ON stock(goods_id, location);
CREATE INDEX IF NOT EXISTS idx_stock_location ON stock(location);

CREATE TABLE IF NOT EXISTS stock_flow (
    id BIGINT PRIMARY KEY,
    biz_type VARCHAR(20) NOT NULL,
    biz_id BIGINT,
    goods_id BIGINT NOT NULL,
    goods_name VARCHAR(100),
    main_unit VARCHAR(20),
    before_qty DECIMAL(18,9) NOT NULL,
    after_qty DECIMAL(18,9) NOT NULL,
    change_qty DECIMAL(18,9) NOT NULL,
    batch_no VARCHAR(64),
    location VARCHAR(100),
    operator_id BIGINT,
    operator_name VARCHAR(100),
    reason VARCHAR(500),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS idx_flow_goods_time ON stock_flow(goods_id, created_at);
CREATE INDEX IF NOT EXISTS idx_flow_biz ON stock_flow(biz_type, biz_id);
CREATE INDEX IF NOT EXISTS idx_flow_time ON stock_flow(created_at);

CREATE TABLE IF NOT EXISTS outbound_request (
    id BIGINT PRIMARY KEY,
    request_no VARCHAR(40) NOT NULL,
    goods_id BIGINT NOT NULL,
    goods_name VARCHAR(100),
    main_qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    min_qty DECIMAL(18,9) NOT NULL DEFAULT 0,
    total_main_qty DECIMAL(18,9) NOT NULL,
    conversion_rate INT NOT NULL DEFAULT 1,
    department_id BIGINT,
    requester_id BIGINT NOT NULL,
    requester_name VARCHAR(100),
    apply_time DATETIME(3),
    reason VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    reject_reason VARCHAR(200),
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_ob_no ON outbound_request(request_no);
CREATE INDEX IF NOT EXISTS idx_ob_goods ON outbound_request(goods_id);
CREATE INDEX IF NOT EXISTS idx_ob_status_time ON outbound_request(status, created_at);
CREATE INDEX IF NOT EXISTS idx_ob_requester ON outbound_request(requester_id);

CREATE TABLE IF NOT EXISTS inbound_order (
    id BIGINT PRIMARY KEY,
    order_no VARCHAR(40) NOT NULL,
    goods_id BIGINT NOT NULL,
    supplier VARCHAR(100),
    qty DECIMAL(18,9) NOT NULL,
    main_unit VARCHAR(20),
    location VARCHAR(100) NOT NULL,
    production_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    batch_no VARCHAR(64) NOT NULL,
    unit_price DECIMAL(12,2) NOT NULL,
    reason VARCHAR(500),
    operator_id BIGINT,
    operator_name VARCHAR(100),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_in_no ON inbound_order(order_no);
CREATE INDEX IF NOT EXISTS idx_in_goods_time ON inbound_order(goods_id, created_at);

CREATE TABLE IF NOT EXISTS transfer_order (
    id BIGINT PRIMARY KEY,
    order_no VARCHAR(40) NOT NULL,
    goods_id BIGINT NOT NULL,
    from_location VARCHAR(100) NOT NULL,
    to_location VARCHAR(100) NOT NULL,
    qty DECIMAL(18,9) NOT NULL,
    reason VARCHAR(500),
    operator_id BIGINT,
    operator_name VARCHAR(100),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tr_no ON transfer_order(order_no);
CREATE INDEX IF NOT EXISTS idx_tr_goods_time ON transfer_order(goods_id, created_at);

CREATE TABLE IF NOT EXISTS stocktake_order (
    id BIGINT PRIMARY KEY,
    order_no VARCHAR(40) NOT NULL,
    scope_type VARCHAR(20) NOT NULL,
    scope_value VARCHAR(100),
    goods_id BIGINT NOT NULL,
    location VARCHAR(100),
    batch_no VARCHAR(64),
    book_qty DECIMAL(18,9) NOT NULL,
    actual_qty DECIMAL(18,9) NOT NULL,
    diff_qty DECIMAL(18,9) NOT NULL,
    reason VARCHAR(200) NOT NULL,
    operator_id BIGINT,
    operator_name VARCHAR(100),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_st_no ON stocktake_order(order_no);
CREATE INDEX IF NOT EXISTS idx_st_goods_time ON stocktake_order(goods_id, created_at);

CREATE TABLE IF NOT EXISTS operation_log (
    id BIGINT PRIMARY KEY,
    operator_id BIGINT,
    operator_name VARCHAR(100),
    role VARCHAR(20),
    action_type VARCHAR(50) NOT NULL,
    module VARCHAR(50) NOT NULL,
    content VARCHAR(1000),
    before_summary VARCHAR(1000),
    after_summary VARCHAR(1000),
    ip VARCHAR(64),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS idx_log_time ON operation_log(created_at);
CREATE INDEX IF NOT EXISTS idx_log_operator ON operation_log(operator_id);
CREATE INDEX IF NOT EXISTS idx_log_module ON operation_log(module);

CREATE TABLE IF NOT EXISTS notification (
    id BIGINT PRIMARY KEY,
    recipient_id BIGINT NOT NULL,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(200) NOT NULL,
    content VARCHAR(1000),
    biz_type VARCHAR(40),
    biz_id BIGINT,
    read_at DATETIME(3),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS idx_notif_recipient_read ON notification(recipient_id, read_at);
CREATE INDEX IF NOT EXISTS idx_notif_time ON notification(created_at);

CREATE TABLE IF NOT EXISTS sys_setting (
    setting_key VARCHAR(64) PRIMARY KEY,
    setting_value VARCHAR(500),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS sync_state (
    id INT PRIMARY KEY,
    version BIGINT NOT NULL DEFAULT 1,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS sync_log (
    id BIGINT PRIMARY KEY,
    client_id VARCHAR(64),
    base_version VARCHAR(40),
    server_version VARCHAR(40),
    action VARCHAR(50),
    result VARCHAR(20),
    detail VARCHAR(1000),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS idx_synclog_time ON sync_log(created_at);
