# Lektiom browser presentation

The browser build uses the same Firebase project and screens as the Android app. It needs an internet connection for Firebase sign-in and synchronization.

## Publish it once

1. Open a terminal in this folder.
2. Run `npm run build`.
3. Run `npx firebase-tools login` and sign in with the Google account that owns the `smartattend-2bd11` Firebase project.
4. Run `npx firebase-tools deploy --only hosting`.

Firebase will print the public presentation address. It will normally be:

`https://smartattend-2bd11.web.app`

Do not present a local `localhost` address from another laptop: it only works on the computer running the app. The Firebase Hosting address works on any connected laptop or phone.
