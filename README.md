# Surrey Prospecting CRM

One dashboard instead of many sheets. It runs as a web page hosted free on GitHub, and it works like an app on your computer and phone.

**Where your data lives:** in ONE Google Sheet in YOUR Google Drive (named "Prospecting CRM Data"), plus a Drive folder for copies of your flyers ("Prospecting CRM Files"). Nothing about your leads is ever stored on GitHub. The GitHub page is only the app itself, and it asks you to sign in with Google before it shows anything.

**What it can see:** the app only asks Google for access to files *it created itself*. It cannot see the rest of your Drive.

Setup takes about 20 minutes, once.

---

## Step 1. Put the app on GitHub (about 5 minutes)

1. Sign in at github.com, click **+** (top right) → **New repository**.
2. Name it `prospecting`. Choose **Public**. (GitHub Pages needs a public repository on a free account. That is fine: there is no data in the repository, only the app.) Click **Create repository**.
3. On the new repository page click **uploading an existing file**.
4. Open the unzipped `prospecting-crm` folder on your computer. Select **everything inside it** (not the folder itself) and drag it onto the GitHub page. `index.html` must end up at the top level of the repository.
5. Wait for the uploads to finish, then click **Commit changes**.
6. Go to **Settings → Pages**. Under "Build and deployment" choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
7. After a minute or two the page shows your link: `https://YOURUSERNAME.github.io/prospecting/`. Open it. You should see a sign-in screen and a "Try the demo" button. The demo uses sample data and is a good way to look around.

## Step 2. Let the app sign in with your Google account (about 10 minutes)

This is the only fiddly part. Google calls it an "OAuth client". Google changes the screen names now and then, so go by the meaning if the wording differs.

1. Go to console.cloud.google.com and sign in with the same Google account you use for your sheets.
2. At the top click the project picker → **New project**. Name it `Prospecting CRM` → **Create**. Make sure it is selected.
3. Open the menu → **APIs & Services → Library**. Search for **Google Sheets API** → **Enable**. Then search for **Google Drive API** → **Enable**.
4. Open **APIs & Services → OAuth consent screen** (it may be called **Google Auth Platform**) and click **Get started**:
   - App name: `Prospecting CRM`. Support email: yours.
   - Audience / user type: **External**.
   - Contact email: yours. Agree and **Create**.
5. In **Data Access** (or "Scopes") click **Add or remove scopes** and add this one: `.../auth/drive.file` ("See, edit, create and delete only the specific Google Drive files you use with this app"). Save.
6. In **Audience** click **Publish app** (move it from Testing to In production). It only uses the narrow drive.file permission, so Google does not need to review it. If you skip this, sign-in still works, but Google makes you sign in again every week.
7. Open **Credentials** (or **Clients**) → **Create credentials / Create client** → **OAuth client ID**:
   - Application type: **Web application**. Name: `Prospecting CRM web`.
   - Under **Authorised JavaScript origins** click **Add URI** and enter `https://YOURUSERNAME.github.io` (your GitHub username, **no** `/prospecting` on the end, no trailing slash).
   - Leave "Authorised redirect URIs" empty. Click **Create**.
8. Copy the **Client ID**. It looks like `1234567890-abc123.apps.googleusercontent.com`. It is not a secret.
9. Put it in the app so both your computer and phone know it: in your GitHub repository click `config.js` → the pencil icon (Edit) → paste the Client ID between the quotes → **Commit changes**. (Or just paste it into the box on the sign-in screen the first time. That box saves it on that device only.)

## Step 3. First sign-in

1. Open your link. Click **Sign in with Google** and choose your account.
2. If Google says "Google hasn't verified this app", click **Advanced → Go to Prospecting CRM**. This is normal for your own app. Approve the one permission it asks for.
3. The app creates your **Prospecting CRM Data** sheet in Google Drive, with a tab for leads, mailings, responses, the daily log and so on. You never need to open it, but you can (Settings → Open the sheet).

## Step 4. Install it like an app

- **Computer (Chrome or Edge):** open the link, then click the small install icon at the right end of the address bar (or menu → "Install Surrey Prospecting"). It gets its own window and desktop icon.
- **iPhone (Safari):** open the link → Share button → **Add to Home Screen**.
- **Android (Chrome):** open the link → menu (three dots) → **Install app** / **Add to Home screen**.

The app always loads the newest version when you open it online, so updates need nothing from you.

## Step 5. Bring in your existing restaurants

I made `restaurants-import.csv` from your "Main List" sheet (37 restaurants). In the app go to **Restaurants → Import**, choose that file, and click Import. Other sheets can be brought in the same way: in Google Sheets use File → Download → CSV, then Import. Headings it recognises include `Restaurant / Complex / Business / Name`, `Cuisine`, `Address`, `Last Mailed`, `Touches`, `Response`, `Units`.

Or just ask Claude in a chat: "Import my old sheets into the CRM." Claude can write straight into the CRM sheet.

---

## How you use it day to day

- **Dashboard:** today's task with a Mark done button, a scoreboard per campaign, follow-ups due, what is coming up, and the month's mailing spend. A task you do not tick carries over to the next day, so nothing is skipped.
- **Mailing day:** Restaurants → **Next batch to mail** shows the next 20 grouped by cuisine. **Print addresses** gives a printable list for envelopes. After mailing, **Log all as mailed**: pick the flyer name, method and cost, and optionally attach a photo or PDF of what you sent. That copy is saved in your Drive folder and shown on each lead's page.
- **Follow-up dates are automatic:** restaurants and businesses about 90 days after the last mailing, residential complexes 42 days after touch 1 and 93 days after touch 2 (you can change these in Settings). Maximum 3 mailings per address. After touch 2 the app flags "Review results first".
- **Responses:** on a lead, **Log a response** (interested, call back, became a client, not interested) with a note. Responders stop getting automatic mailings and show under Follow-ups as "needs a personal follow-up".
- **Insights:** which flyer, touch number, cuisine and neighbourhood get replies, and your cost per reply. It gets more useful as you log more mailings.
- **Table or Board:** switch at the top of each campaign. On the board you can drag a card to Responded, Client or Closed.

## Working with Claude

Claude can read and add to the same Google Sheet from any chat (it uses your Google Sheets connection). For example: "Find 15 more independent restaurants in Newton and shortlist them." Once you approve the shortlist, Claude adds them to the Leads tab and they appear in the app after you tap **Refresh data**. The exact column rules are in `docs/CLAUDE-DATA-GUIDE.md` so Claude gets it right every time.

Your morning emails and reminders still come from Claude as before. The app does not send notifications.

## Good to know

- **Privacy:** protect your Google account with two-step verification, and only share the "Prospecting CRM Data" sheet with people you trust. Do not put your data in the GitHub repository.
- **Signed out suddenly?** Google sign-in lasts about an hour per session. If the yellow "Reconnect" bar appears, tap Reconnect and carry on.
- **Phone:** it is built computer-first, so the phone view is a simpler, scrolling version of the same screens. Tell Claude what feels awkward and it can be improved.
- **Backup:** Settings → Download a backup saves everything as a file. Google Sheets also keeps version history.
- **Error "origin_mismatch" or "redirect_uri_mismatch":** the address in step 2.7 does not exactly match the address in your browser's address bar (before the first slash). Fix it in Google Cloud → Credentials.
- **Error "access_denied" or "app not verified":** use Advanced → Continue, or make sure step 2.6 (Publish app) is done.
- **Sign-in window blocked:** allow pop-ups for your github.io address.

## For developers / Claude

Plain HTML + JavaScript modules, no build step. `js/schema.js` defines the sheet, `js/rules.js` holds the follow-up rules and daily task rotation, `js/google.js` talks to Sheets and Drive, `js/local.js` is the demo backend. Run `npm test` (Node 18+) for the unit tests.
