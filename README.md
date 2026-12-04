# Live Poll: a Google Meet add-on (proof of concept)

This add-on runs quick polls during online lessons:
- The **teacher** writes a question and its options in the Meet **side panel**, then starts the poll.
- **Everyone** in the call sees the poll on the **main stage** and votes there.
- Results update for everyone as votes come in.

The pieces:
- **Hosting:** static files on **GitHub Pages**. The app is built with Vite and TypeScript and deployed by GitHub Actions.
- **Backend:** **Firebase**. Firestore keeps state in sync in real time, and anonymous Auth gives each participant an identity. There are no Cloud Functions, so the free Spark plan is enough.
- **Meet integration:** the [Meet Add-ons SDK for Web](https://developers.google.com/workspace/meet/add-ons/guides/overview) (`@googleworkspace/meet-addons`).

## How it works

```
Teacher side panel ──(1) create session + poll──▶ Firestore sessions/{sessionId}
        │ (2) startActivity({ mainStageUrl, additionalData: {sessionId} })
        ▼
Main stage (everyone) ──reads sessionId from the activity starting state──▶ watches sessions/{sessionId}
        │ vote ──▶ sessions/{sessionId}/polls/{pollId}/votes/{uid}   (doc id = voter ⇒ one vote each)
        ▼
Everyone's results update live
```

- **Sessions:** one *session* exists per Meet activity, and the teacher can run any number of polls in it one after another. Starting a new poll replaces `currentPoll`, and every main stage switches to it.
- **Students outside Meet (tablets, phones, no add-on):** each session gets a 4-letter **join code**, stored as `codes/{CODE} → sessionId`. The side panel shows the code and a **Copy student link** button (`…/?c=CODE`) for pasting into the Meet chat. Students tap the link, or open the site and type the code, and vote in their browser on the same live poll. The Meet tablet and phone apps don't run web add-ons, so this is the only way for those students to vote.
- **Voting:** students can change their vote while the poll is open. When the teacher clicks **Close voting**, voting stops for everyone.
- **Security rules:** [`firestore.rules`](firestore.rules) enforces the following, and is tested in [`tests/rules.test.mjs`](tests/rules.test.mjs):
  - Only the teacher can change a session.
  - Join codes can only be created by the session's owner, can't be overwritten, and can be looked up one at a time but not listed.
  - Each user can write only their own vote, and only for the open current poll.
  - The option index must be valid.
  - Nothing can be deleted.

| File | Purpose |
|---|---|
| `src/sidepanel.ts` | Teacher controls: create, close and reopen polls, see live counts, end the activity |
| `src/mainstage.ts` | The poll everyone sees: vote buttons and live result bars. It is also the voting page for students outside Meet |
| `src/join.ts` | Student join page (`index.html`): enter a code, or open `?c=CODE` directly |
| `src/polls.ts` | Firestore data model and helpers |
| `src/meet.ts` | Meet SDK wrapper, plus "dev mode" when a page is opened outside Meet |
| `src/config.ts` | **Your Firebase config and Cloud project number go here** |

## Run it locally (no Firebase project needed)

This needs Node 20.19 or later, and Java for the Firebase emulators.

```bash
npm install
npm run dev:emulator      # starts Auth + Firestore emulators and Vite
```

1. Open <http://localhost:5173/sidepanel.html>, then create and start a poll.
2. Click **Open main stage (dev mode)** and vote.
3. To vote as a *different* student, open the main-stage URL in an incognito window or another browser profile. Tabs in the same profile share one anonymous user.

The emulator UI at <http://localhost:4000> shows the data. Outside Meet, the pages run in *dev mode*, where the session ID travels in `?session=…`.

Run the security-rules tests:

```bash
npm run test:rules
```

## One-time setup

Create **one** Google Cloud project and use it for both Firebase and the Meet add-on.

### 1. Firebase
1. Go to <https://console.firebase.google.com> › **Add project**.
2. Under **Build › Authentication › Get started › Sign-in method**, enable **Anonymous**.
3. Under **Build › Firestore Database › Create database**, choose **production mode** and any location close to you.
4. Under **Project settings › General › Your apps**, click the **Web** (`</>`) icon and register an app. Copy the `firebaseConfig` object into [`src/config.ts`](src/config.ts).
5. Deploy the security rules:
   ```bash
   npx firebase login
   npx firebase use --add          # pick your project
   npm run deploy:rules
   ```

### 2. GitHub Pages
1. Create a GitHub repo and push this project to `main`.
2. Under **Settings › Pages › Build and deployment › Source**, choose **GitHub Actions**.
3. Each push to `main` builds and deploys. The site is at `https://doublecubed.github.io/Google-meet-add-on-test/`. Check that `…/sidepanel.html` loads. It will show "Not configured yet" until step 3.4 is done.

### 3. Meet add-on (Google Cloud console, same project)
1. Open <https://console.cloud.google.com>, select the Firebase project, and enable:
   - **Google Workspace Marketplace SDK**
   - **Google Workspace add-ons API**
2. Go to **APIs & Services › Google Workspace Marketplace SDK › HTTP deployments › Create new deployment**. Enter any deployment ID, such as `live-poll-dev`, and paste this manifest:
   ```json
   {
     "addOns": {
       "common": {
         "name": "Live Poll",
         "logoUrl": "https://doublecubed.github.io/Google-meet-add-on-test/logo.png"
       },
       "meet": {
         "web": {
           "sidePanelUrl": "https://doublecubed.github.io/Google-meet-add-on-test/sidepanel.html",
           "addOnOrigins": ["https://doublecubed.github.io"],
           "logoUrl": "https://doublecubed.github.io/Google-meet-add-on-test/logo.png"
         }
       }
     }
   }
   ```
   `addOnOrigins` takes an origin only, so it must not include the `/<repo>` path.
3. Go to **Google Workspace Marketplace SDK › App configuration**:
   - Under **App integration**, select **Google Workspace add-on** and **Deploy using cloud deployment resource**, then choose the deployment above.
   - Fill in the required fields and save.
4. Copy the **Project number** from the Cloud console dashboard. It is digits only, not the project ID. Put it in `CLOUD_PROJECT_NUMBER` in [`src/config.ts`](src/config.ts), then commit and push.
5. Go to **HTTP deployments** and click **Install** next to your deployment.

## Test in Google Meet
1. Start a meeting at <https://meet.google.com>, open **Activities** (or the meeting tools), and pick **Live Poll**.
2. In the side panel, write a question and click **Start poll**. The main stage opens with the poll.
3. Join the same meeting from a **second Google account** in another browser profile, accept the activity, and vote. Both screens should update live.
4. Click **Close voting** and check that voting stops on both screens.

### Known limitations
- **Unpublished add-on:** a test deployment is installed only for the account that clicked **Install**. Other participants see the activity but can't open it. Inside Meet, students can only use it once the add-on is published publicly on the Workspace Marketplace, which requires Google review. Private publishing needs a Workspace organization.
- **Tablets and phones:** the Meet mobile and tablet apps grey out web add-ons ("Some add-ons you've installed aren't available on this device").
- **What works for everyone:** the join code and link from the side panel's **Share with students** card. They need no install or review, and work on any device and any account.

## Ideas for later
- Hide results until the teacher reveals them.
- Add quiz mode with a correct answer and per-student scores.
- Sign in with Google instead of anonymously, so the teacher sees names.
- Add Firebase App Check to block traffic that doesn't come from the add-on.
