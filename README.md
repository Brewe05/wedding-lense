# The Wedding Lens 💍

A digital disposable camera and guestbook for your wedding.

Guests scan a QR code, type their name, and can:

- **Take photos** (a limited number each, like a disposable camera), with fun photo challenges
- **Leave a voice note or written message** in the guestbook
- **Read your story** – a gallery of chapters about the couple

As the couple (admin) you can change **everything**: colours (day and night), fonts, text size,
corner roundness, background picture, every piece of text, the layout (drag blocks around), and
even add your own CSS. You can see and download all photos (as a zip), voice notes and messages.
Optionally every photo, voice note and message is also copied into a folder in **your own Google Drive**.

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

**Owners and event admins:**
- The **owner** (brentwelsford@gmail.com) sees every event, create and remove events (Dashboard → Settings → Weddings / Events)
  and add or remove each event's admins (Settings → Admins of "…"). They are listed in two places —
  keep them the same: `ADMIN_EMAILS` in [`src/defaults.ts`](src/defaults.ts) and `isOwner()` in
  [`firestore.rules`](firestore.rules).
- **Event admins** (the couple) sign in with Couple login and go straight to their own event: design,
  texts, story, photos, messages and their own Google Drive. They cannot see other events.
- Logging in looks the person up across all events, which needs the index in
  [`firestore.indexes.json`](firestore.indexes.json): deploy it with
  `npx firebase-tools deploy --only firestore`.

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

Every photo, voice note and message can also be saved into the Google Drive of a couple login, organised as
`📁 <wedding name> / 📁 <guest name> / <challenge> (time).jpg`, `Voice note (time).m4a`, `Message (time).txt`
and `Note for the couple.txt`. Sign in with that account → Dashboard → **Settings → Google Drive** → **Connect Google Drive**
→ allow access in Google's window. The app only gets access to the files it creates itself
(`drive.file`), nothing else in your Drive. (The Google Drive API must be enabled in the Firebase
project's Google Cloud project; it is for `wedding-lense-c9a50`.)

**When to copy:** in Settings → Google Drive the couple sets when the wedding starts and when copying
should start (and optionally stop). Copying runs during those times while a dashboard signed in as the
Drive account is open (e.g. a laptop at the venue).

**Removing a wedding** (owners, Settings → Weddings / Events) deletes all its data from Firebase to free
up space. With Google Drive linked, everything is first copied there: this finishes when that wedding's
dashboard is opened with its Drive connected, and Drive is checked before anything is deleted. Without
Drive it is deleted straight away. "Delete now" skips the remaining copy.

While the app is in the background on a phone, it disconnects from Firebase once its uploads are done,
and reconnects when opened again.

Google only gives a website Drive access while the person is on it, for about an hour at a time, so
copying runs while that couple's dashboard is open and catches up on anything missing the next time
(press **Reconnect** when it says paused). Photos are always kept in the dashboard as well. Other
events go into a sub-folder named after the event.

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
- Photos are compressed to about 1600px. Stored in Firebase they take about 0.5 MB each, so the free
  plan's 1 GB holds roughly 2,000 photos, shared by all events.
- **Firebase storage** (top of the dashboard, for couples and owners) shows an estimate of the free
  1 GB in use by all weddings together. At **80%** the full photos and voice notes already in Google
  Drive are removed from Firebase **automatically** (Drive is checked first), while a dashboard with
  Google Drive connected is open; there is no server on the free plan to do it in the background.
  **Free up space, keep previews** does the same by hand. **Clean up space** goes further: it deletes
  from Firebase every photo (with its preview), voice note, message and note that Google Drive has
  (checked first); they are then only in Google Drive. The story and design stay.
  This needs the rules in `firestore.rules` to be published (see step 1.3).
- Guests' phones keep a copy of the design and the story and only download them again when you change
  them, which keeps Firebase's free download allowance (10 GB/month) for photos. Avoid editing the
  design or story during the reception: each change is downloaded again by every guest.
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

## Testing

`npm test` starts local Firebase emulators (a private copy of Firestore and sign-in on your computer,
never the real project) and runs the checks in `tests/`: the security rules for guests, couples and
owners (uploads, private messages, storage estimates, free-up/clean-up, removing a wedding) and the
app's storage and copy-window logic. It needs Java 11 or newer.

To click through the app on the emulators: `npm run emulators`, then `node tests/seed-emulator.mjs`,
then start the site with `VITE_EMULATOR=1` (see the top of `tests/seed-emulator.mjs`). Open
`/?testLogin=couple@example.com#admin` to be the couple without a Google window. Google Drive is
not emulated.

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
