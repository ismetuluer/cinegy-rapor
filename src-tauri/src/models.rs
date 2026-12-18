use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelConfig {
    pub id: i64,
    pub name: String,
    pub pattern: String,
    pub desc_text: String,
    pub active: bool,
    pub color: String,
    pub logo_data: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CameraEntry {
    pub code: String,
    pub label: String,
    pub clip_count: i64,
    pub auto_detected: bool,
    pub excluded: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersonGroup {
    pub id: i64,
    pub name: String,
    pub color: String,
    pub members: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupSuggestion {
    pub group_name: String,
    pub color: String,
    pub reason: String,
    pub members: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArchivePack {
    pub id: i64,
    pub name: String,
    pub file_count: i64,
    pub clip_count: i64,
    pub imported_at: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardWidget {
    pub id: String,
    pub kind: String, // "area" | "bar" | "heatmap" | "donut" | "top5"
    pub title: String,
    pub span: String, // "wide" | "half" | "narrow"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportColumnsConfig {
    pub summary_location: bool,
    pub summary_groups: bool,
    pub detail_date: bool,
    pub detail_channel: bool,
    pub detail_presenter: bool,
    pub detail_program: bool,
    pub detail_person: bool,
    pub detail_role: bool,
    pub detail_location: bool,
    pub detail_snippet: bool,
    pub detail_clip_time: bool,
    pub detail_clip_duration: bool,
}

impl Default for ReportColumnsConfig {
    fn default() -> Self {
        Self {
            summary_location: true,
            summary_groups: true,
            detail_date: true,
            detail_channel: true,
            detail_presenter: true,
            detail_program: true,
            detail_person: true,
            detail_role: true,
            detail_location: true,
            detail_snippet: true,
            detail_clip_time: false,
            detail_clip_duration: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub hide_field_feeds: bool,
    pub include_detail_sheet: bool,
    pub merge_consecutive_sessions: bool,
    pub session_gap_minutes: i64,
    pub default_year: String,
    pub theme: String,
    pub db_path: String,
    pub visible_summary_cards: Vec<String>,
    pub dashboard_widgets: Vec<DashboardWidget>,
    pub report_columns: ReportColumnsConfig,
    pub auto_check_updates: bool,
    pub search_droplets: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportResult {
    pub archive_id: i64,
    pub archive_name: String,
    pub files_processed: usize,
    pub clips_added: usize,
    pub clips_skipped_duplicate: usize,
    pub appearances_added: usize,
    pub cameras_detected: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BulkPhotoResult {
    pub matched: usize,
    pub total_files: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategoryCount {
    pub id: String,
    pub label: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersonSummary {
    pub name: String,
    pub role: String,
    pub top_location: String,
    pub counts: [i64; 12],
    pub total: i64,
    pub groups: Vec<String>,
    pub photo_data: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgramSummary {
    pub presenter: String,
    pub program_name: String,
    pub broadcasts: i64,
    pub live_count: i64,
    pub guest_count: i64,
    pub total_minutes: i64,
    pub avg_minutes: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardQuery {
    pub category: String,
    pub channels: Vec<String>,
    pub year: String,
    pub group_id: Option<i64>,
    pub search: String,
    pub hide_field_feeds: bool,
    pub merge_consecutive_sessions: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardResponse {
    pub category_counts: Vec<CategoryCount>,
    pub monthly_totals: [i64; 12],
    pub grand_total: i64,
    pub people: Vec<PersonSummary>,
    pub programs: Vec<ProgramSummary>,
    pub available_years: Vec<String>,
    pub total_clips_in_db: i64,
    pub active_archives: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipRecord {
    pub id: i64,
    pub date_str: String,
    pub start_time: String,
    pub duration_min: i64,
    pub channel: String,
    pub turu: String,
    pub presenter: String,
    pub program_name: String,
    pub person_name: String,
    pub role: String,
    pub location: String,
    pub snippet: String,
    pub camera_code: String,
    pub clip_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersonDetailResponse {
    pub name: String,
    pub role: String,
    pub top_location: String,
    pub counts: [i64; 12],
    pub total: i64,
    pub clips: Vec<ClipRecord>,
    pub photo_data: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DatabaseQuery {
    pub search: String,
    pub channel: String,
    pub year: String,
    pub limit: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportRequest {
    pub output_path: String,
    pub format: String, // "xlsx" | "docx"
    pub report_title: String,
    pub query: DashboardQuery,
    pub person_filter: Option<String>,
    pub include_detail: bool,
    pub include_programs: bool,
    pub columns: ReportColumnsConfig,
}
