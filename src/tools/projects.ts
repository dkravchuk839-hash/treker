import { z } from 'zod';
import { getDb } from '../db.js';
import type { Project, ProjectStats } from '../types.js';

export const createProjectSchema = z.object({
  name: z.string().min(1, 'Project name is required'),
  address: z.string().min(1, 'Address is required'),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

export const getProjectSchema = z.object({
  id: z.number().int().positive(),
});

export function createProject(input: z.infer<typeof createProjectSchema>): Project {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO projects (name, address, lat, lng)
    VALUES (?, ?, ?, ?)
  `);
  const result = stmt.run(
    input.name,
    input.address,
    input.lat ?? null,
    input.lng ?? null
  );
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(result.lastInsertRowid) as Project;
  return project;
}

export function listProjects(): Project[] {
  const db = getDb();
  return db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all() as Project[];
}

export function getProject(id: number): ProjectStats | null {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Project | undefined;

  if (!project) {
    return null;
  }

  const workStats = db.prepare(`
    SELECT
      COALESCE(SUM(hours), 0) as total_hours,
      COALESCE(SUM(total_eur), 0) as total_work_cost_eur
    FROM work_sessions
    WHERE project_id = ?
  `).get(id) as { total_hours: number; total_work_cost_eur: number };

  const kmStats = db.prepare(`
    SELECT
      COALESCE(SUM(km), 0) as total_km,
      COALESCE(SUM(total_eur), 0) as total_km_cost_eur
    FROM km_entries
    WHERE project_id = ?
  `).get(id) as { total_km: number; total_km_cost_eur: number };

  return {
    project,
    total_hours: workStats.total_hours,
    total_km: kmStats.total_km,
    total_work_cost_eur: workStats.total_work_cost_eur,
    total_km_cost_eur: kmStats.total_km_cost_eur,
    total_cost_eur: workStats.total_work_cost_eur + kmStats.total_km_cost_eur,
  };
}
