-- Suppression ponctuelle des comptes créés pendant les essais du 29/11/2026 (demande du propriétaire).
DELETE FROM "wallet_entries" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "phone" IN ('+2290167343057', '+338652528'));--> statement-breakpoint
DELETE FROM "payments" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "phone" IN ('+2290167343057', '+338652528'));--> statement-breakpoint
DELETE FROM "transfers" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "phone" IN ('+2290167343057', '+338652528'));--> statement-breakpoint
DELETE FROM "users" WHERE "phone" IN ('+2290167343057', '+338652528');
