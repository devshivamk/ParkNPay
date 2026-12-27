import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError, token } from '../utils/helpers.js';

export const uploadRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');
export const publicDir = path.join(uploadRoot, 'public');
export const privateDir = path.join(uploadRoot, 'private');
[publicDir, privateDir].forEach((d) => fs.mkdirSync(d, { recursive: true }));

// File type is decided by the file's first bytes, never by the client-supplied name or MIME type.
function sniff(buf) {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  if (buf.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  return null;
}

const mem = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 8 } });

export function upload(field, { max = 6, docs = false } = {}) {
  return [mem.array(field, max), (req, res, next) => {
    try {
      const files = (req.files || []).map((f) => {
        const ext = sniff(f.buffer);
        if (!ext || (!docs && ext === 'pdf')) throw new AppError(400, docs ? 'Only JPG, PNG, WEBP or PDF files' : 'Only JPG, PNG or WEBP images');
        return { name: `${token(12)}.${ext}`, buffer: f.buffer };
      });
      if (!files.length) throw new AppError(400, 'Choose at least one file');
      req.saved = files.map((f) => {
        fs.writeFileSync(path.join(docs ? privateDir : publicDir, f.name), f.buffer);
        return docs ? f.name : `/uploads/${f.name}`;
      });
      next();
    } catch (e) { next(e); }
  }];
}
