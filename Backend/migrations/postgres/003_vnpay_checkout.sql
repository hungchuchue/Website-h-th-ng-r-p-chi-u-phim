ALTER TABLE cinema.thanh_toan ADD COLUMN IF NOT EXISTS vnpay_checkout_url text;
ALTER TABLE cinema.thanh_toan ADD COLUMN IF NOT EXISTS vnpay_refund_receipt varchar(15);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vnpay_refund_receipt ON cinema.thanh_toan(vnpay_refund_receipt)
    WHERE vnpay_refund_receipt IS NOT NULL;

-- Bind retries to the original payment, including alternate keys for an open checkout.
CREATE TABLE IF NOT EXISTS cinema.payment_intent_keys (
    customer_id integer NOT NULL REFERENCES public.users(id),
    intent_key varchar(128) NOT NULL,
    payment_id integer NOT NULL REFERENCES cinema.thanh_toan(id),
    PRIMARY KEY (customer_id, intent_key)
);

-- Check the identity of every held seat before settling a verified charge.
CREATE OR REPLACE FUNCTION cinema.sp_xu_ly_ket_qua_thanh_toan(p_request uuid, p_gateway_id character varying, p_thanh_cong boolean, p_so_tien numeric)
 RETURNS text
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_don INTEGER;
    v_order cinema.don_hang%ROWTYPE;
    v_pay cinema.thanh_toan%ROWTYPE;
    v_need INTEGER;
    v_have INTEGER;
    v_changed INTEGER;
    v_now TIMESTAMPTZ;
BEGIN
    IF p_thanh_cong IS NULL
       OR (
            p_thanh_cong
            AND (
                p_gateway_id IS NULL
                OR length(p_gateway_id) = 0
                OR p_so_tien IS NULL
                OR p_so_tien < 0
            )
       ) THEN
        RAISE EXCEPTION
            'Verified, definitive callback required'
            USING ERRCODE = '22023';
    END IF;

    SELECT t.id_don_hang
    INTO v_don
    FROM cinema.thanh_toan t
    WHERE t.ma_yeu_cau = p_request;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment request does not exist'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_order
    FROM cinema.don_hang
    WHERE id = v_don
    FOR UPDATE;

    SELECT *
    INTO v_pay
    FROM cinema.thanh_toan
    WHERE ma_yeu_cau = p_request
    FOR UPDATE;

    v_now := clock_timestamp();

    IF v_pay.trang_thai <> 'CHO' THEN

        IF p_thanh_cong
           AND v_pay.trang_thai = 'THAT_BAI' THEN

            UPDATE cinema.thanh_toan
            SET trang_thai = 'CHO_HOAN_TIEN',
                ma_giao_dich_cong = p_gateway_id,
                so_tien_thuc_nhan = p_so_tien,
                thoi_gian_cap_nhat = v_now
            WHERE id = v_pay.id;

            IF v_order.trang_thai = 'CHO_THANH_TOAN' THEN
                UPDATE cinema.ghe_suat_chieu
                SET trang_thai = 'TRONG',
                    id_don_hang = NULL,
                    het_han_luc = NULL
                WHERE id_don_hang = v_don
                  AND trang_thai = 'DANG_GIU';
            END IF;

            IF v_order.trang_thai NOT IN (
                'DA_THANH_TOAN',
                'HOAN_TAT'
            ) THEN
                UPDATE cinema.don_hang
                SET trang_thai = 'CHO_HOAN_TIEN',
                    ly_do_that_bai =
                        'Provider confirmed payment after failure'
                WHERE id = v_don;
            END IF;

            INSERT INTO cinema.outbox_su_kien (
                event_key,
                id_don_hang,
                id_thanh_toan,
                loai_su_kien
            )
            VALUES (
                'REFUND:' || v_pay.id,
                v_don,
                v_pay.id,
                'HOAN_TIEN'
            )
            ON CONFLICT (event_key) DO NOTHING;

            INSERT INTO cinema.buoc_giao_dich (
                id_don_hang,
                ten_buoc,
                trang_thai,
                thong_diep
            )
            VALUES (
                v_don,
                'THANH_TOAN',
                'THAT_BAI',
                'Late verified payment after failed callback; refund queued'
            );

            RETURN 'CHO_HOAN_TIEN';
        END IF;

        IF p_thanh_cong
           AND (
                v_pay.ma_giao_dich_cong IS DISTINCT FROM p_gateway_id
                OR (
                    v_pay.so_tien_thuc_nhan IS NOT NULL
                    AND v_pay.so_tien_thuc_nhan <> p_so_tien
                )
           ) THEN
            INSERT INTO cinema.buoc_giao_dich (
                id_don_hang,
                ten_buoc,
                trang_thai,
                thong_diep
            )
            VALUES (
                v_don,
                'THANH_TOAN',
                'THAT_BAI',
                'Contradictory callback requires reconciliation'
            );
        END IF;

        RETURN v_pay.trang_thai;
    END IF;

    IF NOT p_thanh_cong THEN
        UPDATE cinema.thanh_toan
        SET trang_thai = 'THAT_BAI',
            ma_giao_dich_cong = p_gateway_id,
            thoi_gian_cap_nhat = v_now
        WHERE id = v_pay.id;

        IF v_order.trang_thai = 'CHO_THANH_TOAN' THEN
            UPDATE cinema.ghe_suat_chieu
            SET trang_thai = 'TRONG',
                id_don_hang = NULL,
                het_han_luc = NULL
            WHERE id_don_hang = v_don
              AND trang_thai = 'DANG_GIU';

            UPDATE cinema.don_hang
            SET trang_thai = 'THAT_BAI',
                ly_do_that_bai = 'Payment definitively failed'
            WHERE id = v_don;

            INSERT INTO cinema.buoc_giao_dich (
                id_don_hang,
                ten_buoc,
                hanh_dong,
                trang_thai,
                thong_diep
            )
            VALUES (
                v_don,
                'GIU_GHE',
                'BU_TRU',
                'THANH_CONG',
                'Released unpaid seats'
            );
        END IF;

        INSERT INTO cinema.buoc_giao_dich (
            id_don_hang,
            ten_buoc,
            trang_thai,
            thong_diep
        )
        VALUES (
            v_don,
            'THANH_TOAN',
            'THAT_BAI',
            'Payment rejected by provider'
        );

        RETURN 'THAT_BAI';
    END IF;

    SELECT COUNT(*)
    INTO v_need
    FROM cinema.chi_tiet_don_hang
    WHERE id_don_hang = v_don;

    SELECT COUNT(*)
    INTO v_have
    FROM cinema.ghe_suat_chieu
    WHERE id_don_hang = v_don
      AND trang_thai = 'DANG_GIU'
      AND het_han_luc > v_now;

    IF v_order.trang_thai = 'CHO_THANH_TOAN'
       AND v_order.het_han_luc > v_now
       AND p_so_tien = v_order.tong_tien
       AND v_need > 0
       AND v_have = v_need
       AND NOT EXISTS (
           SELECT ct.id_ghe FROM cinema.chi_tiet_don_hang ct WHERE ct.id_don_hang=v_don
           EXCEPT
           SELECT gs.id_ghe FROM cinema.ghe_suat_chieu gs
           WHERE gs.id_don_hang=v_don AND gs.id_suat_chieu=v_order.id_suat_chieu
             AND gs.trang_thai='DANG_GIU' AND gs.het_han_luc>v_now
       ) THEN

        UPDATE cinema.ghe_suat_chieu
        SET trang_thai = 'DA_BAN',
            het_han_luc = NULL
        WHERE id_don_hang = v_don
          AND trang_thai = 'DANG_GIU'
          AND het_han_luc > v_now;

        GET DIAGNOSTICS v_changed = ROW_COUNT;

        IF v_changed <> v_need THEN
            RAISE EXCEPTION
                'Concurrent seat inconsistency; reconcile callback'
                USING ERRCODE = '40001';
        END IF;

        UPDATE cinema.thanh_toan
        SET trang_thai = 'THANH_CONG',
            ma_giao_dich_cong = p_gateway_id,
            so_tien_thuc_nhan = p_so_tien,
            thoi_gian_cap_nhat = v_now
        WHERE id = v_pay.id;

        UPDATE cinema.don_hang
        SET trang_thai = 'DA_THANH_TOAN'
        WHERE id = v_don;

        INSERT INTO cinema.outbox_su_kien (
            event_key,
            id_don_hang,
            loai_su_kien
        )
        VALUES (
            'ISSUE:' || v_don,
            v_don,
            'PHAT_HANH_VE'
        )
        ON CONFLICT (event_key) DO NOTHING;

        INSERT INTO cinema.buoc_giao_dich (
            id_don_hang,
            ten_buoc,
            trang_thai,
            thong_diep
        )
        VALUES (
            v_don,
            'THANH_TOAN',
            'THANH_CONG',
            'Verified payment; seats SOLD; ticket outbox created'
        );

        RETURN 'DA_THANH_TOAN';
    END IF;

    UPDATE cinema.thanh_toan
    SET trang_thai = 'CHO_HOAN_TIEN',
        ma_giao_dich_cong = p_gateway_id,
        so_tien_thuc_nhan = p_so_tien,
        thoi_gian_cap_nhat = v_now
    WHERE id = v_pay.id;

    IF v_order.trang_thai = 'CHO_THANH_TOAN' THEN
        UPDATE cinema.ghe_suat_chieu
        SET trang_thai = 'TRONG',
            id_don_hang = NULL,
            het_han_luc = NULL
        WHERE id_don_hang = v_don
          AND trang_thai = 'DANG_GIU';
    END IF;

    IF v_order.trang_thai NOT IN (
        'DA_THANH_TOAN',
        'HOAN_TAT'
    ) THEN
        UPDATE cinema.don_hang
        SET trang_thai = 'CHO_HOAN_TIEN',
            ly_do_that_bai =
                'Verified payment after invalid/expired booking; refund queued'
        WHERE id = v_don;
    END IF;

    INSERT INTO cinema.outbox_su_kien (
        event_key,
        id_don_hang,
        id_thanh_toan,
        loai_su_kien
    )
    VALUES (
        'REFUND:' || v_pay.id,
        v_don,
        v_pay.id,
        'HOAN_TIEN'
    )
    ON CONFLICT (event_key) DO NOTHING;

    INSERT INTO cinema.buoc_giao_dich (
        id_don_hang,
        ten_buoc,
        trang_thai,
        thong_diep
    )
    VALUES (
        v_don,
        'THANH_TOAN',
        'THAT_BAI',
        'Refund queued; no ticket to issue'
    );

    RETURN 'CHO_HOAN_TIEN';
END;
$function$
;
