# Email sign-in setup

Codes are sent by a small Google Apps Script in your own Google account, so they arrive from your
address. Render's free plan blocks SMTP, which rules out sending from the server directly.
A personal account can mail 100 recipients a day; the server stops at 90.

## 1. Create the mail script
1. Sign in to the Google account that should send the codes and open https://script.google.com.
2. Create a **New project**, delete the sample code and paste in `Code.gs` from this folder. Save.
3. Open **Project Settings > Script Properties**, add `KEY`, and paste a long random value. Add `CONTACT_TO`
   with the address that should receive messages from the website's contact form.
4. Choose **Deploy > New deployment > Web app**. Execute as **Me**, access **Anyone**. Deploy.
5. Approve the permission to send email as you, then copy the **Web app URL** (it ends in `/exec`).

After editing the script later, publish it with **Deploy > Manage deployments > Edit > New version**.

## 2. Add the settings on Render
Open the backend service, then **Environment**, and add:

| Name | Value |
|---|---|
| `AUTH_SECRET` | 32 or more random characters, different from the key above |
| `MAIL_RELAY_URL` | the Web app URL |
| `MAIL_RELAY_KEY` | the same value as `KEY` |
| `ALLOWED_EMAILS` | optional: `friend@gmail.com, @mycompany.com`. Empty lets anyone with an email in |

Treat the secret and the key like passwords: never put them in the code, in chat or on GitHub.

## Good to know
- Sessions last 30 days. Changing `AUTH_SECRET` signs everyone out.
- Removing someone from `ALLOWED_EMAILS` ends their access as soon as Render restarts with the change.
- Codes are kept in memory, so run a single worker. A restart cancels codes that are still pending.
- The email's artwork is drawn by `Code.gs` from coloured table cells, so it has no pictures or attachments.
