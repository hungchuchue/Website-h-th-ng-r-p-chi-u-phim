// Additive demo programme. Invoke explicitly with DATABASE_URL for the catalog's Neon development branch.
const { Client } = require('pg');
const catalog = require('../guide/cinema/catalog-dev.json');
const template = require('../guide/cinema/seat-layout-dev.json');

async function movies(db) {
  const payload = JSON.stringify(catalog.items.map(item => item.movie));
  const fields = 'title text, description text, genres text, director text, duration integer, "releaseDate" date, "posterUrl" text, "trailerUrl" text, status text';
  const source = 'jsonb_to_recordset($1) AS m(' + fields + ')';
  const created = await db.query(`INSERT INTO cinema.phim(ten_phim,mo_ta,the_loai,dao_dien,thoi_luong,ngay_khoi_chieu,poster_url,trailer_url,tinh_trang)
    SELECT title,description,genres,director,duration,"releaseDate","posterUrl","trailerUrl",status FROM ${source}
    WHERE NOT EXISTS (SELECT 1 FROM cinema.phim WHERE ten_phim=m.title)`, [payload]);
  await db.query(`UPDATE cinema.phim p SET trailer_url=coalesce(p.trailer_url,m."trailerUrl"),
    ngay_khoi_chieu=coalesce(p.ngay_khoi_chieu,m."releaseDate") FROM ${source}
    WHERE p.ten_phim=m.title AND (p.trailer_url IS NULL OR p.ngay_khoi_chieu IS NULL)`, [payload]);
  return created.rowCount;
}

async function rooms(db) {
  const cinemas = JSON.stringify(catalog.cinemas);
  const created = await db.query(`INSERT INTO cinema.cum_rap(ten_cum_rap,dia_chi,thanh_pho)
    SELECT name,address,city FROM jsonb_to_recordset($1) AS c(name text,address text,city text)
    WHERE NOT EXISTS (SELECT 1 FROM cinema.cum_rap WHERE ten_cum_rap=c.name)`, [cinemas]);
  const names = catalog.cinemas.map(cinema => cinema.name);
  const layout = template.rooms[0];
  const original = await db.query('SELECT count(*)::int AS seats FROM cinema.ghe WHERE id_phong_chieu=$1 AND is_active', [layout.id]);
  if (original.rows[0].seats !== layout.seats) throw new Error('The approved seat template has changed.');
  const added = await db.query(`INSERT INTO cinema.phong_chieu(id_cum_rap,ten_phong,hang_ngang,hang_doc)
    SELECT c.id,r.name,p.hang_ngang,p.hang_doc FROM cinema.cum_rap c CROSS JOIN unnest($2::text[]) AS r(name)
    JOIN cinema.phong_chieu p ON p.id=$3
    WHERE c.is_active AND c.ten_cum_rap=ANY($1) AND NOT EXISTS
      (SELECT 1 FROM cinema.phong_chieu other WHERE other.id_cum_rap=c.id AND other.ten_phong=r.name)
    RETURNING id`, [names, roomNames, layout.id]);
  await db.query(`INSERT INTO cinema.ghe(id_phong_chieu,hang_ghe,cot_ghe,ten_ghe,loai_ghe,gia_phu_thu)
    SELECT r.id,g.hang_ghe,g.cot_ghe,g.ten_ghe,g.loai_ghe,g.gia_phu_thu
    FROM unnest($1::int[]) AS r(id) CROSS JOIN cinema.ghe g WHERE g.id_phong_chieu=$2 AND g.is_active`,
    [added.rows.map(row => row.id), layout.id]);
  return { cinemas: created.rowCount, rooms: added.rowCount };
}

const roomNames = ['Phòng 01 · 2D', 'Phòng 02 · 2D', 'Phòng 03 · 2D'];
async function schedule(db) {
  const titles = catalog.items.map(item => item.movie.title);
  const names = catalog.cinemas.map(cinema => cinema.name);
  // Use the same room locks and creation procedure as the public booking system.
  const selected = await db.query(`SELECT p.id FROM cinema.phong_chieu p JOIN cinema.cum_rap c ON c.id=p.id_cum_rap
    WHERE c.ten_cum_rap=ANY($1) AND p.ten_phong=ANY($2) AND p.is_active AND c.is_active ORDER BY p.id`, [names, roomNames]);
  for (const room of selected.rows) await db.query('SELECT pg_advisory_xact_lock(22001,$1)', [room.id]);
  const result = await db.query(`WITH local_time AS (
      SELECT clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh' AS now
    ), days AS (
      SELECT now::date + (now::time >= time '21:00')::int + n AS day FROM local_time CROSS JOIN generate_series(0,13) n
    ), slots AS (
      SELECT (day + time '09:00' + slot * interval '90 minutes') AT TIME ZONE 'Asia/Ho_Chi_Minh' AS starts,
        day,slot FROM days CROSS JOIN generate_series(0,8) slot
    ), programme AS (
      SELECT starts,p.id AS room,m.id AS film,starts + m.thoi_luong * interval '1 minute' AS ends
      FROM slots JOIN cinema.phong_chieu p ON p.ten_phong=($2::text[])[1+slot%3] AND p.is_active
      JOIN cinema.cum_rap c ON c.id=p.id_cum_rap AND c.is_active AND c.ten_cum_rap=ANY($3::text[])
      JOIN cinema.phim m ON m.ten_phim=($1::text[])[1+((day-date '2000-01-01')+slot+array_position($3::text[],c.ten_cum_rap::text)*3)%cardinality($1::text[])]
        AND m.tinh_trang='DANG_CHIEU'
    ) SELECT cinema.sp_tao_suat_chieu(film,room,starts,ends,75000::numeric) FROM programme
    WHERE starts>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM cinema.suat_chieu existing
      WHERE existing.id_phong_chieu=room AND existing.thoi_gian_bat_dau < ends + interval '15 minutes'
        AND existing.thoi_gian_ket_thuc > starts - interval '15 minutes')
    ORDER BY starts,room`, [titles, roomNames, names]);
  return result.rowCount;
}

async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('BEGIN');
    const identity = await db.query("SELECT current_database() AS name,current_setting('neon.branch_id',true) AS branch");
    if (identity.rows[0].name !== 'neondb' || identity.rows[0].branch !== catalog.branchId) throw new Error('Expected the approved Neon catalog development branch.');
    await db.query('SELECT pg_advisory_xact_lock(22002,1)');
    const added = { movies: await movies(db), ...await rooms(db), showtimes: await schedule(db) };
    await db.query('COMMIT');
    console.log('Demo programme additions', added);
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { await db.end(); }
}

main().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });
