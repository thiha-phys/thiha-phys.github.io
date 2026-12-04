-- Reverts the applied Grade 12 short-question translation migration (024).
-- Keeps migration 024 in history and removes its translation fields from existing records.
BEGIN;
DO $$
DECLARE
  updated_count integer;
BEGIN
  WITH original_source (question, answer) AS (
    VALUES (
      $question$[[{"text":"ANDParking lightLight = 1Dark = 0Light sensorON/ OFF switchON = 1OFF = 0"},{"text":"  A car may be fitted with an automatic parking light which switches ON when the car is parked at night. Figure shows an incomplete system for a parking light. Copy and complete the figure to show how a NOT gate can be used to make the parking light work. Use the correct symbol for a NOT gate. "}],[],[{"text":"System switch ကိုဖွင့်ထားလျက် ညအချိန် ကား parking ထိုးလျှင် မီးလင်းစေလိုသည်။ မီးလင်းစေလိုပါ က output logic 1 ဖြစ်ရမည်။ AND gate ကိုသုံးထားခြင်းကြောင့် input အားလုံး logic 1 ဖြစ်နေမှ ရမည်။"}],[{"text":"switch ON ထားမည် logic 1 ဖြစ်သည်။ လင်းစေလိုသည့် အချိန်သည် ညအချိန်ဖြစ်သည်။ light sensor logic 0 ဖြစ်နေသည်။ ထို့ကြောင့် inverter (NOT) ကိုသုံးကာ light sensor logic ကို 1 သို့ ပြောင်းရမည်။ "}]]$question$::jsonb,
      $answer$[[{"text":"ANDParking lightLight = 1Dark = 0Light sensorON/ OFF switchON = 1OFF = 0"}],[{"text":"A"}],[{"math":true,"tex":"\\bar{A}","plain":"A̅"}],[{"text":"BZ = "}],[{"math":true,"tex":"\\bar{A}","plain":"A̅"}]]$answer$::jsonb
    )
  )
  UPDATE educational_content AS content
  SET content = CASE
    WHEN content.chapter = '12'
      AND content.title = 'No.3'
      AND content.sort_order = 11
    THEN (content.content - 'questionTranslation' - 'answerTranslation')
      || jsonb_build_object('question', original_source.question, 'answer', original_source.answer)
    ELSE content.content - 'questionTranslation' - 'answerTranslation'
    END,
    updated_at = now()
  FROM original_source
  WHERE content.grade = 12
    AND content.category = 'short_questions'
    AND content.content ? 'questionTranslation';

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  IF updated_count NOT IN (0, 196) THEN
    RAISE EXCEPTION 'Expected to roll back 196 Grade 12 short-question records, updated %.', updated_count;
  END IF;
END $$;
COMMIT;
