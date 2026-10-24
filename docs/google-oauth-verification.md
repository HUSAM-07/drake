# Google OAuth verification

GCP project `drake-ihusam-core`, OAuth client "Drake web" (`441175152068-bcps…`), used for both
"Continue with Google" sign-in and the Google connector.

| | Status |
|---|---|
| Branding (name "shipwith", logo, home page, privacy, terms) | Verified and published (Oct 24, 2026) |
| Domains `shipwith.si`, `ihusam.tech` | Verified in Search Console |
| Publishing status | In production |
| Data access | To submit: sensitive scopes only |

## Scopes

| Scope | Class | Used for |
|---|---|---|
| `openid`, `userinfo.email`, `userinfo.profile` | non-sensitive | Sign-in, and showing which account is connected |
| `drive.file` | non-sensitive | Drive files shipwith creates or the user opens with it |
| `gmail.send` | sensitive | `gmail_send`: send an email the user asked a bot to send |
| `documents` | sensitive | `docs_create`, `docs_read`, `docs_append` |

No restricted scopes. `gmail.readonly` and `gmail.compose` were removed (PR #3) so the app needs
no CASA security assessment. Remove them from **Data Access** in the console too.

## Justification (sensitive scopes, paste into "How will the scopes be used?")

> shipwith (app.shipwith.si) runs AI assistants ("bots") that carry out tasks a user gives them. A
> user can connect their Google account on the Connect apps page. Then a bot can:
> 1) Send an email the user asked it to send (gmail.send). The bot shows the user the message and
> asks for approval before every send. shipwith never reads the inbox: gmail.send is the narrowest
> scope that can send.
> 2) Create Google Docs, and read or append to a Doc the user points it at (documents), for example to
> write up a report or meeting notes. drive.file is not enough here, because users link existing
> Docs that shipwith didn't create.
> Google data is used only to complete the user's request. It is not stored beyond the bot's
> conversation, not shared or sold, and not used for ads or model training. Its use follows the
> Google API Services User Data Policy, including the Limited Use requirements.

## Demo video (unlisted YouTube link)

Google wants one continuous screen recording, in English, showing the real app and the OAuth client.

1. Open https://app.shipwith.si and sign in. Show the app name "shipwith" and the logo.
2. **Connect apps → Connect Google.** On Google's consent screen:
   - Show the app name.
   - Click the address bar and zoom in on `client_id=441175152068-…` in the URL.
   - Show the list of permissions being granted (send email, Google Docs, Drive files).
3. Back in shipwith, show "Google connected".
4. **gmail.send:**
   - In a bot chat, ask: "Email <your second address> the agenda for Monday."
   - Show the approval card, approve it, and show the email arriving in the other inbox.
   - Say that shipwith can't read the inbox.
5. **documents:**
   - Ask: "Write the agenda up as a Google Doc." Open the link the bot returns.
   - Paste a link to an existing Doc and ask: "Read this and add a summary at the end." Show the appended text in the Doc.
6. Show **Disconnect Google** on Connect apps, and the privacy policy at https://app.shipwith.si/privacy (the Google user data section).
7. Also show "Continue with Google" on /login: the same client, basic scopes only.

Submit from **Google Auth Platform → Data Access**: the justification, the YouTube link and "Save",
then **Verification Center → Prepare for verification → Submit**.
