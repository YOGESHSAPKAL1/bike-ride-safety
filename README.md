# Bike Ride Safety Web App — first prototype

This is a cross-platform **web app/PWA starter** for iPhone Safari and Android Chrome. It uses Firebase Authentication (anonymous) and Firebase Realtime Database for live rider locations, plus Leaflet/OpenStreetMap for the map.

## Before you share it
This is a prototype, not a production-ready safety service. It has no hardened group-membership security rules, no guaranteed background GPS, and no reliable push notification delivery. Do not use it for a real ride until the database rules are secured and multi-phone testing is complete. The SOS control currently writes an SOS event to the database; a visible SOS feed and push delivery still need to be implemented.

## Firebase setup
1. On a computer, open https://console.firebase.google.com/ and create a project.
2. Add a **Web app** in Project settings. Copy the Firebase config.
3. In Authentication > Sign-in method, enable **Anonymous**.
4. Create a **Realtime Database** in a nearby region.
5. Paste the Firebase config values into `public/app.js` where the placeholders appear.
6. Do not publish with open database rules. Before inviting friends, configure rules that restrict each ride to its members and validate that users can only write their own location. The starter intentionally does not provide permissive production rules.

## Run locally
A secure context (HTTPS or localhost) is required for browser geolocation.
- Install Node.js LTS.
- From this folder run `npx serve public`.
- Open the localhost URL shown in the terminal.
- For phone testing, deploy the `public` folder to an HTTPS host (for example Firebase Hosting). Localhost on the PC is not automatically reachable from phones.

## Deploy (Firebase Hosting)
1. Install Firebase CLI: `npm install -g firebase-tools`
2. Run `firebase login`
3. Run `firebase init hosting` from this project folder; select your Firebase project and set the public directory to `public`. Configure as a single-page app if asked.
4. Run `firebase deploy --only hosting`.
5. Open the HTTPS URL on iPhone Safari and Android Chrome.

## Install on phones
- iPhone: open the HTTPS link in Safari > Share > Add to Home Screen.
- Android: open the HTTPS link in Chrome > menu > Add to Home screen / Install.
- All riders must use the same ride code and grant location permission.

## Prototype behaviour
- Leader creates a group code; friends join using that code.
- The page streams GPS coordinates while open.
- The Leader sees an in-app alert when any rider is more than 2 km away.
- Each rider sees an in-app alert when they are more than 2 km from the Leader.
- This initial implementation alerts immediately at >2 km. Add repeated-fix confirmation and a clear threshold (e.g. 1.8 km) before real use to reduce GPS jitter.

## Known limitations / next tasks
- iOS Safari and Android browsers may suspend location updates in background or when the screen locks.
- Browser notifications are not guaranteed on all iPhone/browser versions and are not a substitute for a native push notification service.
- SOS currently records an event but does not notify all members.
- Add secure Firebase rules, stale-location detection, GPS/network status, alert debounce/hysteresis, ride end/cleanup, and robust SOS feed.


## Added in the updated starter
- Dark/light theme toggle (saved on the device).
- Subtle footer signature: “Developed by Yog”.
- Optional rider age, blood group and bike/vehicle fields on join.
- Share ride code action using the phone's share sheet where supported.

## Privacy reminder
Age and blood group are optional profile fields. Blood group is sensitive health-related information: only enter it if you choose to, and only invite trusted riders. The current prototype stores profile details in Firebase under the ride's member record; do not enter medical history or other sensitive details. Before a real ride, configure strict Firebase rules so only ride members can read the group's profiles, and consider limiting blood-group visibility to an emergency-only screen.


## v3 package notes
- Firebase web config and Singapore Realtime Database URL have been filled using the details supplied in this chat.
- Upload these files to the repository root (same level as index.html).
- In Firebase Realtime Database > Rules, paste `database.rules.json` and Publish.
- For static hosting, use the repository root as the publish directory.

## Important limitations
This is a browser-based prototype. Keep the page open and screen awake during rides: iOS Safari and mobile browsers may suspend GPS in the background. SOS is a database event visible to members with the ride open; it is not an emergency-service call and does not guarantee push notifications. Age and blood group are optional personal details; share them only with trusted friends. Test with consenting friends before any ride.
