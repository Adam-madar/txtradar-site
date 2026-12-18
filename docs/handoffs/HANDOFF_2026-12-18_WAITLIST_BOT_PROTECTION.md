State as of: 9018be9  ·  Branch: main  ·  Written: 2026-12-18
This session: WAITLIST_BOT_PROTECTION  ·  Archive copy: docs/handoffs/HANDOFF_2026-12-18_WAITLIST_BOT_PROTECTION.md
Previous handoff: docs/handoffs/HANDOFF_2026-09-02_SHOWCASE_VIDEO.md

# 👉 START HERE

**Status in one line:** the early-access form is protected by Cloudflare Turnstile and a Supabase signup function, live since 2026-12-18, and the waitlist table no longer accepts public inserts.

## ⛔ READ FIRST — these will burn your session
1. **Push to main = instant public deploy** (GitHub Pages + CNAME). No staging. Run the tests and check locally first.
2. **This repo IS the public website.** Every committed file, including this one, is fetchable at txtradar.com/<path>. No secrets, names or email addresses of requesters.
3. **Never reopen public inserts on `public.waitlist`.** The old form wrote straight to the table with the public key, so bots skipped the page. If signups break, fix the function. Do not re-add the `waitlist_insert_anon` policy or grant insert to `anon`.
4. **The signup path has four parts that must agree:** the form script in `index.html` → Edge Function `waitlist-signup` (source in `supabase/functions/`) → Turnstile → the table. Turnstile action is `waitlist`; allowed hosts are `txtradar.com` and `www.txtradar.com`. Change one and check the others.
5. **Pushing does not deploy the function.** It is deployed to Supabase separately.
6. **The Turnstile widget is created at submit time on purpose.** The request-access sheet BORROWS the single `#inviteForm` node, and moving a loaded widget resets it. Never duplicate the form or its IDs.
7. **Other index.html wiring that must survive any edit:** the `STORE_URL` flip (CTAs become install links, form hides), the Chrome Web Store badge rule, and the watch-list notch (`#notch`) that drives the demo.
8. **The tour video (`#tour`) uses `assets/showcase-tour.webm/.mp4` + `showcase-poster.jpg` by exact path.** It is generated; sources are not in this repo. See the 2026-09-02 archive. Re-render, don't re-record.

## Deployed vs committed
- Committed on `main`: `9018be9` (this handoff is a later commit)
- Live on txtradar.com: `9018be9`, verified 2026-12-18 (home page matched the commit)
- Edge Function `waitlist-signup`: version 1, same source as `9018be9`
- Database: `20261218_waitlist_close_public_insert.sql` applied 2026-12-18
- Verify site: `curl -s https://txtradar.com | grep -c functions/v1/waitlist-signup` (1 = new form live)
- Tests: `node --test test/*.test.js` (16 passing on 2026-12-18)

## Configuration
- Turnstile site key: in `index.html`, public by design. Localhost uses Cloudflare's test key, which the live function rejects.
- Turnstile secret: only in Supabase Edge Function secrets, as `TURNSTILE_SECRET_KEY`. If it is missing, signups fail closed with a 503.
- Refusal reasons are in the function's logs ("Turnstile rejected: ...").

## Working tree
- **Untracked:** `demo/` — a website live demo from an earlier session, awaiting Adam's review. Don't commit, delete or publish it without a yes.
- **Never commit:** borrower/client data, requester details, or any key beyond the public Supabase key and Turnstile site key.

## Not done / unverified
- [ ] Delete the backup table `waitlist_backup.removed_20261218` (23 removed junk and test rows) around 2027-01-17, after asking Adam
- [ ] No full signup has been run since public inserts closed on 2026-12-18. One passed through the function just before, and direct inserts are confirmed refused. Done = a new row arrives via the live form
- [ ] When the human check appears, the form still says "Sending…". Suggested: "Please tick the box to continue". Not approved yet
- [ ] Testimonials section still hidden (`#loved`), awaiting real quotes
- [ ] `STORE_URL` still empty. Hiding the form later does not remove the function

## Don'ts — traps and settled decisions
- ⛔ Don't test signups in the Claude app's browser: a tab opened before a deploy keeps the old page, and Cloudflare treats it as automated. Use normal Chrome.
- ⛔ Not seeing the "Verify you are human" box is normal. It shows only when Cloudflare wants a click.
- ⛔ The privacy policy names Cloudflare and the early-access data. If the form or its providers change, update it.
- ⛔ Theme is ADAPTIVE (light default, dark via prefers-color-scheme). Settled 2026-08-28.
- ⛔ `assets/radar.js` is the shared brand radar. Don't restyle or replace it.
- ⛔ Design system = `apple-site` skill. Keep new UI consistent.
- ⛔ Tour video: NO autoplay. Settled 2026-09-02.

## Next action
Submit one signup through txtradar.com in normal Chrome and confirm the row arrives through `waitlist-signup`.
