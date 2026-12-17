import { randomUUID } from 'node:crypto';
import type { OutboxRepository, RepositoryPage } from '../types/cinema.repository.types';
import type { OutboxEvent } from '../types/cinema.jobs.types';
import type { Page } from '../types/cinema.database.types';
import { cinemaPostgresStore, pgFirst, type PgCinemaStore } from './cinema.postgres-store.repository';
import { pgBool, pgInteger, pgOutbox } from './cinema.postgres.mapper';

export const pgOutboxColumns = `id,event_key,id_don_hang,id_thanh_toan,loai_su_kien,trang_thai,
 so_lan_thu AS so_lan_xu_ly,xu_ly_sau,lease_owner::text AS lock_token,
 lease_expires_at AS locked_until,thong_diep_loi`;

export function createCinemaPostgresOutboxRepository(database: PgCinemaStore = cinemaPostgresStore): OutboxRepository {
    return {
        async claim(eventKey?: string, allowRefund = true): Promise<OutboxEvent | undefined> {
            const owner = randomUUID();
            return (await database.query(
                `WITH picked AS (
 SELECT id FROM cinema.outbox_su_kien
 WHERE (so_lan_thu < 5 OR (loai_su_kien='PHAT_HANH_VE' AND trang_thai='DANG_XU_LY')) AND xu_ly_sau <= clock_timestamp()
 AND ($1::varchar IS NULL OR event_key=$1)
 AND (loai_su_kien='PHAT_HANH_VE' OR ($2::boolean AND EXISTS (SELECT 1 FROM cinema.thanh_toan t
 WHERE t.id=id_thanh_toan AND t.cong_thanh_toan='simulator')))
 AND (trang_thai IN ('CHO','THAT_BAI') OR (trang_thai='DANG_XU_LY' AND lease_expires_at <= clock_timestamp()))
 ORDER BY xu_ly_sau,id LIMIT 1 FOR UPDATE SKIP LOCKED
), updated AS (
 UPDATE cinema.outbox_su_kien o SET trang_thai='DANG_XU_LY',so_lan_thu=o.so_lan_thu+1,
 lease_owner=$3::uuid,lease_expires_at=clock_timestamp()+interval '30 seconds'
 FROM picked p WHERE o.id=p.id RETURNING o.*
) SELECT ${pgOutboxColumns} FROM updated`, pgOutbox, [eventKey ?? null, allowRefund, owner],
            ))[0];
        },
        async heartbeat(event: OutboxEvent): Promise<boolean> {
            if (!event.lock_token) return false;
            return (await database.command(
                `UPDATE cinema.outbox_su_kien SET lease_expires_at=clock_timestamp()+interval '30 seconds'
 WHERE id=$1::bigint AND lease_owner=$2::uuid AND trang_thai='DANG_XU_LY'
 AND lease_expires_at > clock_timestamp()`, [event.id, event.lock_token],
            )) === 1;
        },
        async retry(event: OutboxEvent, delaySeconds: number): Promise<boolean> {
            if (!event.lock_token) return false;
            if (event.loai_su_kien === 'PHAT_HANH_VE') {
                return (await database.command(`UPDATE cinema.outbox_su_kien SET trang_thai='THAT_BAI',
 lease_owner=NULL,lease_expires_at=NULL,xu_ly_sau=clock_timestamp()+make_interval(secs=>$3),
 thong_diep_loi=CASE WHEN so_lan_thu>=5 THEN 'Ticket issuance requires administrator review' ELSE 'Ticket issuance deferred; retry scheduled' END
 WHERE id=$1 AND lease_owner=$2::uuid AND trang_thai='DANG_XU_LY' AND lease_expires_at>clock_timestamp()`,
                    [event.id,event.lock_token,Math.min(20, delaySeconds)])) === 1;
            }
            // The verified database function owns bounded exponential backoff and lease CAS.
            return pgFirst(await database.query(
                'SELECT cinema.fail_outbox($1::bigint,$2::uuid,$3::text) AS changed',
                row => pgBool(row, 'changed'),
                [event.id, event.lock_token, 'Worker operation failed or provider outcome is unknown; retry/reconciliation required.'],
            ));
        },
        async retryIssue(eventId, adminUsername) {
            return database.transaction(async tx => {
                const [booking] = await tx.query(`UPDATE cinema.outbox_su_kien SET xu_ly_sau=clock_timestamp(),
 trang_thai='CHO',so_lan_thu=0,thong_diep_loi=NULL WHERE id=$1 AND loai_su_kien='PHAT_HANH_VE' AND trang_thai='THAT_BAI' RETURNING id_don_hang`,
                    row => pgInteger(row,'id_don_hang'), [eventId]);
                if (!booking) return false;
                await tx.command(`INSERT INTO cinema.buoc_giao_dich(id_don_hang,ten_buoc,trang_thai,thong_diep)
 VALUES($1,'PHAT_HANH_VE','BAT_DAU',$2)`,[booking,'ADMIN ' + adminUsername + ' requested retry of ticket event ' + eventId]);
                return true;
            });
        },
        async list(page: Page, status?: string): Promise<RepositoryPage<OutboxEvent>> {
            const where = 'WHERE ($1::varchar IS NULL OR trang_thai=$1)';
            const [items, count] = await Promise.all([
                database.query(`SELECT ${pgOutboxColumns} FROM cinema.outbox_su_kien ${where} ORDER BY id DESC LIMIT $2 OFFSET $3`, pgOutbox, [status ?? null, page.limit, page.offset]),
                database.query(`SELECT count(*)::text AS total FROM cinema.outbox_su_kien ${where}`, row => pgInteger(row, 'total'), [status ?? null]),
            ]);
            return { items, total: pgFirst(count) };
        },
    };
}

export const cinemaPostgresOutboxRepository = createCinemaPostgresOutboxRepository();
