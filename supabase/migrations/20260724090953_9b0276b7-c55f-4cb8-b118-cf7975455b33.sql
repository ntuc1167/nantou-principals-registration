DROP FUNCTION IF EXISTS public.admin_import_directory(uuid, jsonb, boolean);

CREATE OR REPLACE FUNCTION public.admin_import_directory(
  admin_token uuid,
  rows jsonb,
  replace_mode boolean DEFAULT false,
  p_dry_run boolean DEFAULT false
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r jsonb;
  v_category text; v_township text; v_directory_town text; v_org text; v_name text; v_title text;
  v_gender text; v_phone text; v_email text; v_level text;
  v_source text;
  existing_id uuid;
  dup_count int;
  inserted_ct int := 0;
  updated_ct int := 0;
  failed_ct int := 0;
  deleted_ct int := 0;
  protected_ct int := 0;
  would_insert_ct int := 0;
  would_update_ct int := 0;
  would_delete jsonb := '[]'::jsonb;
  current_total int := 0;
  errs jsonb := '[]'::jsonb;
  idx int := 0;
  keys_seen jsonb := '[]'::jsonb;
  del_rec record;
  has_ref boolean;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  IF jsonb_typeof(rows) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_rows');
  END IF;

  FOR r IN SELECT * FROM jsonb_array_elements(rows) LOOP
    idx := idx + 1;
    BEGIN
      v_category := NULLIF(trim(COALESCE(r->>'category','')), '');
      v_township := NULLIF(trim(COALESCE(r->>'township','')), '');
      v_directory_town := NULLIF(trim(COALESCE(r->>'directory_town', r->>'directoryTown', '')), '');
      v_org      := NULLIF(trim(COALESCE(r->>'organization','')), '');
      v_name     := NULLIF(trim(COALESCE(r->>'name','')), '');
      v_title    := trim(COALESCE(r->>'title',''));
      v_gender   := NULLIF(trim(COALESCE(r->>'gender','')), '');
      v_phone    := NULLIF(trim(COALESCE(r->>'phone','')), '');
      v_email    := NULLIF(trim(COALESCE(r->>'email','')), '');
      v_level    := NULLIF(trim(COALESCE(r->>'level','')), '');
      v_source   := COALESCE(NULLIF(trim(COALESCE(r->>'source','')), ''), 'csv_import');

      IF v_township IS NULL OR v_org IS NULL OR v_name IS NULL THEN
        failed_ct := failed_ct + 1;
        errs := errs || jsonb_build_object('row', idx, 'error', '缺少 鄉鎮／單位／姓名');
        CONTINUE;
      END IF;

      v_category := COALESCE(v_category, v_township);
      v_directory_town := COALESCE(v_directory_town, v_township);
      v_level := COALESCE(v_level,
        CASE
          WHEN v_category = '教育處' OR v_category = '校外會' THEN 'edu'
          WHEN v_category = '高中職' THEN 'high'
          WHEN v_category = '國民中學' THEN 'junior'
          WHEN v_category = '國民小學' THEN 'elementary'
          ELSE 'other'
        END
      );

      IF v_level NOT IN ('edu','high','junior','elementary','special','other','self') THEN
        v_level := 'other';
      END IF;

      IF v_gender IS NOT NULL THEN
        IF v_gender IN ('男','M','m') THEN v_gender := 'M';
        ELSIF v_gender IN ('女','F','f') THEN v_gender := 'F';
        ELSE v_gender := NULL;
        END IF;
      END IF;

      keys_seen := keys_seen || jsonb_build_object('township', v_township, 'organization', v_org, 'name', v_name);

      SELECT count(*) INTO dup_count FROM public.directory_members
        WHERE township = v_township AND organization = v_org AND name = v_name;

      IF dup_count > 1 THEN
        errs := errs || jsonb_build_object('row', idx, 'warning', '對到 ' || dup_count || ' 筆相同 (鄉鎮,單位,姓名)，取最早一筆更新');
      END IF;

      SELECT id INTO existing_id FROM public.directory_members
        WHERE township = v_township AND organization = v_org AND name = v_name
        ORDER BY created_at ASC LIMIT 1;

      IF existing_id IS NOT NULL THEN
        IF p_dry_run THEN
          would_update_ct := would_update_ct + 1;
        ELSE
          UPDATE public.directory_members SET
            category = v_category,
            directory_town = v_directory_town,
            title  = COALESCE(NULLIF(v_title,''), title),
            gender = COALESCE(v_gender, gender),
            phone  = COALESCE(v_phone, phone),
            email  = COALESCE(v_email, email),
            level  = COALESCE(v_level, level),
            source = v_source
          WHERE id = existing_id;
          updated_ct := updated_ct + 1;
        END IF;
      ELSE
        IF p_dry_run THEN
          would_insert_ct := would_insert_ct + 1;
        ELSE
          INSERT INTO public.directory_members
            (township, directory_town, category, organization, name, title, gender, phone, email, level, source, active)
          VALUES
            (v_township, v_directory_town, v_category, v_org, v_name, COALESCE(v_title,''), v_gender, v_phone, v_email,
             v_level, v_source, true);
          inserted_ct := inserted_ct + 1;
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      failed_ct := failed_ct + 1;
      errs := errs || jsonb_build_object('row', idx, 'error', SQLERRM, 'code', SQLSTATE);
    END;
  END LOOP;

  IF replace_mode THEN
    FOR del_rec IN
      SELECT dm.id, dm.township, dm.organization, dm.name
        FROM public.directory_members dm
       WHERE NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(keys_seen) k
          WHERE k->>'township' = dm.township
            AND k->>'organization' = dm.organization
            AND k->>'name' = dm.name
       )
    LOOP
      SELECT EXISTS(SELECT 1 FROM public.registrations WHERE member_id = del_rec.id)
          OR EXISTS(SELECT 1 FROM public.room_invitations WHERE inviter_member_id = del_rec.id OR target_member_id = del_rec.id)
          OR EXISTS(SELECT 1 FROM public.room_assignments WHERE member_a_id = del_rec.id OR member_b_id = del_rec.id)
        INTO has_ref;
      IF has_ref THEN
        protected_ct := protected_ct + 1;
      ELSE
        IF p_dry_run THEN
          would_delete := would_delete || jsonb_build_object(
            'name', del_rec.name,
            'organization', del_rec.organization,
            'township', del_rec.township
          );
        ELSE
          DELETE FROM public.directory_members WHERE id = del_rec.id;
          deleted_ct := deleted_ct + 1;
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF p_dry_run THEN
    SELECT count(*) INTO current_total FROM public.directory_members WHERE active = true;
    RETURN jsonb_build_object(
      'ok', true,
      'dry_run', true,
      'would_insert', would_insert_ct,
      'would_update', would_update_ct,
      'failed', failed_ct,
      'errors', errs,
      'would_delete', would_delete,
      'protected_count', protected_ct,
      'current_total', current_total
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'inserted', inserted_ct, 'updated', updated_ct, 'failed', failed_ct, 'deleted', deleted_ct, 'protected', protected_ct, 'errors', errs);
END;
$function$;