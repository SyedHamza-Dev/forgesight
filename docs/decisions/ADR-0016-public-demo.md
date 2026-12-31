# ADR-0016: A read-only public demonstration on free plans
Status: Accepted (2026-12-31)

**Context.** People who hear about the project want to click through it without installing Docker.
The app has a web server, an API, a worker, a database and a local language model. No free plan runs
all of them, and the threat model lists what is missing before strangers may sign in: a limit per
client, password reset, and a second factor.

**Decision.** The internet gets a demonstration that can only be looked at:
- The web app on Vercel, the API on Render, the database on Neon, each on its free plan.
- One switch, `PUBLIC_DEMO`. It closes the password sign-in and every request that changes data,
  before any endpoint sees it, so a new endpoint is closed until someone opens it. It is off
  everywhere else.
- A visitor becomes a guest: the weakest role (operator), assigned to the machine, without a password.
- Limits per minute, counted in the API's memory: 600 requests in total, 240 per visitor, 20 new
  guests.
- The database is filled once from a laptop: 1 to 15 July 2020, 18:40, in the middle of a real leak,
  with explanations the language model wrote on that laptop. No worker and no model run online.

**Why.**
- Nothing to change means nothing to repair: no moderation, no cleaning up, no accounts to steal.
- 99,247 readings and everything around them take about 40 MB in a new database; the seven months would not fit in a free
  database.
- A server that runs everything costs money every month, for a page that is opened now and then.

**Consequences.**
- Render's free server sleeps after 15 minutes without a visitor and needs about a minute to wake. The
  first page is served by Vercel, wakes the server while it is read, and says why it takes long.
- Nothing arrives, so the live view cannot be seen online; the video and `app.cli demo` show it.
- Search uses keywords only online, because the embedding model does not run there.
- The limits do not know who is who: many visitors at once, or one attacker, can use up the total for
  everybody until the next minute. The free plans stop instead of sending a bill.
- Each guest adds a row to `sessions`, and searches and refusals add rows to the audit log. A long attack
  could fill the free database; it is then filled again from the laptop.

**Revisit when.** Visitors should be able to act, or the demonstration is needed often enough to pay for
a server that does not sleep.
