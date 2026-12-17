-- Search words (spec 02, 2026-12-17): the part words people say for the SKF parts (Hindi "सेट" = kit, "वायर" = cable, "कोन" = race, English "set" /
-- "wire" / "cone"), and the Hindi part names to their English words, so a Hindi message finds products that have only an English name.
-- Data rows only; a staff edit of the same term is kept (ON CONFLICT DO NOTHING).
INSERT INTO public.search_synonyms (term, locale, kind, expands_to) VALUES
  ('सेट', 'hi', 'synonym', ARRAY['kit','किट']),
  ('वायर', 'hi', 'synonym', ARRAY['cable','केबल']),
  ('तार', 'hi', 'synonym', ARRAY['cable','केबल']),
  ('कोन', 'hi', 'synonym', ARRAY['race','रेस']),
  ('set', 'en', 'synonym', ARRAY['kit']),
  ('wire', 'en', 'synonym', ARRAY['cable']),
  ('wires', 'en', 'synonym', ARRAY['cable']),
  ('cone', 'en', 'synonym', ARRAY['race']),
  ('चेन', 'hi', 'synonym', ARRAY['chain']),
  ('स्प्रोकेट', 'hi', 'synonym', ARRAY['sprocket']),
  ('किट', 'hi', 'synonym', ARRAY['kit']),
  ('पैड', 'hi', 'synonym', ARRAY['pad']),
  ('शू', 'hi', 'synonym', ARRAY['shoe']),
  ('प्लेट', 'hi', 'synonym', ARRAY['plate']),
  ('क्लच', 'hi', 'synonym', ARRAY['clutch']),
  ('केबल', 'hi', 'synonym', ARRAY['cable']),
  ('एक्सीलरेटर', 'hi', 'synonym', ARRAY['accelerator']),
  ('रेस', 'hi', 'synonym', ARRAY['race']),
  ('व्हील', 'hi', 'synonym', ARRAY['wheel']),
  ('बेयरिंग', 'hi', 'synonym', ARRAY['bearing']),
  ('बियरिंग', 'hi', 'synonym', ARRAY['bearing']),
  ('स्टीयरिंग', 'hi', 'synonym', ARRAY['steering'])
ON CONFLICT (kind, term) DO NOTHING;
