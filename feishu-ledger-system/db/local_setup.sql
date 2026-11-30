-- 本地开发专用：模拟妙搭平台的 user_profile 类型与 RLS 角色
-- 妙搭线上环境由平台内置提供，不需要执行本文件
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
END $$;

DROP TYPE IF EXISTS user_profile CASCADE;
CREATE TYPE user_profile AS (user_id varchar);
