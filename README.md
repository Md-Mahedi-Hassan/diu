# Invigilation Duty Finder — Version 42.1 (Faculty-directory email policy)

Built from the previous no-attendance Version 41 and its 25-minute reminder homepage patch. Existing roster search, 25-minute reminder in the webpage and personal PDF/image downloads, Annex warning, guidelines, committee, night mode, video/photo fallback remain in place. Attendance Sheet Generator remains removed.

New page: `swap.html` — public open board and accepted register, verified faculty sign-in, flexible and locked requests, contact details for verified faculty, personal request management, and mutual reversal.

**Activation:** The GitHub Pages app can remain free and static. The new shared swap database requires a separate Supabase project. Read `SETUP-DUTY-SWAP.md`. Until configured, the new page explains that the database is not connected and **does not pretend to save requests**.

**Deploy public ZIP only:** replace the existing GitHub Pages files with this archive's contents. Keep `diu.mp4` where it is. Do not upload the separately provided PRIVATE BACKEND ZIP to GitHub Pages: it contains contact information and SQL seed data. Delete old `attendance.html` and `attendance.js` if present from a previous release.

**Before first live use:** review the faculty registry (166/166 matched to directory-listed email addresses, including four Gmail addresses; review all matches), connect Supabase OAuth/SMTP, and test with two different faculty accounts. The supplied Final Fall 2026 roster covers 17–24 December 2026. Keep the public PDF identical to the seeded one.
