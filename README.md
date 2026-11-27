# ShelfCast

<p align="center">
  <img src="docs/media/banner.png" alt="ShelfCast: product videos on YouTube, on autopilot. Scheduled, uploading and published videos, plus the MapReduce engine with one node down and the output still verified." width="100%">
</p>

**ShelfCast is a scheduling and auto-publishing platform for small online sellers. You add a product with photos from every angle, upload the video you made for it in any tool, pick a date and time, and ShelfCast uploads it to your YouTube channel at that minute, with the title, description, tags, thumbnail and visibility already set. A distributed MapReduce engine then works through millions of view events to tell each seller which tags work and when to post.**

## ▶️ Launch video

<!-- brag:start -->
https://github.com/user-attachments/assets/c12a61ed-0a27-4685-9aa7-7fc4dc9cf7f7
<!-- brag:end -->

## What it does

| | |
|---|---|
| **Accounts** | Register and log in (email and password, bcrypt, JWT sessions). Each seller has a shop profile: shop name, shop link, WhatsApp number, a default call to action and a timezone. |
| **Product catalog** | Products with price, description, tags and a product link. Multi-image upload with an **angle label** on each photo (front, back, left, right, top, close-up, in use). |
| **Video library** | Upload videos made in CapCut, Canva or any AI tool straight from the browser to **Cloudflare R2** using presigned URLs, with a progress bar. Preview in the built-in player, rename, sort into folders, link to a product, delete. |
| **YouTube connect** | The official **Google OAuth 2.0** flow, asking only for `youtube.upload` and `youtube.readonly`. Refresh tokens are encrypted at rest with **AES-256-GCM**. Disconnecting revokes the token with Google. |
| **Scheduling** | The title, description and tags are pre-filled from the product and shop profile. You can change the visibility, category, made-for-kids flag and custom thumbnail, and pick a date and time in your own timezone. Options are **Schedule**, **Publish now** and **Save draft**, plus edit, reschedule, cancel, retry and delete. |
| **Auto-publishing** | A background worker claims due posts atomically (`FOR UPDATE SKIP LOCKED`). It streams the video **R2 → YouTube** as a resumable upload, sets the thumbnail, and stores the video ID and link. A failed upload is retried with backoff (3 attempts). Every step is written to a per-post activity log. |
| **Dashboard** | Cards for **scheduled · pending · published · failed** posts and total views, a list of what's up next, recently published videos with their YouTube links, and a needs-attention list. Status tabs on the Schedule page, which updates live while an upload runs. |
| **Analytics** | Views, likes and comments refresh hourly from the YouTube Data API, with a chart per video. Engine insights show views per day, top products, the best tags and a **heatmap of when to publish**. |
| **ShelfCast Engine** | A simulated distributed cluster with an HDFS-style block store, replication, data-local MapReduce, heartbeats and fault recovery. A live console lets you run jobs on 1–8 nodes and **kill a node mid-job**. |

The best publishing slot the engine finds goes straight back into the product: the schedule form offers it as a one-tap suggestion (for example "Best time for your audience: Sat 21:00, 4.2× your average views").

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js UI<br/>dashboard · products · videos · schedule · analytics · engine"]
  end
  subgraph Server["Next.js server (App Router)"]
    SA["Server actions + API routes<br/>Auth.js · zod validation"]
  end
  DB[("PostgreSQL<br/>Prisma")]
  R2[("Cloudflare R2<br/>images · videos · thumbnails")]
  G["Google OAuth 2.0"]
  YT["YouTube Data API v3"]
  subgraph Worker["Background worker (Node)"]
    PUB["Publisher<br/>claim due posts → stream → upload"]
    STATS["Stats refresher<br/>hourly videos.list"]
    ENG["ShelfCast Engine<br/>MapReduce coordinator"]
  end
  UI -- "presigned PUT (direct upload)" --> R2
  UI --> SA --> DB
  SA -- "connect channel" --> G
  G -- "tokens (AES-256-GCM)" --> DB
  PUB -- "SKIP LOCKED claim" --> DB
  R2 -- "video stream" --> PUB
  PUB -- "videos.insert · thumbnails.set" --> YT
  STATS -- statistics --> YT
  STATS --> DB
  DB -- "VideoStats deltas (live ingest)" --> ENG
  ENG -- "DailyStat · TagStat · HourStat" --> DB
```

**A post's lifecycle:** `DRAFT → SCHEDULED → PENDING → UPLOADING → PUBLISHED`. On an error it goes back to `SCHEDULED` with a backoff of 2 then 4 minutes, and after 3 attempts (or straight away for errors a retry can't fix, such as a revoked token) it becomes `FAILED`. A post left mid-upload by a crashed worker is recovered on the next start.

## The ShelfCast Engine (Big Data module)

YouTube gives one number per video. The question a seller actually has is about patterns: *which tags pull views? what time should I post?* Answering that means aggregating every stats event for every shop, so the engine is built the way Hadoop does it, scaled down to run on one machine:

```mermaid
flowchart LR
  subgraph DFS["ShelfDFS: 8 disks, 16 MB blocks, replication ×2"]
    B1["blk_0 · disk 0,1"]
    B2["blk_1 · disk 1,2"]
    B3["blk_… · disk d, d+1"]
  end
  NN[["NameNode<br/>block → replicas<br/>+ ingest checksums"]]
  C{{"Coordinator<br/>heartbeats · scheduling<br/>re-execution"}}
  subgraph Nodes["N compute nodes (worker threads)"]
    M1["map + combine<br/>node-0"]
    M2["map + combine<br/>node-1"]
    M3["map + combine<br/>node-…"]
  end
  subgraph Reduce["R = N reducers"]
    R1["reduce p0"]
    R2["reduce p1"]
    R3["reduce p…"]
  end
  OUT[("DailyStat · TagStat · HourStat")]
  NN --> C
  C -- "data-local task" --> M1 & M2 & M3
  B1 --> M1
  B2 --> M2
  B3 --> M3
  M1 & M2 & M3 -- "shuffle: hash(key) mod R" --> R1 & R2 & R3
  R1 & R2 & R3 -- "commit + verify" --> OUT
```

- **Storage.** Events are written as CSV into 16 MB **blocks**. Every block is written through a pipeline to **2 disks** (the replication factor can be set). A `namenode.json` records where each block lives, along with a checksum of its totals (views, likes, comments, publishes).
- **Cluster.** A job runs on **N nodes**, each a `worker_thread` on its own CPU core. Node *k* mounts disk *d* when *d mod N = k*, so the two replicas of a block always sit on different nodes.
- **Map.** There is one task per block, sent first to a node that already holds a replica (**data locality**). If no such node is free, another node reads the block remotely. The map emits three keyed outputs in one pass, and an in-memory **combiner** sums them before they are written out:
  - `D|seller|product|day`: views per product per day
  - `T|seller|tag`: views and video count per tag
  - `H|seller|weekday|hour`: views per video by publish slot
- **Shuffle and reduce.** Map output is partitioned with FNV-1a `hash(key) mod R` on each node's scratch disk. Reducer *p* fetches partition *p* from every map output and sums the vectors.
- **Fault tolerance.**
  - Nodes send heartbeats. A node that stays silent for 2.5 s is declared **dead**, and its disks stop serving reads at once.
  - The task it was running goes back to the queue. Map tasks it had already finished are **re-executed**, because their output lived on its scratch disk.
  - Re-runs go to live nodes that hold the other replica. With replication ×1 the job fails with `block lost`, which is exactly what replication exists to prevent.
- **Verification.** After every job, the summed output is checked against the ingest checksums from the NameNode. The console shows `views: 46,277,904 = 46,277,904` and so on.
- **Live data.** Before each run, new `VideoStats` snapshots from the app are turned into deltas and appended to the store as new blocks, so real published videos flow into the same pipeline as the generated history.

**Demo with a killed node.** Open **Engine**, pick 4 nodes and run the job. While it's mapping, press **Kill node** on node-2. The console shows node-2 stop responding and then be declared dead, its tasks re-run from replicas, and the job finish with the same verified output. The same thing from the command line is `make engine-fail`.

### Speedup

The same job over the same data on 1, 2, 4 and 8 nodes (`make bench`):

<!-- bench:start -->
Dataset: **5,000,167 events** (411 MB, 28 blocks of 16 MB, replication ×2) · machine: Intel(R) Core(TM) i5-7300U CPU @ 2.60GHz, 4 logical cores (2 physical on this CPU), 15 GB RAM · best of 3 runs · measured 2026-11-27

| Nodes | Wall time | Throughput | Speedup | Output verified |
|---:|---:|---:|---:|:---:|
| 1 | 20.24 s | 246,995 events/s | ×1.00 | ✅ |
| 2 | 13.14 s | 380,443 events/s | ×1.54 | ✅ |
| 4 | 12.60 s | 396,933 events/s | ×1.61 | ✅ |
| 8 | 13.03 s | 383,743 events/s | ×1.55 | ✅ |
<!-- bench:end -->

Read this table with the hardware in mind: the benchmark laptop's i5-7300U has **2 physical cores** (4 hyper-threads). The ceiling is therefore about ×2, and 4 or 8 nodes mostly share those two cores. With 8 nodes, coordination and shuffle overhead outweigh the extra threads. A real cluster scales by adding *machines*, each with its own cores and disks. Every row, including 8 nodes, produces output that matches the ingest checksums exactly.

## Tech stack

**Next.js 15** (App Router, server actions) · **TypeScript** · **Tailwind CSS 4** · **Auth.js v5** · **Prisma + PostgreSQL** · **googleapis** (YouTube Data API v3, OAuth 2.0) · **AWS SDK v3 → Cloudflare R2** · **Recharts** · Node **worker_threads** for the engine · **Vitest** and **Playwright** for tests.

## Run it locally

Requirements: [conda](https://github.com/conda-forge/miniforge) (it provides Node 22 and PostgreSQL 16, so nothing is installed system-wide).

```bash
make setup         # conda env "shelfcast", npm install, local Postgres on :5433, schema
make seed          # demo seller: demo@shelfcast.app / demo1234 (products, videos, posts in every state)
make engine-seed   # 5,000,000 synthetic stats events into ShelfDFS (≈800 MB with replicas)
make engine        # run the MapReduce job once, which fills the insight tables
make app           # web on http://localhost:3000 + background worker
```

Other targets: `make engine-fail` (crash node-2 mid-job) · `make bench` (speedup table → this README) · `make test` · `make lint` · `make build`.

**Offline / demo mode.** With `STORAGE_DRIVER=local` and `MOCK_YOUTUBE=1` in `.env`, everything runs without any cloud account. Files go to `./uploads` through the same presigned-URL contract, and "Connect with Google" creates a simulated channel. In that mode uploads really stream the file from storage, but the YouTube call is replaced by a fake one, and the UI labels it **Demo mode**.

### Connecting real services

1. **Cloudflare R2**: create a bucket and an R2 API token (Object Read & Write). Add a CORS rule allowing `PUT, GET` from `http://localhost:3000` with header `Content-Type`. Fill in `R2_*` and set `STORAGE_DRIVER=r2`.
2. **Google Cloud**:
   - Create a project and enable **YouTube Data API v3**.
   - On the OAuth consent screen, choose External / Testing and add your Gmail as a test user.
   - Create an OAuth client of type *Web application* with redirect URI `http://localhost:3000/api/youtube/callback`.
   - Fill in `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` and set `MOCK_YOUTUBE=0`.
3. Restart `make app`, then go to **Settings → Connect with Google**.

YouTube platform rules worth knowing:
- Videos uploaded through an **unverified API project are locked to private** until the project passes Google's audit.
- **Custom thumbnails** need a phone-verified channel. ShelfCast logs a skipped thumbnail instead of failing the post.
- The default quota is **10,000 units a day**, and one upload costs about 1,600, so that's roughly 6 uploads a day.

## Tests

```bash
make test   # vitest: 14 tests
```

- The MapReduce map/combine/reduce is associative: a split run gives the same result as a single pass. The partitioner is deterministic.
- **Engine integration:**
  - 1 node and 4 nodes give identical, verified output.
  - A node crash with replication ×2 gives the same output.
  - Replication ×1 plus a crash fails with "block lost".
- Token encryption round-trips and rejects tampered data. The description template and title limits hold. Best-slot dates are computed correctly across timezones and week rollover.

`node scripts/e2e.mjs` runs the whole product in Chrome:
1. Register and connect a channel.
2. Create a product with photos and upload a video.
3. Schedule it with **Publish now**; the post auto-publishes.
4. Tour the demo account.
5. Run an engine job and kill a node from the dashboard; the output is still verified.

## Project layout

```
src/app/            pages (landing, auth, /app/*) and API routes (storage, uploads, youtube, engine)
src/lib/            db, storage (R2/local), youtube, crypto, templates, insights
worker/index.ts     publisher · stats refresher · engine job runner · nightly job
engine/             dfs.ts · coordinator.ts · node.ts · jobs.ts · seed.ts · runner.ts · bench.ts · cli.ts
prisma/schema.prisma
scripts/            demo seed, demo media generator, README stats, e2e test
tests/              vitest
```

## Future work

- YouTube Shorts presets (9:16 checks and a `#shorts` tag) and multi-channel posting for one video.
- Running the engine nodes as separate containers or machines, and storing blocks in R2 instead of on local disk.
- Comment replies and a weekly email summary of the engine insights.
