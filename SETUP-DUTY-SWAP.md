# Duty Swap — First-time setup (Version 42.1)

**Status of the supplied files:** All website code and backend SQL are included, but the online board is intentionally inactive until you configure your own Supabase project. No existing GitHub Pages functionality is removed. Your existing `diu.mp4` should remain in the repo.

## Two separate ZIP packages — IMPORTANT

1. **PUBLIC WEBSITE ZIP**: upload the contents to the GitHub Pages repository root, replacing the prior Version 41 site files. It includes `swap.html`, `swap.js`, `swap.css`, `swap-config.js`, three updated navigation pages and existing site assets. It contains **no backend SQL seed or contacts table**.
2. **PRIVATE BACKEND ZIP**: keep on your computer. It includes SQL and faculty phone/email data; **NEVER upload it to your public GitHub Pages repository**. The existing `faculty-list.pdf` may already expose those details, but this does not justify publishing another downloadable copy of the database seed.

## Activate the online board

1. Create a Supabase project at https://supabase.com/ (the Free plan can work for a small departmental pilot; free inactive projects can pause, so arrange operational monitoring during exam periods).
2. Open **SQL Editor** in that project. Run the private package's `supabase/schema.sql` first. Then review the seed and run `supabase/seed.sql` in the SAME project. These steps build the faculty allowlist, official duties, Annex locations, contact lookup, open-request board and accepted-duty dashboard.
3. **Review `supabase/seed-review.csv`** before authorizing actual use. The latest final-examination roster has 166 roster faculty and all 166 have unique directory-listed email matches. Four are Gmail addresses. Review the entire mapping before import. Do not let a faculty member register under someone else's initial or give an email to the wrong identity. The `manual-matches.json` workflow in the private backend package lets an administrator resolve missing matches.
4. Under **Authentication → Providers**, configure **Google** sign-in with your institution-supported Google OAuth project and client ID/secret, OR configure email passwordless sign-in with a reliable SMTP provider. Supabase's default email service is heavily rate-limited and unsuitable for a large faculty launch. Both options rely on the exact address stored for that person in the imported faculty directory; an institutional domain is NOT required. The faculty member must prove control of that email account.
5. Under **Authentication → URL Configuration**, enter your deployed GitHub Pages address (or custom domain) as **Site URL** and add your exact `https://.../swap.html` URL to **Redirect URLs**. In your Google Cloud OAuth configuration, add Supabase's provider callback `https://<PROJECT_REF>.supabase.co/auth/v1/callback` as the authorized redirect URI, not `swap.html`.
6. From **Project Settings → API Keys** (label may vary), copy the project URL and browser-safe **publishable / anon** key into `swap-config.js`:

   ```javascript
   export const SWAP_CONFIG = {
     supabaseUrl: 'https://YOUR_PROJECT_REF.supabase.co',
     supabaseAnonKey: 'YOUR_PUBLISHABLE_OR_ANON_KEY',
     redirectUrl: '',
   };
   ```

   It is safe for the publishable/anon key to be in a public JavaScript file *with these backend permissions*. **Never** put a Supabase `service_role` or `secret` key in a public file.
7. Upload the public ZIP contents including your edited `swap-config.js` and continue serving the website on GitHub Pages. Open `swap.html`, sign in with an allowlisted faculty-directory email, then try one request with a real colleague after verifying the duty roster.

## Operating rules implemented

- **Flexible coverage:** One or multiple assigned slots from a selected day. Each slot is accepted independently; no return duty is required. The accepting faculty confirms they have spoken with the requester. An accepted slot disappears from the open board immediately at the database level, and appears on the public accepted register. Other browsers refresh within about 15 seconds or on focus.
- **Locked exchange:** Inseparable selected slots from one day (optionally *all* assigned slots). The requester specifies acceptable dates and slots in another day. Another faculty proposes exactly the same number of *their own official duties* on one allowed date, and the requester confirms before both directions are recorded atomically.
- Only authenticated and directory-allowlisted email identities (any domain) can create, accept or propose. Faculty cannot impersonate another initial, self-accept, or accept a conflicting date/slot.
- Open board and accepted dashboard can be read by everyone. Requester phone/email is returned only to verified faculty through a protected database function.
- The committee can refer to the public accepted board, with **no approval stage**.
- Accepted arrangements do not modify `duty-roster.pdf`. Reversal requires both parties' approval and a fresh conflict check.

## When publishing a new roster

The online duty table must match the precise `duty-roster.pdf` deployed on GitHub. The swap page compares SHA-256 checksums and disables participation when they differ. The seed also refuses to mix two roster versions in one database.

For a new semester: archive accepted records, then create a new isolated Supabase project (or perform a reviewed database migration with a semester/version scheme), regenerate the private seed from the new `duty-roster.pdf` and `faculty-list.pdf`, review all contact mappings, run the SQL, and update `swap-config.js`. Do **not** simply swap the public PDF and leave the old database in place.

**Note:** This package contains the Final Examination Fall 2026 roster (17–24 December 2026), matching the attached updated PDFs. The current website PDFs, generated public roster catalog, and private Supabase seed must refer to the exact same roster file (hash checked).

## Troubleshooting

- **“Setup required”**: Fill `swap-config.js`, upload it, and hard refresh.
- **Google / OTP sign-in fails**: Confirm Auth provider settings, allowed redirect URLs, SMTP/email quotas, and your domain.
- **Signed in, not allowlisted**: Check `seed-review.csv`, correct roster/email mapping and regenerate/reapply the private seed.
- **“Roster consistency warning”**: Deployed PDF and seeded roster differ. Do not disable this check; reconcile both sides.
- **“Already accepted”**: Another faculty member accepted the slot first. Refresh the Open board.
- **Blank video**: Keep your existing `diu.mp4`, or let the existing campus-photo fallback activate.
- **Unexpected SQL editor error**: Do not expose or weaken table permissions to “fix” it. Inspect the exact error and correct the schema/seed.

## Exact faculty-directory email eligibility (Version 42.1)

- The email used for sign-in may be an institutional address, Gmail, or another domain, **only if that exact lowercase email belongs to the faculty member in this semester's verified `seed-review.csv` / `swap_faculty_emails` allowlist**.
- Google OAuth or a working email-link SMTP provider must verify control of that address; having someone's initials/name is insufficient.
- Other email addresses are not enabled by registration alone. Database permissions remain restricted to allowlisted faculty.
- Never place `seed.sql` or `seed-review.csv` in your public GitHub repository.
