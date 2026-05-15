import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { getDb, PHOTOS_DIR } from '../db.js';
import type { Photo } from '../types.js';

export const attachPhotoSchema = z.object({
  project_id: z.number().int().positive(),
  work_session_id: z.number().int().positive().optional(),
  file_path: z.string().min(1, 'File path is required'),
  description: z.string().optional(),
});

export const listPhotosSchema = z.object({
  project_id: z.number().int().positive(),
});

export function attachPhoto(input: z.infer<typeof attachPhotoSchema>): Photo {
  const db = getDb();

  const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(input.project_id);
  if (!project) {
    throw new Error(`Project with id ${input.project_id} not found`);
  }

  if (input.work_session_id !== undefined) {
    const session = db.prepare('SELECT id FROM work_sessions WHERE id = ?').get(input.work_session_id);
    if (!session) {
      throw new Error(`Work session with id ${input.work_session_id} not found`);
    }
  }

  // Determine if file_path is a base64 string or a file system path
  let storedPath = input.file_path;

  if (input.file_path.startsWith('data:') || isBase64(input.file_path)) {
    // Store base64 as a file in the photos directory
    const ext = getBase64Extension(input.file_path) || 'jpg';
    const timestamp = Date.now();
    const fileName = `photo_${input.project_id}_${timestamp}.${ext}`;
    const destPath = path.join(PHOTOS_DIR, fileName);

    const base64Data = input.file_path.includes(',')
      ? input.file_path.split(',')[1]
      : input.file_path;

    fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));
    storedPath = destPath;
  } else {
    // It's a file path - verify it exists
    if (!fs.existsSync(input.file_path)) {
      throw new Error(`File not found: ${input.file_path}`);
    }

    // Copy to photos directory for persistence
    const ext = path.extname(input.file_path) || '.jpg';
    const timestamp = Date.now();
    const fileName = `photo_${input.project_id}_${timestamp}${ext}`;
    const destPath = path.join(PHOTOS_DIR, fileName);
    fs.copyFileSync(input.file_path, destPath);
    storedPath = destPath;
  }

  const stmt = db.prepare(`
    INSERT INTO photos (project_id, work_session_id, file_path, description)
    VALUES (?, ?, ?, ?)
  `);
  const result = stmt.run(
    input.project_id,
    input.work_session_id ?? null,
    storedPath,
    input.description ?? null
  );

  return db.prepare('SELECT * FROM photos WHERE id = ?').get(result.lastInsertRowid) as Photo;
}

export function listPhotos(project_id: number): Photo[] {
  const db = getDb();
  return db.prepare(
    'SELECT * FROM photos WHERE project_id = ? ORDER BY created_at DESC'
  ).all(project_id) as Photo[];
}

function isBase64(str: string): boolean {
  if (str.length < 100) return false;
  try {
    return Buffer.from(str, 'base64').toString('base64') === str;
  } catch {
    return false;
  }
}

function getBase64Extension(dataUrl: string): string | null {
  const match = dataUrl.match(/^data:image\/(\w+);base64,/);
  return match ? match[1] : null;
}
