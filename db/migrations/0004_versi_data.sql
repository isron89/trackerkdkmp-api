-- 0004 Versi data untuk cache index lokasi (pengganti CacheService IDX/IDX_VER/IDX_DELTA).
-- Setiap perubahan pada tabel sumber index menaikkan versi.
CREATE TABLE data_versi (nama text PRIMARY KEY, v bigint NOT NULL DEFAULT 0);
-- nilai awal unik per instalasi (bukan 1) agar cache proses tidak tertukar setelah DB dibuat ulang
INSERT INTO data_versi (nama, v)
SELECT n, (extract(epoch FROM clock_timestamp()) * 1000)::bigint FROM unnest(ARRAY['index', 'users', 'ref']) AS n;

CREATE FUNCTION naik_versi() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE data_versi SET v = v + 1 WHERE nama = TG_ARGV[0];
  RETURN NULL;
END $$;

CREATE TRIGGER kdkmp_versi   AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON kdkmp   FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('index');
CREATE TRIGGER po_versi      AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON po      FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('index');
CREATE TRIGGER files_versi   AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON files   FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('index');
CREATE TRIGGER simelon_versi AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON simelon FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('index');
CREATE TRIGGER config_versi  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON config  FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('index');
CREATE TRIGGER users_versi   AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON users   FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('users');
CREATE TRIGGER agen_versi    AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON agen    FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('ref');
CREATE TRIGGER wilkab_versi  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON wil_kab FOR EACH STATEMENT EXECUTE FUNCTION naik_versi('ref');
