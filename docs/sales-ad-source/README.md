# PickleLive client sales ad (46 s)

Output: `docs/picklelive-sales-ad.mp4` (1920×1080, H.264 + AAC, voice + captions + music bed).

**Storyboard:**
1. Paper scoresheets and WhatsApp chaos.
2. Meet PickleLive.
3. Referee one-tap scoring.
4. Venue TV and fan phones.
5. Organiser setup.
6. Smart rules (eligibility, no double-booking).
7. Sponsor-ready big screen.
8. "Book your demo today".

**How to rebuild:**
1. **Showcase page:** copy `sell.html` and `sell.js` into `dist/client/`. They must be served from the same origin as the app so the iframes can run the live app.
2. **Record:** with a running server and seed data (`npm run db:seed && npm start`), run `node docs/sales-ad-source/rec.cjs <out-dir>`. It writes `raw/*.webm` and `meta.json`.
3. **Voice:** ElevenLabs "Kaanha – Confident Commercial Voiceover" (eleven_v4), starting 0.6 s into the video.
4. **Music:** ElevenLabs Music v2.5, instrumental bed. It ducks under the voice via ffmpeg `sidechaincompress`, and the mix is normalised with `loudnorm` to I=-15.
