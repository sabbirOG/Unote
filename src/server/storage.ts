import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { dataDir } from "@/db";

// Uploads arrive as incoming/<user>/<file> and are kept as <user>/<file> once published; first-page pictures are previews/<note>; daily database copies are backups/<date>.
const KEY = /^((?:incoming\/)?[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z]{2,4}|previews\/[0-9a-f-]{36}\.jpg|backups\/\d{4}-\d{2}-\d{2}\.json\.gz)$/;

export const previewKey = (noteId: string) => `previews/${noteId}.jpg`;

export interface Storage {
  /** Where the browser should PUT the file, which must have exactly `size` bytes. */
  uploadUrl(key: string, contentType: string, size: number): Promise<string>;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  /** Null when there is no such file. Throws when storage cannot answer. */
  size(key: string): Promise<number | null>;
  read(key: string): Promise<Buffer>;
  /** The whole file, or bytes `start` to `end` inclusive. */
  stream(key: string, range?: { start: number; end: number }): Promise<ReadableStream>;
  remove(key: string): Promise<void>;
  /** Files that arrived before `before` and were never published. */
  abandoned(before: Date): Promise<string[]>;
}

function assertKey(key: string) {
  if (!KEY.test(key)) throw new Error("Invalid storage key");
}

const localPath = (key: string) => {
  assertKey(key);
  return path.join(dataDir(), "uploads", ...key.split("/"));
};

const local: Storage = {
  async uploadUrl(key) {
    assertKey(key);
    return `/api/uploads?key=${encodeURIComponent(key)}`;
  },
  async put(key, data) {
    const file = localPath(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  },
  async size(key) {
    return stat(localPath(key)).then((s) => s.size, () => null);
  },
  read: (key) => readFile(localPath(key)),
  async stream(key, range) {
    return Readable.toWeb(createReadStream(localPath(key), range)) as ReadableStream;
  },
  async remove(key) {
    await rm(localPath(key), { force: true });
  },
  async abandoned(before) {
    const root = path.join(dataDir(), "uploads", "incoming");
    const names = (await readdir(root, { recursive: true }).catch(() => [])).map((n) => `incoming/${n.replaceAll("\\", "/")}`).filter((n) => KEY.test(n));
    const old = await Promise.all(names.map(async (n) => (await stat(localPath(n))).mtime < before));
    return names.filter((_, i) => old[i]);
  },
};

function s3(): Storage {
  const Bucket = process.env.S3_BUCKET!;
  const client = new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    requestChecksumCalculation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    },
  });
  const get = async (Key: string, Range?: string) => (await client.send(new GetObjectCommand({ Bucket, Key, Range }))).Body!;
  return {
    async uploadUrl(Key, ContentType, ContentLength) {
      assertKey(Key);
      return getSignedUrl(client, new PutObjectCommand({ Bucket, Key, ContentType, ContentLength }), { expiresIn: 600 });
    },
    async put(Key, Body, ContentType) {
      assertKey(Key);
      await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async size(Key) {
      assertKey(Key);
      return client.send(new HeadObjectCommand({ Bucket, Key })).then((r) => r.ContentLength ?? null, (err: { $metadata?: { httpStatusCode?: number } }) => {
        if (err.$metadata?.httpStatusCode === 404) return null;
        throw err;
      });
    },
    async read(Key) {
      assertKey(Key);
      return Buffer.from(await (await get(Key)).transformToByteArray());
    },
    async stream(Key, range) {
      assertKey(Key);
      return (await get(Key, range && `bytes=${range.start}-${range.end}`)).transformToWebStream();
    },
    async remove(Key) {
      assertKey(Key);
      await client.send(new DeleteObjectCommand({ Bucket, Key }));
    },
    async abandoned(before) {
      const keys: string[] = [];
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix: "incoming/", ContinuationToken }));
        for (const file of page.Contents ?? []) if (file.Key && KEY.test(file.Key) && file.LastModified && file.LastModified < before) keys.push(file.Key);
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken && keys.length < 1000);
      return keys;
    },
  };
}

let instance: Storage | undefined;
export const storage = () => (instance ??= process.env.STORAGE_DRIVER === "s3" ? s3() : local);
