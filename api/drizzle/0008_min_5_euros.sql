-- Montant minimum 5 € ; commission minimum ramenée à 0,50 € (10 % sur 5 €).
INSERT INTO "settings" ("key", "value") VALUES ('commission_min_cents', '50')
ON CONFLICT ("key") DO UPDATE SET "value" = '50', "updated_at" = now();
