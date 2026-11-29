# Playling app (Expo)

```bash
cp .env.example .env   # EXPO_PUBLIC_API_URL: where the API runs
npm install
npx expo start         # press w for web, or scan the QR code with Expo Go
```

- Routes are in `src/app/` (Expo Router), screens in `src/screens/`, UI pieces in `src/ui/`.
- Creature sprites in `assets/sprites/` are generated: run `npm run sprites` in `../../tools` after changing art or `data/palettes.json`.
- On a phone, `localhost` is the phone itself: set `EXPO_PUBLIC_API_URL` and the API's `API_PUBLIC_URL` to your computer's LAN address.
