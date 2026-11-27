# ShelfCast: what's left for you

Everything is committed locally on `main`. **Nothing has been pushed.** The GitHub repo `Ozman1451/shelfcast` already exists (private, empty) and is set as `origin`.

## 1. Push (once, when you're happy)

```bash
cd ~/projects/shelfcast
git push -u origin main
```

## 2. Put the launch video in the README

GitHub plays an uploaded attachment inline but not a committed mp4, so:

1. Open the repo on github.com and edit `README.md` (pencil icon).
2. Drag `docs/media/brag.mp4` into the editor at the line `_Video coming soon (docs/media/brag.mp4)._`. GitHub uploads it and inserts a `https://github.com/user-attachments/assets/...` link.
3. Delete the placeholder line and keep the link between `<!-- brag:start -->` and `<!-- brag:end -->`. Commit.
4. Run `git pull` locally.

(`docs/media/brag.mp4` and `docs/media/brag.jpg` are in the repo. The share text is in `brag-output/share-copy.txt`.)

## 3. Connect the real services (the app runs in demo mode until you do)

Your `.env` currently has `STORAGE_DRIVER="local"` and `MOCK_YOUTUBE="1"`.

**Cloudflare R2 (free tier)**
1. Cloudflare dashboard → R2 → Create bucket `shelfcast`.
2. R2 → Manage API tokens → Create token (Object Read & Write, this bucket). Copy the Access Key ID, the Secret and your Account ID.
3. Bucket → Settings → CORS policy:
   ```json
   [{ "AllowedOrigins": ["http://localhost:3000"], "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
   ```
4. In `.env`: `STORAGE_DRIVER="r2"` and fill in `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

**Google Cloud / YouTube**
1. console.cloud.google.com → New project → APIs & Services → Library → enable **YouTube Data API v3**.
2. OAuth consent screen: External, Testing. Add your own Gmail under **Test users**.
3. Credentials → Create OAuth client ID → *Web application*. Authorized redirect URI: `http://localhost:3000/api/youtube/callback`.
4. In `.env`: fill in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and set `MOCK_YOUTUBE="0"`.
5. Restart with `make app`, then go to Settings → **Connect with Google** and schedule a short video 2 minutes ahead.

YouTube limits to expect (also listed in the README):
- Uploads from an unaudited API project end up **private**.
- Custom thumbnails need a phone-verified channel.
- About 6 uploads a day on the default quota.

Re-seeding after switching to R2: `make seed` uploads the demo media to whichever storage driver is active.

## 4. Look at it

```bash
cd ~/projects/shelfcast
make app        # http://localhost:3000 · demo login: demo@shelfcast.app / demo1234
```

- The Engine page has **Run MapReduce job** and **Kill node**.
- `make engine-fail` runs the same fault-tolerance demo from the terminal.
- `make bench` re-measures the speedup table. Run it with nothing else running for stable numbers.

## 5. Optional

- Make the repo public: `gh repo edit Ozman1451/shelfcast --visibility public --accept-visibility-change-consequences`
- Disk: `engine-data/` holds about 820 MB of replicated blocks (gitignored). `rm -rf engine-data` frees it, and `make engine-seed && make engine` rebuilds it.
