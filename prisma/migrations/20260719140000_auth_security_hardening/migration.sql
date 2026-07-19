DO $$
DECLARE
  collision_report text;
  invalid_report text;
BEGIN
  SELECT string_agg(
    format('%s => %s', canonical_email, user_report),
    '; ' ORDER BY canonical_email
  )
  INTO collision_report
  FROM (
    SELECT
      lower(btrim(email)) AS canonical_email,
      string_agg(id::text || ':' || email, ', ' ORDER BY id) AS user_report
    FROM "User"
    GROUP BY lower(btrim(email))
    HAVING count(*) > 1
  ) collisions;

  IF collision_report IS NOT NULL THEN
    RAISE EXCEPTION
      'Cannot canonicalize User.email because case/whitespace collisions exist: %',
      collision_report;
  END IF;

  SELECT string_agg(id::text || ':' || email, ', ' ORDER BY id)
  INTO invalid_report
  FROM "User"
  WHERE char_length(lower(btrim(email))) NOT BETWEEN 1 AND 254;

  IF invalid_report IS NOT NULL THEN
    RAISE EXCEPTION
      'Cannot canonicalize User.email because these values are empty or over 254 characters: %',
      invalid_report;
  END IF;
END $$;

UPDATE "User"
SET email = lower(btrim(email));

ALTER TABLE "User"
  ADD CONSTRAINT "User_email_canonical_check"
  CHECK (
    email = lower(btrim(email))
    AND char_length(email) BETWEEN 1 AND 254
  );
