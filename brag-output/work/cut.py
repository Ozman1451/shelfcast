"""raw/<clip>/frames + timeline.json → composition/assets/clips/<scene>.mp4, trimmed to [a, b] and retimed to the scene length."""
import json, subprocess
from pathlib import Path
SCENES = {"schedule": ("sched", 6.32), "publish": ("pub", 6.31), "engine": ("kill", 8.42)}
for clip, (scene, dur) in SCENES.items():
    d = Path("raw") / clip
    tl = json.loads((d / "timeline.json").read_text())
    fr = tl["frames"]
    lines = []
    for i, f in enumerate(fr):
        nxt = fr[i + 1]["t"] if i + 1 < len(fr) else f["t"] + 0.5
        lines += [f"file '{f['f']}'", f"duration {max(nxt - f['t'], 0.001):.4f}"]
    lines.append(f"file '{fr[-1]['f']}'")
    (d / "concat.txt").write_text("\n".join(lines))
    a, b = tl["a"] - fr[0]["t"], tl["b"] - fr[0]["t"]
    k = dur / (b - a)
    out = Path("../composition/assets/clips") / f"{scene}.mp4"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(d / "concat.txt"),
                    "-vf", f"tpad=stop_mode=clone:stop_duration=6,trim=start={a:.3f}:end={b:.3f},setpts={k:.4f}*(PTS-STARTPTS),tpad=stop_mode=clone:stop_duration=3,scale=1920:1080:flags=lanczos,fps=30,format=yuv420p",
                    "-t", f"{dur:.3f}", "-an", "-c:v", "libx264", "-crf", "17", "-movflags", "+faststart", str(out)], check=True)
    print(scene, f"span {b - a:.2f}s → {dur}s (speed ×{1 / k:.2f})")
