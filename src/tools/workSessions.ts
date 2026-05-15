import { z } from 'zod';
import { getDb } from '../db.js';
import type { WorkSession } from '../types.js';

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const addWorkSessionSchema = z.object({
  project_id: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  start_time: z.string().regex(TIME_REGEX, 'Start time must be in HH:MM format (24h)'),
  end_time: z.string().regex(TIME_REGEX, 'End time must be in HH:MM format (24h)'),
  hourly_rate_eur: z.number().positive('Hourly rate must be positive'),
  notes: z.string().optional(),
});

export const listWorkSessionsSchema = z.object({
  project_id: z.number().int().positive().optional(),
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const deleteWorkSessionSchema = z.object({
  id: z.number().int().positive(),
});

function calculateHours(startTime: string, endTime: string): number {
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;
  const diffMinutes = endMinutes - startMinutes;
  if (diffMinutes <= 0) {
    throw new Error('End time must be after start time');
  }
  return Math.round((diffMinutes / 60) * 100) / 100;
}

export function addWorkSession(input: z.infer<typeof addWorkSessionSchema>): WorkSession {
  const db = getDb();

  const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(input.project_id);
  if (!project) {
    throw new Error(`Project with id ${input.project_id} not found`);
  }

  const hours = calculateHours(input.start_time, input.end_time);
  const total_eur = Math.round(hours * input.hourly_rate_eur * 100) / 100;

  const stmt = db.prepare(`
    INSERT INTO work_sessions (project_id, date, start_time, end_time, hours, hourly_rate_eur, total_eur, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    input.project_id,
    input.date,
    input.start_time,
    input.end_time,
    hours,
    input.hourly_rate_eur,
    total_eur,
    input.notes ?? null
  );

  return db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(result.lastInsertRowid) as WorkSession;
}

export function listWorkSessions(input: z.infer<typeof listWorkSessionsSchema>): WorkSession[] {
  const db = getDb();

  let query = 'SELECT * FROM work_sessions WHERE 1=1';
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

  query += ' ORDER BY date DESC, start_time DESC';
  return db.prepare(query).all(...params) as WorkSession[];
}

export function deleteWorkSession(id: number): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM work_sessions WHERE id = ?').run(id);
  return result.changes > 0;
}
