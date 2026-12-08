-- Sign in with Apple in the iPhone app (Ke Li 2026-12-08). The App Store asks for it next to Google.
-- A member who joined with Google binds their Apple ID here once (after a Google sign-in), and from
-- then on either one signs them in. Someone who arrives with only an Apple ID is kept like a Google
-- account, in google_sub as 'apple:<sub>', so the rest of the site needs no change.
ALTER TABLE members ADD COLUMN apple_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS members_apple_sub ON members (apple_sub);
