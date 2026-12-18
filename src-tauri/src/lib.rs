pub mod db;
pub mod excel;
pub mod models;
pub mod parser;

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;
use tauri::State;

use crate::models::{
    AppSettings, ArchivePack, CameraEntry, ChannelConfig, ClipRecord, DashboardQuery,
    DashboardResponse, DatabaseQuery, ExportRequest, ImportResult, PersonDetailResponse,
    PersonGroup,
};

pub struct AppState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
}

#[tauri::command]
fn cmd_get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::get_settings(&conn, &state.db_path).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_update_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::update_setting(&conn, &key, &value).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_import_xmls(
    state: State<'_, AppState>,
    paths: Vec<String>,
    archive_name: Option<String>,
) -> Result<ImportResult, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    parser::import_xml_paths(&mut conn, &paths, archive_name)
}

#[tauri::command]
fn cmd_query_dashboard(
    state: State<'_, AppState>,
    query: DashboardQuery,
) -> Result<DashboardResponse, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::query_dashboard(&conn, &query).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_query_person_detail(
    state: State<'_, AppState>,
    person_name: String,
    query: DashboardQuery,
) -> Result<PersonDetailResponse, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::query_person_detail(&conn, &person_name, &query).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_query_database(
    state: State<'_, AppState>,
    query: DatabaseQuery,
) -> Result<Vec<ClipRecord>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::query_database_records(&conn, &query).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_list_channels(state: State<'_, AppState>) -> Result<Vec<ChannelConfig>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::list_channels(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_add_channel(
    state: State<'_, AppState>,
    name: String,
    pattern: String,
    desc_text: String,
) -> Result<ChannelConfig, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::add_channel(&conn, &name, &pattern, &desc_text)
}

#[tauri::command]
fn cmd_toggle_channel(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::toggle_channel(&conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_delete_channel(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::delete_channel(&conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_list_cameras(state: State<'_, AppState>) -> Result<Vec<CameraEntry>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::list_cameras(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_add_camera(
    state: State<'_, AppState>,
    code: String,
    label: String,
) -> Result<CameraEntry, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::add_camera(&conn, &code, &label)
}

#[tauri::command]
fn cmd_update_camera(
    state: State<'_, AppState>,
    code: String,
    label: String,
    excluded: bool,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::update_camera(&conn, &code, &label, excluded).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_delete_camera(state: State<'_, AppState>, code: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::delete_camera(&conn, &code).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_list_groups(state: State<'_, AppState>) -> Result<Vec<PersonGroup>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::list_groups(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_create_group(
    state: State<'_, AppState>,
    name: String,
    color: String,
) -> Result<PersonGroup, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::create_group(&conn, &name, &color)
}

#[tauri::command]
fn cmd_delete_group(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::delete_group(&conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_toggle_group_member(
    state: State<'_, AppState>,
    group_id: i64,
    person_name: String,
) -> Result<bool, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::toggle_group_member(&conn, group_id, &person_name).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_list_known_people(state: State<'_, AppState>) -> Result<Vec<(String, String, i64)>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::list_all_known_people(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_list_archives(state: State<'_, AppState>) -> Result<Vec<ArchivePack>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::list_archives(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_toggle_archive(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::toggle_archive(&conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_delete_archive(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::delete_archive(&conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_export_excel(state: State<'_, AppState>, req: ExportRequest) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    excel::export_excel(&conn, &req)
}

#[tauri::command]
fn cmd_backup_database(state: State<'_, AppState>, dest_path: String) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    fs::copy(&state.db_path, &dest_path).map_err(|e| format!("Yedek oluşturulamadı: {}", e))?;
    Ok(dest_path)
}

#[tauri::command]
fn cmd_restore_database(state: State<'_, AppState>, src_path: String) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    let test = Connection::open(&src_path).map_err(|e| format!("Geçersiz yedek dosyası: {}", e))?;
    let _: i64 = test
        .query_row("SELECT COUNT(*) FROM clips", [], |r| r.get(0))
        .map_err(|_| "Seçilen dosya geçerli bir Cinegy Rapor veritabanı değil".to_string())?;
    drop(test);
    // Replace active database
    let tmp_conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
    let old = std::mem::replace(&mut *conn, tmp_conn);
    drop(old);
    fs::copy(&src_path, &state.db_path).map_err(|e| format!("Yedek geri yüklenemedi: {}", e))?;
    *conn = db::init_db(&state.db_path).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db_path = db::default_db_path();
    let conn = db::init_db(&db_path).expect("Veritabanı başlatılamadı");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            conn: Mutex::new(conn),
            db_path,
        })
        .invoke_handler(tauri::generate_handler![
            cmd_get_settings,
            cmd_update_setting,
            cmd_import_xmls,
            cmd_query_dashboard,
            cmd_query_person_detail,
            cmd_query_database,
            cmd_list_channels,
            cmd_add_channel,
            cmd_toggle_channel,
            cmd_delete_channel,
            cmd_list_cameras,
            cmd_add_camera,
            cmd_update_camera,
            cmd_delete_camera,
            cmd_list_groups,
            cmd_create_group,
            cmd_delete_group,
            cmd_toggle_group_member,
            cmd_list_known_people,
            cmd_list_archives,
            cmd_toggle_archive,
            cmd_delete_archive,
            cmd_export_excel,
            cmd_backup_database,
            cmd_restore_database,
        ])
        .run(tauri::generate_context!())
        .expect("Uygulama başlatılırken hata oluştu");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn test_parse_real_yurt_xmls() {
        let yurt_dir = Path::new("..").join("..").join("yurt");
        if !yurt_dir.exists() {
            return;
        }
        let tmp = std::env::temp_dir().join("cinegy_test_archive.db");
        let _ = fs::remove_file(&tmp);
        let mut conn = db::init_db(&tmp).unwrap();
        let res = parser::import_xml_paths(
            &mut conn,
            &[yurt_dir.to_string_lossy().to_string()],
            Some("Yurt Test".into()),
        )
        .unwrap();
        println!("Import result: {:?}", res);
        assert!(res.files_processed >= 17);
        assert!(res.clips_added > 2500);
        assert!(res.clips_skipped_duplicate > 1500);
        assert!(res.cameras_detected > 5);

        let dash = db::query_dashboard(
            &conn,
            &DashboardQuery {
                category: "canli".into(),
                channels: vec!["A Haber".into()],
                year: "2026".into(),
                group_id: None,
                search: "".into(),
                hide_field_feeds: true,
            },
        )
        .unwrap();
        println!("Dashboard grand_total={}, people={}, programs={}", dash.grand_total, dash.people.len(), dash.programs.len());
        if let Some(ata) = dash.people.iter().find(|p| p.name.contains("ATA GÜNDÜZ")) {
            println!("ATA GÜNDÜZ KURŞUN deduplicated total: {}, counts: {:?}", ata.total, ata.counts);
        }
        assert!(dash.grand_total > 3000);
        assert!(!dash.programs.is_empty());

        let _ = fs::remove_file(&tmp);
    }
}
