export interface Project {
  id: number;
  name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  created_at: string;
}

export interface WorkSession {
  id: number;
  project_id: number;
  date: string;
  start_time: string;
  end_time: string;
  hours: number;
  hourly_rate_eur: number;
  total_eur: number;
  notes: string | null;
  created_at: string;
}

export interface KmEntry {
  id: number;
  project_id: number;
  date: string;
  km: number;
  rate_per_km_eur: number;
  total_eur: number;
  description: string | null;
  created_at: string;
}

export interface Photo {
  id: number;
  project_id: number;
  work_session_id: number | null;
  file_path: string;
  description: string | null;
  created_at: string;
}

export interface ProjectStats {
  project: Project;
  total_hours: number;
  total_km: number;
  total_work_cost_eur: number;
  total_km_cost_eur: number;
  total_cost_eur: number;
}
