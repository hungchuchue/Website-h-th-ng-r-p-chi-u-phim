import pool from '../config/database';
import { AppError } from './logger';

const tables = ['phim','cum_rap','phong_chieu','ghe','suat_chieu','ghe_suat_chieu','don_hang','chi_tiet_don_hang','thanh_toan','ve','buoc_giao_dich','outbox_su_kien'];
const functions = ['sp_tao_suat_chieu','sp_tao_don_va_giu_ghe','sp_bat_dau_thanh_toan','sp_xu_ly_ket_qua_thanh_toan','sp_phat_hanh_ve','sp_giai_phong_ghe_het_han','sp_huy_don_chua_thanh_toan','sp_xac_nhan_hoan_tien','claim_outbox','fail_outbox'];
export async function verifyCinemaPostgresSchema(): Promise<void> {
    const result = await pool.query<{ kind: string; name: string; allowed: boolean }>(`
SELECT 'table' AS kind,c.relname AS name,has_table_privilege(current_user,c.oid,'SELECT') AS allowed
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='cinema' AND c.relkind IN('r','p')
UNION ALL SELECT 'function',p.proname,has_function_privilege(current_user,p.oid,'EXECUTE')
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='cinema' AND p.prokind='f'`);
    const missing = [...tables.filter(name => !result.rows.some(row => row.kind === 'table' && row.name === name && row.allowed)),
        ...functions.filter(name => !result.rows.some(row => row.kind === 'function' && row.name === name && row.allowed))];
    if (missing.length) throw new AppError(503,'CINEMA_SCHEMA_UNAVAILABLE','Cinema PostgreSQL schema or permissions are incomplete.');
}
