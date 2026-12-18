pub mod db;
pub mod excel;
pub mod models;
pub mod parser;
pub mod updater;

use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;

use rusqlite::Connection;
use tauri::{AppHandle, State};

use crate::models::{
    AppSettings, ArchivePack, BulkPhotoResult, CameraEntry, ChannelConfig, ClipRecord,
    DashboardQuery, DashboardResponse, DatabaseQuery, ExportRequest, GroupSuggestion,
    ImportResult, PersonDetailResponse, PersonGroup,
};
use crate::updater::{StartupUpdateStatus, UpdateInfo};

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
fn cmd_set_channel_logo(
    state: State<'_, AppState>,
    channel_id: i64,
    image_path: String,
) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::set_channel_logo(&conn, channel_id, &image_path)
}

#[tauri::command]
fn cmd_set_person_photo(
    state: State<'_, AppState>,
    person_name: String,
    image_path: String,
) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::set_person_photo(&conn, &person_name, &image_path)
}

#[tauri::command]
fn cmd_import_photo_folder(
    state: State<'_, AppState>,
    folder_path: String,
) -> Result<BulkPhotoResult, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::import_photo_folder(&conn, &folder_path)
}

#[tauri::command]
fn cmd_toggle_channel(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::toggle_channel(&conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_update_channel(
    state: State<'_, AppState>,
    id: i64,
    name: String,
    pattern: String,
    desc_text: String,
) -> Result<ChannelConfig, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::update_channel(&conn, id, &name, &pattern, &desc_text)
}

#[tauri::command]
fn cmd_rename_person(
    state: State<'_, AppState>,
    old_name: String,
    new_name: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::rename_person(&conn, &old_name, &new_name)
}

#[tauri::command]
fn cmd_update_person_location(
    state: State<'_, AppState>,
    person_name: String,
    new_location: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::update_person_location(&conn, &person_name, &new_location)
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
fn cmd_suggest_groups(state: State<'_, AppState>) -> Result<Vec<GroupSuggestion>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::suggest_groups(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_apply_group_suggestion(
    state: State<'_, AppState>,
    group_name: String,
    color: String,
    members: Vec<String>,
) -> Result<PersonGroup, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    db::apply_group_suggestion(&conn, &group_name, &color, &members)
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
fn cmd_export_report(state: State<'_, AppState>, req: ExportRequest) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    excel::export_report(&conn, &req)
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
    let tmp_conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
    let old = std::mem::replace(&mut *conn, tmp_conn);
    drop(old);
    fs::copy(&src_path, &state.db_path).map_err(|e| format!("Yedek geri yüklenemedi: {}", e))?;
    *conn = db::init_db(&state.db_path).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn cmd_check_update() -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(updater::check_for_update)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn cmd_download_and_install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    info: UpdateInfo,
) -> Result<(), String> {
    let db_path = state.db_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        updater::download_and_install(&app, &info, |ver| {
            if let Ok(conn) = db::init_db(&db_path) {
                let _ = db::update_setting(&conn, "pending_update_version", ver);
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn cmd_take_update_status(state: State<'_, AppState>) -> Result<StartupUpdateStatus, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let pending: Option<String> = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = 'pending_update_version'",
            [],
            |r| r.get(0),
        )
        .ok()
        .filter(|s: &String| !s.is_empty());
    if pending.is_some() {
        let _ = db::update_setting(&conn, "pending_update_version", "");
    }
    Ok(updater::take_startup_status(pending))
}

#[tauri::command]
fn cmd_open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/") {
        return Err("Yalnızca GitHub bağlantıları açılabilir".into());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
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
            cmd_set_channel_logo,
            cmd_set_person_photo,
            cmd_import_photo_folder,
            cmd_toggle_channel,
            cmd_update_channel,
            cmd_rename_person,
            cmd_update_person_location,
            cmd_delete_channel,
            cmd_list_cameras,
            cmd_add_camera,
            cmd_update_camera,
            cmd_delete_camera,
            cmd_list_groups,
            cmd_suggest_groups,
            cmd_apply_group_suggestion,
            cmd_create_group,
            cmd_delete_group,
            cmd_toggle_group_member,
            cmd_list_known_people,
            cmd_list_archives,
            cmd_toggle_archive,
            cmd_delete_archive,
            cmd_export_report,
            cmd_backup_database,
            cmd_restore_database,
            cmd_check_update,
            cmd_download_and_install_update,
            cmd_take_update_status,
            cmd_open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("Uygulama başlatılırken hata oluştu");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn test_real_ocak_session_merging_and_suggestions() {
        let ocak = Path::new("..").join("..").join("ahaber-ocak.xml");
        if !ocak.exists() {
            return;
        }
        let tmp = std::env::temp_dir().join("cinegy_v2_ocak_test.db");
        let _ = fs::remove_file(&tmp);
        let mut conn = db::init_db(&tmp).unwrap();
        let res = parser::import_xml_paths(
            &mut conn,
            &[ocak.to_string_lossy().to_string()],
            Some("Ocak Test".into()),
        )
        .unwrap();
        println!("Ocak import: {:?}", res);

        // 1. Check KEMAL OLÇAR merged guest sessions
        let konuk_dash = db::query_dashboard(
            &conn,
            &DashboardQuery {
                category: "konuk".into(),
                channels: vec!["A Haber".into()],
                year: "2026".into(),
                group_id: None,
                search: "".into(),
                hide_field_feeds: true,
                merge_consecutive_sessions: true,
            },
        )
        .unwrap();
        if let Some(kemal) = konuk_dash.people.iter().find(|p| p.name.contains("KEMAL OLÇAR")) {
            println!("KEMAL OLÇAR merged sessions: {}", kemal.total);
            assert!(kemal.total <= 25, "Expected merged guest sessions <= 25, got {}", kemal.total);
        }

        // 2. Check TAHİR İNAN İLE GECE AJANSI merged presenter broadcasts
        let sunucu_dash = db::query_dashboard(
            &conn,
            &DashboardQuery {
                category: "sunucu".into(),
                channels: vec!["A Haber".into()],
                year: "2026".into(),
                group_id: None,
                search: "".into(),
                hide_field_feeds: true,
                merge_consecutive_sessions: true,
            },
        )
        .unwrap();
        if let Some(tahir) = sunucu_dash
            .programs
            .iter()
            .find(|p| p.presenter.contains("TAHİR İNAN") && p.program_name.contains("GECE"))
        {
            println!("TAHİR İNAN GECE AJANSI merged broadcasts: {}", tahir.broadcasts);
            assert!(tahir.broadcasts <= 31, "Expected <= 31 broadcasts in Jan, got {}", tahir.broadcasts);
        }

        // 3. Check smart group suggestions
        let suggestions = db::suggest_groups(&conn).unwrap();
        println!("Smart group suggestions: {:?}", suggestions.iter().map(|s| (&s.group_name, s.members.len())).collect::<Vec<_>>());
        assert!(suggestions.len() >= 3);

        // 4. Test Word (.docx) export
        let docx_path = std::env::temp_dir().join("cinegy_v2_test.docx");
        let _ = fs::remove_file(&docx_path);
        excel::export_report(
            &conn,
            &ExportRequest {
                output_path: docx_path.to_string_lossy().to_string(),
                format: "docx".into(),
                report_title: "A Haber Ocak 2026 Konuk Raporu".into(),
                query: DashboardQuery {
                    category: "konuk".into(),
                    channels: vec!["A Haber".into()],
                    year: "2026".into(),
                    group_id: None,
                    search: "".into(),
                    hide_field_feeds: true,
                    merge_consecutive_sessions: true,
                },
                person_filter: None,
                include_detail: false,
                include_programs: false,
                columns: models::ReportColumnsConfig::default(),
            },
        )
        .unwrap();
        assert!(docx_path.exists());

        let _ = fs::remove_file(&docx_path);
        let _ = fs::remove_file(&tmp);
    }

    #[test]
    fn test_v22_location_cleanup_channel_edit_and_applied_suggestions() {
        assert_eq!(parser::clean_location("SURİYE /"), "SURİYE");
        assert_eq!(parser::clean_location("SURİYE / TABKA"), "SURİYE/TABKA");
        assert_eq!(parser::clean_location("  / İSTANBUL - "), "İSTANBUL");

        let tmp = std::env::temp_dir().join("cinegy_v22_features_test.db");
        let _ = fs::remove_file(&tmp);
        let conn = db::init_db(&tmp).unwrap();

        // Channel rename propagates cleanly (ATV Haber -> ATV)
        let channels = db::list_channels(&conn).unwrap();
        let atv = channels.iter().find(|c| c.name == "ATV Haber").expect("ATV Haber default");
        let updated = db::update_channel(&conn, atv.id, "ATV", "ATV", "ATV yayınları").unwrap();
        assert_eq!(updated.name, "ATV");

        // Insert archive + clip with dirty location & verify cleanup + person editing + suggestion disappearance
        conn.execute(
            "INSERT INTO archives (name, file_count, clip_count, imported_at, active) VALUES ('Test', 1, 1, '2026-01-10', 1)",
            [],
        )
        .unwrap();
        let aid = conn.last_insert_rowid();
        conn.execute(
            "INSERT INTO clips (unique_key, archive_id, clip_name, channel, date_str, year, month, start_time, presenter, program_name)
             VALUES ('u1', ?1, 'A HABER YAYIN KAYDI', 'A Haber', '2026-01-10', 2026, 1, '12:00:00', 'SUNUCU', 'PROGRAM')",
            rusqlite::params![aid],
        )
        .unwrap();
        let cid = conn.last_insert_rowid();
        conn.execute(
            "INSERT INTO appearances (clip_id, person_name, role, location, snippet)
             VALUES (?1, 'TEST MUHABİR', 'Canlı Bağlantı', 'SURİYE /', 'SURİYE /')",
            rusqlite::params![cid],
        )
        .unwrap();

        // Re-initializing cleans dirty locations automatically
        drop(conn);
        let conn = db::init_db(&tmp).unwrap();
        let loc: String = conn
            .query_row("SELECT location FROM appearances WHERE person_name = 'TEST MUHABİR'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(loc, "SURİYE");

        // Suggestions before vs after apply
        let sugs_before = db::suggest_groups(&conn).unwrap();
        assert!(sugs_before.iter().any(|s| s.group_name == "Dış Haber"));
        for s in &sugs_before {
            db::apply_group_suggestion(&conn, &s.group_name, &s.color, &s.members).unwrap();
        }
        let sugs_after = db::suggest_groups(&conn).unwrap();
        assert!(sugs_after.is_empty(), "Applied suggestions should disappear, got {:?}", sugs_after);

        // Person rename & location edit
        db::rename_person(&conn, "TEST MUHABİR", "YENİ MUHABİR").unwrap();
        db::update_person_location(&conn, "YENİ MUHABİR", "ŞAM / ").unwrap();
        let (pname, ploc): (String, String) = conn
            .query_row("SELECT person_name, location FROM appearances LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap();
        assert_eq!(pname, "YENİ MUHABİR");
        assert_eq!(ploc, "ŞAM");

        drop(conn);
        let _ = fs::remove_file(&tmp);
    }
}
