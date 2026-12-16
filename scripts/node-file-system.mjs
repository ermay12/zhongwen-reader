/**
 * The few pieces of `expo-file-system` that lib/generateAudio.ts uses, on top of
 * Node's fs, so narrate-stories.mjs can run the app's own generator. Files land
 * in a temporary folder.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const Paths = { document: fs.mkdtempSync(path.join(os.tmpdir(), 'narration-')) };

const toPath = (p) => (typeof p === 'string' ? p : p.path);

export class Directory {
  constructor(...parts) {
    this.path = path.join(...parts.map(toPath));
  }
  get exists() {
    return fs.existsSync(this.path);
  }
  create() {
    fs.mkdirSync(this.path, { recursive: true });
  }
}

export class File {
  constructor(...parts) {
    this.path = path.join(...parts.map(toPath));
  }
  get exists() {
    return fs.existsSync(this.path);
  }
  get size() {
    return fs.statSync(this.path).size;
  }
  get uri() {
    return pathToFileURL(this.path).href;
  }
  create() {
    fs.writeFileSync(this.path, '', { flag: 'wx' });
  }
  delete() {
    fs.rmSync(this.path);
  }
  move(destination) {
    fs.renameSync(this.path, destination.path);
    this.path = destination.path;
  }
  open() {
    const fd = fs.openSync(this.path, 'r+');
    return {
      offset: 0,
      readBytes(length) {
        const buffer = Buffer.alloc(length);
        const read = fs.readSync(fd, buffer, 0, length, this.offset);
        this.offset += read;
        return new Uint8Array(buffer.subarray(0, read));
      },
      writeBytes(bytes) {
        this.offset += fs.writeSync(fd, bytes, 0, bytes.length, this.offset);
      },
      close() {
        fs.closeSync(fd);
      },
    };
  }
}
