# pick-tags-delete-fix evidence

These screenshots are **mocked UI evidence**, not live Spotify proof.

- Synthetic user `ui-proof-pick-tags@users.crate.invalid` was created only for the browser run and deleted afterwards.
- `/api/interpret`, `/api/tracks/search`, and `/api/library/playlists` were intercepted with fixture responses in the browser; no Spotify request or real account data appears.
- The screenshots show the real Create wizard Review step with a picked track and the "From your picks" chips (`Neon Artist`, `darkwave`, `dreamy`) before Generate.
- `review-1440x900.png`: desktop viewport; `review-390x844.png`: mobile viewport scrolled to the pick tags.
