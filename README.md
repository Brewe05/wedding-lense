# The Wedding Lens 💍

A digital disposable camera and guestbook for your wedding.

Guests scan a QR code, type their name, and can:

- **Take photos** (a limited number each, like a disposable camera), with fun photo challenges
- **Leave a voice note or written message** in the guestbook
- **Read your story** – a gallery of chapters about the couple

As the couple (admin) you can change **everything**: colours (day and night), fonts, text size,
corner roundness, background picture, every piece of text, the layout (drag blocks around), and
even add your own CSS. You can see and download all photos (as a zip), voice notes and messages.
Optionally every photo is also copied, compressed, into a folder in **your Google Drive**.

No AI and no paid APIs. The site is plain files hosted free on **GitHub Pages**; photos and
messages are stored in a free **Firebase Firestore** database (the "Spark" free plan is enough —
no credit card, no Firebase Storage needed).

> Live site (after setup): **https://brewe05.github.io/wedding-lense/**

---

## One-time setup

### 1. Firebase (the database)

The app uses the Firebase project in `firebase-applet-config.json`
(project `wedding-lense-c9a50`, owned by brentwelsford@gmail.com, `(default)` database in africa-south1).
Open <https://console.firebase.google.com> with the Google account that owns it.

1. **Turn on Google sign-in:** Authentication → Sign-in method → Google → Enable.
2. **Allow your website to sign in:** Authentication → Settings → Authorized domains →
   Add domain → `brewe05.github.io`.
3. **Publish the security rules:** Firestore Database →
   Rules tab → replace everything with the contents of [`firestore.rules`](firestore.rules) →
   Publish.
   *(Or from a terminal: `npx firebase-tools login` then `npx firebase-tools deploy --only firestore:rules`.)*

**Admins:** any signed-in admin can add or remove other admins in **Dashboard → Settings → Admins**.
The two permanent **owners** (who can never be removed) are listed in two places — keep them the same:
`ADMIN_EMAILS` in [`src/defaults.ts`](src/defaults.ts) and `isOwner()` in [`firestore.rules`](firestore.rules).

<details>
<summary>Want to use your own, new Firebase project instead?</summary>

1. Create a project at <https://console.firebase.google.com> (free Spark plan).
2. Add a **Web app** and copy its config values into `firebase-applet-config.json`
   (`apiKey`, `authDomain`, `projectId`, `appId`, …). Set `"firestoreDatabaseId": "(default)"`.
3. Create a **Firestore database** (production mode), then do steps 1–3 above.
4. Update `.firebaserc` and `firebase.json` with the new project id / `"database": "(default)"`.

The Firebase web config is not a secret – it is safe to be public. Security comes from the rules.
</details>

### 2. GitHub Pages (the website)

1. In the GitHub repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to the `main` branch. The workflow in `.github/workflows/deploy.yml` builds the app and
   publishes it. Watch progress under the **Actions** tab (takes ~1–2 minutes).

### 3. Google Drive copies (optional, recommended)

Every photo can also be saved into a **Wedding Lens Photos** folder in your Google Drive, using a
tiny free Google Apps Script that runs on your own account (no API keys, no billing).

1. Dashboard → **Settings → Google Drive** → **Copy setup script** (your secret key is put in it for you).
2. Open <https://script.google.com> with the Google account whose Drive should get the photos →
   New project → delete everything → paste.
3. **Deploy → New deployment → Web app**, *Execute as:* **Me**, *Who has access:* **Anyone** → Deploy →
   allow the permissions (Google may warn the app is unverified: *Advanced → Go to project*; it is
   your own script).
4. Copy the **Web app URL** (ends with `/exec`), paste it into the dashboard, press **Test connection**,
   then switch on **Copy new photos to Google Drive**.

Photos taken without signal are kept on the guest's phone and sent later. Dashboard → Photos →
**Copy missing to Drive** fills any gaps (e.g. photos taken before Drive was set up); it skips
photos that are already there, so it is safe to press again. The script source is
[`google-drive/Code.gs`](google-drive/Code.gs).

---

## Using it

- **Guests:** open the link / scan the QR code (QR button at the top of every page).
- **Couple:** scroll to the bottom of the home page → **Couple login** → sign in with Google.
  The dashboard has tabs for **Design, Text, Story, Photos, Messages and Settings**.
- **Print the QR code:** Dashboard → Settings → Invite Link → QR code → *Download QR for printing*.
- **After the wedding:** Dashboard → Photos → *Download all (.zip)*, and
  Dashboard → Messages → download the messages and voice notes.

Good to know:

- Each guest's name and photo count is remembered on their phone.
- With a weak signal, photos and messages are kept on the phone and upload automatically later.
- Photos are compressed to about 1600px / 200–400 KB. The free plan holds about 1 GB
  (roughly 3,000+ photos).
- Camera and microphone need **https** – GitHub Pages provides that automatically.

## Developing locally

Requires [Node.js](https://nodejs.org) 20+.

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # type-check + production build into dist/
npm run preview   # serve the built site
```

To sign in as admin locally, `localhost` must be in Firebase's Authorized domains (it is by default).

## Project layout

```
src/
  App.tsx              navigation, login, live data, theme
  defaults.ts          admin emails, default design/text, presets
  theme.ts             applies colours/fonts as CSS variables
  firebase.ts          Firebase connection (with offline queue)
  views/               guest pages: Landing, Camera, Guestbook, StoryGallery
  admin/               dashboard tabs: Design, Text, Story, Photos, Messages, Settings
  components/          shared pieces (QR, welcome pop-up, drag wrapper, toasts, ...)
firestore.rules        database security rules
```
