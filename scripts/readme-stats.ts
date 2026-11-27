/** Rewrites the <!-- bench:start --> … <!-- bench:end --> block in README.md from engine/bench/results.json. */
import { readFileSync, writeFileSync } from "node:fs";

const r = JSON.parse(readFileSync("engine/bench/results.json", "utf8"));
const rows = r.rows as { nodes: number; seconds: number; records: number; bytes: number; recordsPerSec: number; speedup: number; verified: boolean }[];
const mb = (rows[0].bytes / 1048576).toFixed(0);
const table = [
  `Dataset: **${rows[0].records.toLocaleString("en-US")} events** (${mb} MB, ${r.blocks} blocks of ${r.blockMB} MB, replication ×${r.replication}) · machine: ${r.cpu}, ${r.cores} logical cores (2 physical on this CPU), ${r.memGB} GB RAM · best of ${r.runsPerSize} runs · measured ${r.measuredAt.slice(0, 10)}`,
  "",
  "| Nodes | Wall time | Throughput | Speedup | Output verified |",
  "|---:|---:|---:|---:|:---:|",
  ...rows.map((x) => `| ${x.nodes} | ${x.seconds.toFixed(2)} s | ${Math.round(x.recordsPerSec).toLocaleString("en-US")} events/s | ×${x.speedup.toFixed(2)} | ${x.verified ? "✅" : "❌"} |`),
].join("\n");
const readme = readFileSync("README.md", "utf8");
const out = readme.replace(/<!-- bench:start -->[\s\S]*?<!-- bench:end -->/, `<!-- bench:start -->\n${table}\n<!-- bench:end -->`);
writeFileSync("README.md", out);
console.log(out === readme ? "README bench block unchanged" : "README bench block updated");
