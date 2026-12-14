-- Fix toggle & save_deadline with explicit WHERE, and add admin_import_directory

CREATE OR REPLACE FUNCTION public.admin_toggle_registration_open(admin_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  target_id uuid;
  new_val boolean;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT id INTO target_id FROM public.event_settings ORDER BY created_at LIMIT 1;
  IF target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'event_settings_not_found');
  END IF;
  UPDATE public.event_settings SET registration_open = NOT registration_open
    WHERE id = target_id
    RETURNING registration_open INTO new_val;
  RETURN jsonb_build_object('ok', true, 'registration_open', new_val);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_save_deadline(admin_token uuid, new_deadline timestamptz)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  target_id uuid;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT id INTO target_id FROM public.event_settings ORDER BY created_at LIMIT 1;
  IF target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'event_settings_not_found');
  END IF;
  UPDATE public.event_settings SET deadline = new_deadline WHERE id = target_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_import_directory(admin_token uuid, rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r jsonb;
  v_township text; v_org text; v_name text; v_title text;
  v_gender text; v_phone text; v_email text; v_level text;
  v_source text;
  existing_id uuid;
  inserted_ct int := 0;
  updated_ct int := 0;
  failed_ct int := 0;
  errs jsonb := '[]'::jsonb;
  idx int := 0;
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
      v_township := NULLIF(trim(COALESCE(r->>'township','')), '');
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

      IF v_gender IS NOT NULL THEN
        IF v_gender IN ('男','M','m') THEN v_gender := 'M';
        ELSIF v_gender IN ('女','F','f') THEN v_gender := 'F';
        ELSE v_gender := NULL;
        END IF;
      END IF;

      SELECT id INTO existing_id FROM public.directory_members
        WHERE township = v_township AND organization = v_org AND name = v_name AND source = v_source;

      IF existing_id IS NOT NULL THEN
        UPDATE public.directory_members SET
          title  = COALESCE(NULLIF(v_title,''), title),
          gender = COALESCE(v_gender, gender),
          phone  = COALESCE(v_phone, phone),
          email  = COALESCE(v_email, email),
          level  = COALESCE(v_level, level)
        WHERE id = existing_id;
        updated_ct := updated_ct + 1;
      ELSE
        INSERT INTO public.directory_members
          (township, organization, name, title, gender, phone, email, level, source, category, active)
        VALUES
          (v_township, v_org, v_name, COALESCE(v_title,''), v_gender, v_phone, v_email,
           COALESCE(v_level, 'other'), v_source,
           COALESCE(NULLIF(trim(COALESCE(r->>'category','')),''), v_township), true);
        inserted_ct := inserted_ct + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      failed_ct := failed_ct + 1;
      errs := errs || jsonb_build_object('row', idx, 'error', SQLERRM);
    END;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'inserted', inserted_ct, 'updated', updated_ct, 'failed', failed_ct, 'errors', errs);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_import_directory(uuid, jsonb) TO anon, authenticated;