# review loader + playlist UI evidence

All screenshots are **mocked UI evidence**, not live Spotify proof.

- Synthetic user `ui-proof-final@users.crate.invalid` was created only for the browser run and deleted afterwards.
- `/api/interpret`, `/api/tracks/search`, and `/api/library/playlists` were intercepted with fixture responses; no Spotify request or real account data appears.
- The playlist editor screenshots use a throwaway `/ui-proof` page rendering the real `PlaylistEditor` with fixture track data; that page was removed before commit.
- `review-loader-1440x900.png` / `review-loader-390x844.png`: the Review step shows the new spinner and "Reading your picks for extra tags…" while the mocked analysis is delayed.
- `review-tags-1440x900.png`: the same Review step after analysis, with the "From your picks" evidence.
- `playlist-editor-1440x900.png` / `playlist-editor-390x844.png`: Details gets more desktop width, narrow screens stack the two select fields, and the page has no horizontal overflow (390px `scrollWidth === innerWidth`).
