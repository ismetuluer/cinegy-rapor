export interface ChannelConfig {
  id: number;
  name: string;
  pattern: string;
  desc_text: string;
  active: boolean;
  color: string;
  logo_data: string;
}

export interface CameraEntry {
  code: string;
  label: string;
  clip_count: number;
  auto_detected: boolean;
  excluded: boolean;
}

export interface PersonGroup {
  id: number;
  name: string;
  color: string;
  members: string[];
}

export interface GroupSuggestion {
  group_name: string;
  color: string;
  reason: string;
  members: string[];
}

export interface ArchivePack {
  id: number;
  name: string;
  file_count: number;
  clip_count: number;
  imported_at: string;
  active: boolean;
}

export interface DashboardWidget {
  id: string;
  kind: 'area' | 'bar' | 'heatmap' | 'donut' | 'top5';
  title: string;
  span: 'wide' | 'half' | 'narrow';
}

export interface ReportColumnsConfig {
  summary_location: boolean;
  summary_groups: boolean;
  detail_date: boolean;
  detail_channel: boolean;
  detail_presenter: boolean;
  detail_program: boolean;
  detail_person: boolean;
  detail_role: boolean;
  detail_location: boolean;
  detail_snippet: boolean;
  detail_clip_time: boolean;
  detail_clip_duration: boolean;
}

export interface AppSettings {
  hide_field_feeds: boolean;
  include_detail_sheet: boolean;
  merge_consecutive_sessions: boolean;
  session_gap_minutes: number;
  default_year: string;
  theme: string;
  db_path: string;
  visible_summary_cards: string[];
  dashboard_widgets: DashboardWidget[];
  report_columns: ReportColumnsConfig;
  auto_check_updates: boolean;
  search_droplets: string[];
}

export interface UpdateInfo {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  release_url: string;
  release_notes: string;
  asset_url: string;
  asset_name: string;
  asset_size: number;
  sha256_url: string | null;
  can_self_update: boolean;
}

export interface UpdateProgress {
  stage: 'downloading' | 'verifying' | 'installing';
  percent: number;
  downloaded_mb: number;
  total_mb: number;
}

export interface StartupUpdateStatus {
  current_version: string;
  just_installed_version: string | null;
  release_url: string;
  failed_reason: string | null;
}

export interface ImportResult {
  archive_id: number;
  archive_name: string;
  files_processed: number;
  clips_added: number;
  clips_skipped_duplicate: number;
  appearances_added: number;
  cameras_detected: number;
}

export interface BulkPhotoResult {
  matched: number;
  total_files: number;
}

export interface CategoryCount {
  id: string;
  label: string;
  count: number;
}

export interface PersonSummary {
  name: string;
  role: string;
  top_location: string;
  counts: number[];
  total: number;
  groups: string[];
  photo_data: string;
}

export interface ProgramSummary {
  presenter: string;
  program_name: string;
  broadcasts: number;
  live_count: number;
  guest_count: number;
  total_minutes: number;
  avg_minutes: number;
}

export interface DashboardQuery {
  category: string;
  channels: string[];
  year: string;
  group_id: number | null;
  search: string;
  hide_field_feeds: boolean;
  merge_consecutive_sessions: boolean;
}

export interface DashboardResponse {
  category_counts: CategoryCount[];
  monthly_totals: number[];
  grand_total: number;
  people: PersonSummary[];
  programs: ProgramSummary[];
  available_years: string[];
  total_clips_in_db: number;
  active_archives: number;
}

export interface ClipRecord {
  id: number;
  date_str: string;
  start_time: string;
  duration_min: number;
  channel: string;
  turu: string;
  presenter: string;
  program_name: string;
  person_name: string;
  role: string;
  location: string;
  snippet: string;
  camera_code: string;
  clip_name: string;
}

export interface PersonDetailResponse {
  name: string;
  role: string;
  top_location: string;
  counts: number[];
  total: number;
  clips: ClipRecord[];
  photo_data: string;
}

export interface DatabaseQuery {
  search: string;
  channel: string;
  year: string;
  limit: number;
}

export interface ExportRequest {
  output_path: string;
  format: 'xlsx' | 'docx';
  report_title: string;
  query: DashboardQuery;
  person_filter: string | null;
  include_detail: boolean;
  include_programs: boolean;
  columns: ReportColumnsConfig;
}
