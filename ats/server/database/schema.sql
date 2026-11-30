-- 招聘管理系统（ATS）MySQL 8 业务库结构
-- 24 张表；主键由应用层生成 UUID；时间统一 UTC datetime(3)
-- 不使用外键，仅保留唯一约束与查询索引，引用完整性由服务层保证

SET NAMES utf8mb4;

-- ======================= 组织与招聘配置 =======================

CREATE TABLE IF NOT EXISTS companies (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  credit_code VARCHAR(32) NULL,
  address VARCHAR(255) NULL,
  contact_name VARCHAR(60) NULL,
  contact_phone VARCHAR(30) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  UNIQUE KEY uk_companies_name (name),
  KEY idx_companies_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS job_categories (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  parent_id CHAR(36) NULL,
  level INT NOT NULL DEFAULT 1,
  sort INT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  KEY idx_job_categories_parent (parent_id),
  KEY idx_job_categories_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS jobs (
  id CHAR(36) PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  category_id CHAR(36) NULL,
  company_id CHAR(36) NOT NULL,
  location VARCHAR(120) NULL,
  description TEXT NULL,
  requirements TEXT NULL,
  salary_min DECIMAL(12,2) NULL,
  salary_max DECIMAL(12,2) NULL,
  headcount INT NOT NULL DEFAULT 1,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  created_by VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  updated_by VARCHAR(64) NULL,
  KEY idx_jobs_company_status (company_id, status),
  KEY idx_jobs_category (category_id),
  KEY idx_jobs_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skills (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  category VARCHAR(60) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  UNIQUE KEY uk_skills_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS job_skills (
  job_id CHAR(36) NOT NULL,
  skill_id CHAR(36) NOT NULL,
  PRIMARY KEY (job_id, skill_id),
  KEY idx_job_skills_skill (skill_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS apply_links (
  id CHAR(36) PRIMARY KEY,
  token VARCHAR(40) NOT NULL,
  job_id CHAR(36) NOT NULL,
  company_id CHAR(36) NOT NULL,
  channel VARCHAR(60) NULL,
  campaign VARCHAR(120) NULL,
  expires_at DATETIME(3) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  submit_count INT NOT NULL DEFAULT 0,
  created_by VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  updated_by VARCHAR(64) NULL,
  UNIQUE KEY uk_apply_links_token (token),
  KEY idx_apply_links_job_status (job_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ======================= 候选人域 =======================

CREATE TABLE IF NOT EXISTS candidates (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  gender VARCHAR(10) NULL,
  age INT NULL,
  ethnicity VARCHAR(30) NULL,
  political_status VARCHAR(30) NULL,
  province VARCHAR(60) NULL,
  city VARCHAR(60) NULL,
  district VARCHAR(60) NULL,
  address_detail VARCHAR(255) NULL,
  education_level VARCHAR(30) NULL,
  education_type VARCHAR(30) NULL,
  school VARCHAR(120) NULL,
  major VARCHAR(120) NULL,
  expected_salary_min DECIMAL(12,2) NULL,
  expected_salary_max DECIMAL(12,2) NULL,
  salary_unit VARCHAR(20) NULL DEFAULT '元/月',
  email VARCHAR(120) NULL,
  phone VARCHAR(30) NULL,
  work_experiences JSON NULL,
  skill_ids JSON NULL,
  self_description VARCHAR(1000) NULL,
  is_anonymized TINYINT(1) NOT NULL DEFAULT 0,
  anonymized_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  KEY idx_candidates_phone (phone),
  KEY idx_candidates_email (email),
  KEY idx_candidates_phone_email (phone, email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS applications (
  id CHAR(36) PRIMARY KEY,
  application_no VARCHAR(30) NOT NULL,
  candidate_id CHAR(36) NOT NULL,
  job_id CHAR(36) NOT NULL,
  company_id CHAR(36) NOT NULL,
  link_id CHAR(36) NULL,
  source_channel VARCHAR(60) NULL,
  campaign VARCHAR(120) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status_changed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  match_score INT NULL,
  form_snapshot JSON NULL,
  is_supplement TINYINT(1) NOT NULL DEFAULT 0,
  parent_application_id CHAR(36) NULL,
  access_token VARCHAR(40) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  UNIQUE KEY uk_applications_no (application_no),
  UNIQUE KEY uk_applications_access_token (access_token),
  KEY idx_applications_status_submitted (status, submitted_at),
  KEY idx_applications_job_status (job_id, status),
  KEY idx_applications_candidate (candidate_id),
  KEY idx_applications_company (company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS resumes (
  id CHAR(36) PRIMARY KEY,
  application_id CHAR(36) NOT NULL,
  candidate_id CHAR(36) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_size INT NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  bucket_id VARCHAR(64) NULL,
  file_path VARCHAR(500) NOT NULL,
  checksum VARCHAR(64) NULL,
  scan_status VARCHAR(30) NOT NULL DEFAULT 'valid',
  uploaded_by VARCHAR(64) NULL,
  uploaded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_resumes_application (application_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS application_status_logs (
  id CHAR(36) PRIMARY KEY,
  application_id CHAR(36) NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  operator_id VARCHAR(64) NULL,
  operator_name VARCHAR(120) NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_status_logs_app_created (application_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS interviews (
  id CHAR(36) PRIMARY KEY,
  application_id CHAR(36) NOT NULL,
  round INT NOT NULL DEFAULT 1,
  round_type VARCHAR(20) NOT NULL DEFAULT 'first',
  mode VARCHAR(16) NOT NULL DEFAULT 'offline',
  scheduled_at DATETIME(3) NOT NULL,
  duration_min INT NOT NULL DEFAULT 60,
  location VARCHAR(255) NULL,
  meeting_platform VARCHAR(60) NULL,
  meeting_link VARCHAR(500) NULL,
  interviewer_ids JSON NULL,
  interviewer_names JSON NULL,
  note VARCHAR(1000) NULL,
  result VARCHAR(20) NOT NULL DEFAULT 'pending',
  result_note VARCHAR(1000) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  KEY idx_interviews_app (application_id),
  KEY idx_interviews_scheduled (scheduled_at),
  KEY idx_interviews_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ======================= Offer 与审批 =======================

CREATE TABLE IF NOT EXISTS offers (
  id CHAR(36) PRIMARY KEY,
  offer_no VARCHAR(30) NOT NULL,
  application_id CHAR(36) NOT NULL,
  candidate_id CHAR(36) NOT NULL,
  company_id CHAR(36) NOT NULL,
  job_id CHAR(36) NOT NULL,
  salary DECIMAL(12,2) NOT NULL,
  salary_period VARCHAR(20) NOT NULL DEFAULT '元/月',
  currency VARCHAR(10) NOT NULL DEFAULT 'CNY',
  start_date DATE NOT NULL,
  valid_days INT NOT NULL DEFAULT 7,
  expires_at DATETIME(3) NOT NULL,
  approval_status VARCHAR(20) NOT NULL DEFAULT 'draft',
  offer_status VARCHAR(20) NOT NULL DEFAULT 'draft',
  conditions TEXT NULL,
  remark VARCHAR(2000) NULL,
  created_by VARCHAR(64) NULL,
  approver_id VARCHAR(64) NULL,
  approved_at DATETIME(3) NULL,
  sent_at DATETIME(3) NULL,
  responded_at DATETIME(3) NULL,
  confirm_token VARCHAR(40) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  updated_by VARCHAR(64) NULL,
  UNIQUE KEY uk_offers_no (offer_no),
  UNIQUE KEY uk_offers_confirm_token (confirm_token),
  KEY idx_offers_application (application_id),
  KEY idx_offers_approval_flow (approval_status, offer_status),
  KEY idx_offers_expires_flow (expires_at, offer_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS offer_logs (
  id CHAR(36) PRIMARY KEY,
  offer_id CHAR(36) NOT NULL,
  action VARCHAR(20) NOT NULL,
  operator_id VARCHAR(64) NULL,
  operator_name VARCHAR(120) NULL,
  operator_role VARCHAR(60) NULL,
  comment VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_offer_logs_offer_created (offer_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ======================= 通知 =======================

CREATE TABLE IF NOT EXISTS notification_templates (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(120) NOT NULL,
  scene VARCHAR(200) NULL,
  subject VARCHAR(255) NULL,
  body TEXT NOT NULL,
  channels JSON NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_by VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_notification_templates_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) PRIMARY KEY,
  template_code VARCHAR(50) NOT NULL,
  application_id CHAR(36) NULL,
  offer_id CHAR(36) NULL,
  candidate_id CHAR(36) NULL,
  recipient_name VARCHAR(120) NULL,
  recipient_email VARCHAR(120) NULL,
  channel VARCHAR(16) NOT NULL DEFAULT 'email',
  subject VARCHAR(255) NULL,
  body TEXT NULL,
  sender_id VARCHAR(64) NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  failure_reason VARCHAR(500) NULL,
  sent_at DATETIME(3) NULL,
  retry_count INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_notifications_app_created (application_id, created_at),
  KEY idx_notifications_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ======================= 权限 =======================

CREATE TABLE IF NOT EXISTS app_users (
  id CHAR(36) PRIMARY KEY,
  miaoda_user_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  account VARCHAR(120) NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(120) NULL,
  company_id CHAR(36) NULL,
  avatar VARCHAR(500) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  last_login_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  updated_by VARCHAR(64) NULL,
  UNIQUE KEY uk_app_users_miaoda_user (miaoda_user_id),
  KEY idx_app_users_account (account)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_roles_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(60) NOT NULL,
  name VARCHAR(80) NOT NULL,
  module VARCHAR(60) NOT NULL,
  sort INT NOT NULL DEFAULT 0,
  UNIQUE KEY uk_permissions_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id CHAR(36) NOT NULL,
  permission_id CHAR(36) NOT NULL,
  PRIMARY KEY (role_id, permission_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  role_id CHAR(36) NOT NULL,
  scope_company_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_by VARCHAR(64) NULL,
  KEY idx_user_roles_user (user_id),
  KEY idx_user_roles_role (role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ======================= 治理 =======================

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) PRIMARY KEY,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  operator_id VARCHAR(64) NULL,
  operator_name VARCHAR(120) NULL,
  operator_roles VARCHAR(255) NULL,
  action VARCHAR(60) NOT NULL,
  module VARCHAR(60) NOT NULL,
  object_type VARCHAR(60) NULL,
  object_id VARCHAR(64) NULL,
  before_summary JSON NULL,
  after_summary JSON NULL,
  ip VARCHAR(64) NULL,
  user_agent VARCHAR(500) NULL,
  result VARCHAR(16) NOT NULL DEFAULT 'success',
  failure_reason VARCHAR(500) NULL,
  remark VARCHAR(500) NULL,
  KEY idx_audit_created (created_at),
  KEY idx_audit_operator (operator_id),
  KEY idx_audit_module_action (module, action),
  KEY idx_audit_object (object_type, object_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS privacy_requests (
  id CHAR(36) PRIMARY KEY,
  application_id CHAR(36) NOT NULL,
  candidate_id CHAR(36) NOT NULL,
  type VARCHAR(16) NOT NULL,
  reason VARCHAR(500) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  reviewed_by VARCHAR(64) NULL,
  reviewed_at DATETIME(3) NULL,
  result_note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_privacy_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS data_exports (
  id CHAR(36) PRIMARY KEY,
  operator_id VARCHAR(64) NULL,
  operator_name VARCHAR(120) NULL,
  field_scope JSON NULL,
  filters JSON NULL,
  row_count INT NOT NULL DEFAULT 0,
  file_name VARCHAR(255) NULL,
  file_hash VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_exports_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  value JSON NULL,
  updated_by VARCHAR(64) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
