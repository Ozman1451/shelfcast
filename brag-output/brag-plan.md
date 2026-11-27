# Brag Plan: ShelfCast

## What it is (one sentence)
A scheduling and auto-publishing platform for small online sellers: add a product, upload the video you made for it, pick a time, and ShelfCast uploads it to your YouTube channel on the minute. A distributed MapReduce engine then finds each seller's best time to post.

## The angle
**"Make the video. We'll post it."** The film follows one shop (Noor & Co.): four products and seven videos, and the question of who uploads them at 8 pm. ShelfCast takes over the posting, then learns from 5,000,000 events when the shop should post.

## Format
Landscape 1920×1080, 30 fps, 46.8 s. Same family look as the Budget Pilot film (dark ground, one accent gradient, Geist and Geist Mono), with ShelfCast's own coral → amber accent (#ff5a5f → #ffb547).

## Storyboard (absolute seconds; every cut on a bar line of vol-9, beat = 1.0706 + 0.52628·k)

| # | Scene | Time | What happens | Audio |
|---|---|---|---|---|
| 1 | Hook | 0.00–4.23 | "Your shop · 4 products · 7 videos". The four product cards drop in on half-beats. "Who uploads them at **8 pm?**" Frame 0 is the composed poster. | chip-lay ×4 |
| 2 | How | 4.23–10.54 | "ShelfCast does it **for you.**" Four step cards: product → video on R2 → pick a time → live on YouTube. A status pill flips Scheduled → Uploading → Published. | card slides, bong on Published |
| 3 | Schedule (real app) | 10.54–16.86 | Video library → Schedule. The form is pre-filled from the product; the best-time suggestion is tapped, then Schedule, which opens the post page. ×1.27 speed. | |
| 4 | Publish (real app) | 16.86–23.17 | A draft → **Publish now**. The worker claims it, streams it from storage and uploads it; the page goes Published with the YouTube link and the activity log. ×1.35 speed. | |
| 5 | Engine | 23.17–27.38 | "Then it learns from **5,000,167** events" (the counter rolls). Four node cards fill with the real block placement (primary replicas in the node colour, second replicas grey). | soft impact, chip stack |
| 6 | Kill a node (real app) | 27.38–35.80 | Engine console: run on 4 nodes, kill node-2 mid-map, node-2 declared dead, tasks re-run from replicas, the output is verified. ×3.2 speed (the on-screen chip says "3× speed"). | |
| 7 | Insight | 35.80–40.01 | "Best time to post: **Sat 21:00** · 4.2× your average views", with the demo seller's real day × hour heatmap and a ring on the winning cell. | soft heavy impact |
| 8 | Outro | 40.01–46.80 | "Make the video. **We'll post it.**" Wordmark on the beat (42.12), then the stack line and the credit. The music fades. | bell |

## Data and honesty notes
- Every number comes from the app: `work/export_data.ts` reads the NameNode (events, blocks, replica placement) and the demo seller's `HourStat` and best slot from Postgres, and writes `composition/assets/data/sc.js`.
- The app footage is real (`work/record.mjs`, CDP screencast, then `work/cut.py`). It was recorded in demo mode (`MOCK_YOUTUBE=1`): the file really streams from storage through the publisher, but the final YouTube API call is simulated. For the video only, the recorder hides the "Demo mode" notices and the "(demo channel)" suffix. Statuses, logs and engine numbers are untouched.
- The engine clip is sped up ×3.2, and the on-screen chip says so.
- The product photos are generated SVG studio shots (`scripts/demo-media`). The shop "Noor & Co." is fictional.

## Audio
"Happy Beats Business Moves vol. 9", Sascha Ende (ende.app), CC BY 4.0, at volume 0.34, with a 2.4 s fade-out. Sparse SFX between 0.28 and 0.46. The background glow breathes with the bass envelope (`assets/data/audio.js`).

## Rebuild
```bash
make app                                   # web + worker (for footage: WORKER_POLL_SECONDS=1 MOCK_UPLOAD_DELAY_MS=350)
node brag-output/work/record.mjs           # → work/raw/<clip>/frames
cd brag-output/work && python3 cut.py      # → composition/assets/clips/*.mp4
npx tsx --env-file=.env brag-output/work/export_data.ts
cd brag-output/composition && npx --yes hyperframes@0.9.55 check && npx --yes hyperframes@0.9.55 render
```
