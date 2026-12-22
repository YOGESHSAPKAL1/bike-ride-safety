# Bike Ride Safety — complete web app package

This package contains the matching `index.html`, `styles.css`, and `app.js` files. Upload all files together to the root of the existing GitHub Pages repository, replacing the older versions.

## Included
- Create a ride as Leader or join using a group code
- Anonymous Firebase sign-in and Realtime Database sync
- Live GPS positions, distinct rider marker colours, tap a rider to locate them
- Alert when a rider is more than 2 km from the Leader
- Optional profile fields (age, blood group, bike)
- Group chat, SOS signal write, dark/light theme
- Reconnect to the previous ride after refresh on the same browser/device
- PWA manifest and service worker

## Deploy
1. In the GitHub repository, choose **Add file → Upload files**.
2. Upload every file in this ZIP to the repository root (not inside another folder), replacing existing files.
3. Commit the changes and wait for the GitHub Pages deployment to finish.
4. Open the Pages URL over HTTPS and allow location permission.

## Firebase setup
- Authentication → Sign-in method → enable **Anonymous**.
- Realtime Database → Rules → paste `database.rules.json` and publish.
- Keep the database private to authenticated ride members; do not use public read/write rules.

## Important notes
- This is a private beta prototype, not an emergency service.
- Browser GPS may pause when the phone is locked or the page is backgrounded, especially on iPhone.
- SOS currently writes a signal to the ride database; it does not call emergency services or guarantee a push notification.
- Age and blood group are optional. Share only with trusted people.
