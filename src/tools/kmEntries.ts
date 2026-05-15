import { z } from 'zod';
import { getDb } from '../db.js';
import type { KmEntry } from '../types.js';

export const addKmEntrySchema = z.object({
  project_id: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  km: z.number().positive('Kilometers must be positive'),
  rate_per_km_eur: z.number().positive('Rate per km must be positive'),
  description: z.string().optional(),
});

export const listKmEntriesSchema = z.object({
  project_id: z.number().int().positive().optional(),
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const deleteKmEntrySchema = z.object({
  id: z.number().int().positive(),
});

export function addKmEntry(input: z.infer<typeof addKmEntrySchema>): KmEntry {
  const db = getDb();

  const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(input.project_id);
  if (!project) {
    throw new Error(`Project with id ${input.project_id} not found`);
  }

  const total_eur = Math.round(input.km * input.rate_per_km_eur * 100) / 100;

  const stmt = db.prepare(`
    INSERT INTO km_entries (project_id, date, km, rate_per_km_eur, total_eur, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    input.project_id,
    input.date,
    input.km,
    input.rate_per_km_eur,
    total_eur,
    input.description ?? null
  );

  return db.prepare('SELECT * FROM km_entries WHERE id = ?').get(result.lastInsertRowid) as KmEntry;
}

export function listKmEntries(input: z.infer<typeof listKmEntriesSchema>): KmEntry[] {
  const db = getDb();

  let query = 'SELECT * FROM km_entries WHERE 1=1';
  const params: (string | number)[] = [];

  if (input.project_id !== undefined) {
    query += ' AND project_id = ?';
    params.push(input.project_id);
  }
  if (input.date_from) {
    query += ' AND date >= ?';
    params.push(input.date_from);
  }
  if (input.date_to) {
    query += ' AND date <= ?';
    params.push(input.date_to);
  }

  query += ' ORDER BY date DESC';
  return db.prepare(query).all(...params) as KmEntry[];
}

export function deleteKmEntry(id: number): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM km_entries WHERE id = ?').run(id);
  return result.changes > 0;
}
