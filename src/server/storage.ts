import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { dataDir } from "@/db";

// Uploads are <user>/<file>; first-page pictures are previews/<note>; daily database copies are backups/<date>.
const KEY = /^([0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z]{2,4}|previews\/[0-9a-f-]{36}\.jpg|backups\/\d{4}-\d{2}-\d{2}\.json\.gz)$/;

export const previewKey = (noteId: string) => `previews/${noteId}.jpg`;

export interface Storage {
  /** Where the browser should PUT the file bytes. */
  uploadUrl(key: string, contentType: string): Promise<string>;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  size(key: string): Promise<number | null>;
  read(key: string): Promise<Buffer>;
  /** The whole file, or bytes `start` to `end` inclusive. */
  stream(key: string, range?: { start: number; end: number }): Promise<ReadableStream>;
  remove(key: string): Promise<void>;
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
    async uploadUrl(Key, ContentType) {
      assertKey(Key);
      return getSignedUrl(client, new PutObjectCommand({ Bucket, Key, ContentType }), { expiresIn: 600 });
    },
    async put(Key, Body, ContentType) {
      assertKey(Key);
      await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async size(Key) {
      assertKey(Key);
      return client.send(new HeadObjectCommand({ Bucket, Key })).then((r) => r.ContentLength ?? null, () => null);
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
  };
}

let instance: Storage | undefined;
export const storage = () => (instance ??= process.env.STORAGE_DRIVER === "s3" ? s3() : local);
