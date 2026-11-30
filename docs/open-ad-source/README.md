# PickleLive open-tournament sales ad (46 s)

Output: `docs/picklelive-open-ad.mp4` (1920×1080, H.264 + AAC, voice + captions + music bed).

**Storyboard:**
1. The whiteboard draw and WhatsApp chaos.
2. Meet PickleLive: singles, doubles, mixed, juniors.
3. Entries: a pair added to Mixed Doubles, with age and gender checks.
4. Draws: groups, knockouts and byes in one click.
5. Referee: court → category → match, then one tap per rally.
6. Venue TV, court by court.
7. Fans on their phones.
8. Smart scheduling: a player is never on two courts at once.
9. "Book your demo today".

**How to rebuild:**
1. Copy `sell-open.html` and `sell-open.js` into `dist/client/`. They must be served by the app so the iframes run the live app.
2. With the demo seed (`npm run db:seed && npm start`) and `ADMIN_*` / `REF_*` set in the environment, run `node docs/open-ad-source/rec.cjs <out-dir>`. It writes `raw/*.webm` and `meta.json` (`offset` = when the timeline starts).
3. **Voice:** ElevenLabs "Kaanha – Confident Commercial Voiceover" (eleven_v4), placed 0.6 s into the video. Scene and caption times in `sell-open.js` are voice times.
4. **Music:** ElevenLabs Music v2.5 (instrumental bed). It ducks under the voice with ffmpeg `sidechaincompress`, and the mix is normalised with `loudnorm` to I=-15.
