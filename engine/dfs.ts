/**
 * ShelfDFS: a tiny HDFS-style distributed file system simulated on local disk.
 *
 *  engine-data/
 *    namenode.json            ← metadata: every block, its replicas, record counts, checksums
 *    disk-0 … disk-7/blocks/  ← 8 "data disks"; blocks are replicated across consecutive disks
 *
 * A job runs on N compute nodes; node k mounts every disk d where d % N === k,
 * so replicas of one block always land on different nodes (for N ≥ 2).
 */
import { promises as fs, createWriteStream, type WriteStream } from "node:fs";
import path from "node:path";

export const DISKS = 8;
export const ROOT = path.resolve(process.env.ENGINE_DATA_DIR ?? path.join(process.cwd(), "engine-data"));
export const NAMENODE = path.join(ROOT, "namenode.json");

export interface BlockMeta {
  id: number;
  file: string; // file name inside disk-X/blocks
  records: number;
  bytes: number;
  replicas: number[]; // disk ids
  /** checksum written at ingest time: sum of views/likes/comments/publish events in this block */
  totals: [number, number, number, number];
  source: "synthetic" | "live";
}

export interface NameNode {
  version: 1;
  disks: number;
  replication: number;
  blockBytes: number;
  blocks: BlockMeta[];
  createdAt: string;
  lastLiveIngestAt: string | null;
}

export const diskDir = (d: number) => path.join(ROOT, `disk-${d}`);
export const blockPath = (disk: number, file: string) => path.join(diskDir(disk), "blocks", file);
export const nodeOfDisk = (disk: number, nodes: number) => disk % nodes;
export const disksOfNode = (node: number, nodes: number) => [...Array(DISKS).keys()].filter((d) => d % nodes === node);

export async function readNameNode(): Promise<NameNode | null> {
  try {
    return JSON.parse(await fs.readFile(NAMENODE, "utf8"));
  } catch {
    return null;
  }
}

export async function writeNameNode(nn: NameNode) {
  await fs.mkdir(ROOT, { recursive: true });
  const tmp = NAMENODE + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(nn, null, 1));
  await fs.rename(tmp, NAMENODE);
}

export async function format(replication: number, blockBytes: number): Promise<NameNode> {
  await fs.rm(ROOT, { recursive: true, force: true });
  for (let d = 0; d < DISKS; d++) await fs.mkdir(path.join(diskDir(d), "blocks"), { recursive: true });
  const nn: NameNode = { version: 1, disks: DISKS, replication, blockBytes, blocks: [], createdAt: new Date().toISOString(), lastLiveIngestAt: null };
  await writeNameNode(nn);
  return nn;
}

/**
 * Streaming block writer: lines are appended to the current block on all of its
 * replica disks at once (a write pipeline, like HDFS); a new block starts when
 * the current one reaches blockBytes.
 */
export class BlockWriter {
  private streams: WriteStream[] = [];
  private cur: BlockMeta | null = null;
  private buf: string[] = [];
  private bufBytes = 0;

  constructor(private nn: NameNode, private source: BlockMeta["source"]) {}

  private async open() {
    const id = (this.nn.blocks.at(-1)?.id ?? -1) + 1;
    const primary = id % DISKS;
    const replicas = [...Array(Math.min(this.nn.replication, DISKS)).keys()].map((i) => (primary + i) % DISKS);
    const file = `blk_${String(id).padStart(6, "0")}.csv`;
    this.cur = { id, file, records: 0, bytes: 0, replicas, totals: [0, 0, 0, 0], source: this.source };
    this.nn.blocks.push(this.cur);
    this.streams = replicas.map((d) => createWriteStream(blockPath(d, file)));
  }

  async write(line: string, views: number, likes: number, comments: number, publish: number) {
    if (!this.cur) await this.open();
    const b = this.cur!;
    const len = Buffer.byteLength(line) + 1;
    this.buf.push(line);
    this.bufBytes += len;
    b.records++;
    b.bytes += len;
    b.totals[0] += views; b.totals[1] += likes; b.totals[2] += comments; b.totals[3] += publish;
    if (this.bufBytes > 1 << 20) await this.flush();
    if (b.bytes >= this.nn.blockBytes) await this.closeBlock();
  }

  private async flush() {
    if (!this.buf.length) return;
    const chunk = this.buf.join("\n") + "\n";
    this.buf = [];
    this.bufBytes = 0;
    await Promise.all(this.streams.map((s) => new Promise<void>((res) => (s.write(chunk) ? res() : s.once("drain", () => res())))));
  }

  private async closeBlock() {
    await this.flush();
    await Promise.all(this.streams.map((s) => new Promise<void>((res) => s.end(() => res()))));
    this.streams = [];
    this.cur = null;
  }

  async close() {
    if (this.cur) await this.closeBlock();
    await writeNameNode(this.nn);
  }
}
