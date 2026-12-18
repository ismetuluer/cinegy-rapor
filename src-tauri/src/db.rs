use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use base64::Engine;
use regex::Regex;
use rusqlite::{params, Connection, Result as SqlResult};
use walkdir::WalkDir;

use crate::models::{
    AppSettings, ArchivePack, BulkPhotoResult, CameraEntry, CategoryCount, ChannelConfig,
    ClipRecord, DashboardQuery, DashboardResponse, DashboardWidget, DatabaseQuery,
    GroupSuggestion, PersonDetailResponse, PersonGroup, PersonSummary, ProgramSummary,
    ReportColumnsConfig,
};
use crate::parser::{clean_location, compute_abs_minutes};

pub fn app_data_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("CinegyRapor");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn default_db_path() -> PathBuf {
    app_data_dir().join("archive.db")
}

fn default_summary_cards() -> Vec<String> {
    vec![
        "canli".into(),
        "sunucu".into(),
        "konuk".into(),
        "roportaj".into(),
    ]
}

fn default_search_droplets() -> Vec<String> {
    vec!["Kişiler".into(), "Programlar".into(), "Konuklar".into()]
}

fn default_widgets() -> Vec<DashboardWidget> {
    vec![
        DashboardWidget {
            id: "w_main_chart".into(),
            kind: "area".into(),
            title: "Aylık Yayın Akışı".into(),
            span: "wide".into(),
        },
        DashboardWidget {
            id: "w_top5".into(),
            kind: "top5".into(),
            title: "Öne Çıkanlar".into(),
            span: "narrow".into(),
        },
    ]
}

pub fn init_db(path: &Path) -> SqlResult<Connection> {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS archives (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            file_count INTEGER NOT NULL DEFAULT 0,
            clip_count INTEGER NOT NULL DEFAULT 0,
            imported_at TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS clips (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            unique_key TEXT NOT NULL UNIQUE,
            archive_id INTEGER NOT NULL,
            clip_name TEXT NOT NULL,
            channel TEXT NOT NULL,
            turu TEXT NOT NULL DEFAULT '',
            copyright TEXT NOT NULL DEFAULT '',
            date_str TEXT NOT NULL DEFAULT '',
            year INTEGER NOT NULL DEFAULT 0,
            month INTEGER NOT NULL DEFAULT 0,
            start_time TEXT NOT NULL DEFAULT '',
            abs_minutes INTEGER NOT NULL DEFAULT 0,
            duration_sec INTEGER NOT NULL DEFAULT 0,
            presenter TEXT NOT NULL DEFAULT '',
            program_name TEXT NOT NULL DEFAULT '',
            camera_code TEXT NOT NULL DEFAULT '',
            owner TEXT NOT NULL DEFAULT '',
            raw_description TEXT NOT NULL DEFAULT '',
            rundown_text TEXT NOT NULL DEFAULT '',
            FOREIGN KEY (archive_id) REFERENCES archives(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_clips_year_month ON clips(year, month);
        CREATE INDEX IF NOT EXISTS idx_clips_channel ON clips(channel);
        CREATE INDEX IF NOT EXISTS idx_clips_archive ON clips(archive_id);
        CREATE INDEX IF NOT EXISTS idx_clips_camera ON clips(camera_code);

        CREATE TABLE IF NOT EXISTS appearances (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            clip_id INTEGER NOT NULL,
            person_name TEXT NOT NULL,
            role TEXT NOT NULL,
            location TEXT NOT NULL DEFAULT '',
            snippet TEXT NOT NULL DEFAULT '',
            FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_app_clip ON appearances(clip_id);
        CREATE INDEX IF NOT EXISTS idx_app_role ON appearances(role);
        CREATE INDEX IF NOT EXISTS idx_app_person ON appearances(person_name);

        CREATE TABLE IF NOT EXISTS channels (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            pattern TEXT NOT NULL,
            desc_text TEXT NOT NULL DEFAULT '',
            active INTEGER NOT NULL DEFAULT 0,
            color TEXT NOT NULL DEFAULT 'blue',
            logo_data TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS person_photos (
            person_name TEXT PRIMARY KEY,
            photo_data TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS cameras (
            code TEXT PRIMARY KEY,
            label TEXT NOT NULL DEFAULT '',
            auto_detected INTEGER NOT NULL DEFAULT 1,
            excluded INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS person_groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            color TEXT NOT NULL DEFAULT 'indigo'
        );

        CREATE TABLE IF NOT EXISTS person_group_members (
            group_id INTEGER NOT NULL,
            person_name TEXT NOT NULL,
            PRIMARY KEY (group_id, person_name),
            FOREIGN KEY (group_id) REFERENCES person_groups(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        ",
    )?;

    // Safe v1 -> v2 schema migrations (ignore if columns already exist)
    let _ = conn.execute("ALTER TABLE clips ADD COLUMN abs_minutes INTEGER NOT NULL DEFAULT 0", []);
    let _ = conn.execute("ALTER TABLE channels ADD COLUMN logo_data TEXT NOT NULL DEFAULT ''", []);

    // Backfill abs_minutes for clips imported under v1.0.0 & clean dirty locations (e.g. "SURİYE /")
    backfill_abs_minutes(&conn)?;
    cleanup_dirty_locations(&conn)?;
    seed_defaults(&conn)?;
    Ok(conn)
}

fn cleanup_dirty_locations(conn: &Connection) -> SqlResult<()> {
    let mut stmt = conn.prepare(
        "SELECT id, location, snippet FROM appearances WHERE location LIKE '%/' OR location LIKE '/%' OR snippet LIKE '%/'",
    )?;
    let dirty: Vec<(i64, String, String)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .filter_map(|r| r.ok())
        .collect();
    for (id, loc, snip) in dirty {
        let fixed_loc = clean_location(&loc);
        let fixed_snip = snip.trim_matches(|c: char| matches!(c, '/' | '-' | ' ')).to_string();
        let _ = conn.execute(
            "UPDATE appearances SET location = ?1, snippet = ?2 WHERE id = ?3",
            params![fixed_loc, fixed_snip, id],
        );
    }
    Ok(())
}

fn backfill_abs_minutes(conn: &Connection) -> SqlResult<()> {
    let missing: i64 = conn.query_row(
        "SELECT COUNT(*) FROM clips WHERE abs_minutes = 0 AND year > 0",
        [],
        |r| r.get(0),
    )?;
    if missing == 0 {
        return Ok(());
    }
    let time_rx = Regex::new(r"\b(\d{2}:\d{2}:\d{2})\b").unwrap();
    let mut stmt = conn.prepare("SELECT id, date_str, clip_name FROM clips WHERE abs_minutes = 0 AND year > 0")?;
    let rows: Vec<(i64, String, String)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .filter_map(|r| r.ok())
        .collect();
    for (id, date_str, clip_name) in rows {
        let parts: Vec<&str> = date_str.split('.').collect();
        if parts.len() == 3 {
            if let (Ok(d), Ok(m), Ok(y)) = (
                parts[0].parse::<i64>(),
                parts[1].parse::<i64>(),
                parts[2].parse::<i64>(),
            ) {
                let all_times: Vec<String> = time_rx
                    .captures_iter(&clip_name)
                    .filter_map(|c| c.get(1).map(|t| t.as_str().to_string()))
                    .collect();
                let sub = if all_times.len() >= 2 {
                    all_times[1].clone()
                } else {
                    all_times.first().cloned().unwrap_or_default()
                };
                let abs_m = compute_abs_minutes(y, m, d, &sub);
                let _ = conn.execute(
                    "UPDATE clips SET abs_minutes = ?1, start_time = ?2 WHERE id = ?3",
                    params![abs_m, sub, id],
                );
            }
        }
    }
    Ok(())
}

fn seed_defaults(conn: &Connection) -> SqlResult<()> {
    let ch_count: i64 = conn.query_row("SELECT COUNT(*) FROM channels", [], |r| r.get(0))?;
    if ch_count == 0 {
        let defaults = [
            ("A Haber", "A HABER YAYIN", "Ana haber yayın kayıtları", 1, "red"),
            ("A News", "A NEWS", "Uluslararası İngilizce yayınlar", 0, "blue"),
            ("Vav TV", "VAV TV", "Kültür ve söyleşi yayınları", 0, "teal"),
            ("Libero", "LIBERO", "Spor analiz programları", 0, "indigo"),
            ("A Spor", "A SPOR", "Spor bülten ve yayın kayıtları", 0, "amber"),
            ("A Para", "A PARA", "Ekonomi yayın kayıtları", 0, "green"),
            ("ATV Haber", "ATV ANA HABER", "ATV Ana Haber ve özel yayınlar", 0, "blue"),
        ];
        for (name, pattern, desc, active, color) in defaults {
            conn.execute(
                "INSERT OR IGNORE INTO channels (name, pattern, desc_text, active, color, logo_data) VALUES (?1, ?2, ?3, ?4, ?5, '')",
                params![name, pattern, desc, active, color],
            )?;
        }
    }

    let cards_json = serde_json::to_string(&default_summary_cards()).unwrap();
    let widgets_json = serde_json::to_string(&default_widgets()).unwrap();
    let cols_json = serde_json::to_string(&ReportColumnsConfig::default()).unwrap();
    let droplets_json = serde_json::to_string(&default_search_droplets()).unwrap();

    let settings = [
        ("hide_field_feeds", "true"),
        ("include_detail_sheet", "true"),
        ("merge_consecutive_sessions", "true"),
        ("session_gap_minutes", "210"),
        ("default_year", "2026"),
        ("theme", "light"),
        ("auto_check_updates", "true"),
        ("visible_summary_cards", cards_json.as_str()),
        ("dashboard_widgets", widgets_json.as_str()),
        ("report_columns", cols_json.as_str()),
        ("search_droplets", droplets_json.as_str()),
    ];
    for (k, v) in settings {
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value) VALUES (?1, ?2)",
            params![k, v],
        )?;
    }

    Ok(())
}

pub fn get_settings(conn: &Connection, db_path: &Path) -> SqlResult<AppSettings> {
    let mut map = HashMap::new();
    let mut stmt = conn.prepare("SELECT key, value FROM app_settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    for row in rows.flatten() {
        map.insert(row.0, row.1);
    }

    let visible_summary_cards = map
        .get("visible_summary_cards")
        .and_then(|s| serde_json::from_str::<Vec<String>>(s).ok())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(default_summary_cards);

    let dashboard_widgets = map
        .get("dashboard_widgets")
        .and_then(|s| serde_json::from_str::<Vec<DashboardWidget>>(s).ok())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(default_widgets);

    let report_columns = map
        .get("report_columns")
        .and_then(|s| serde_json::from_str::<ReportColumnsConfig>(s).ok())
        .unwrap_or_default();

    let search_droplets = map
        .get("search_droplets")
        .and_then(|s| serde_json::from_str::<Vec<String>>(s).ok())
        .unwrap_or_else(default_search_droplets);

    Ok(AppSettings {
        hide_field_feeds: map.get("hide_field_feeds").map(|v| v == "true").unwrap_or(true),
        include_detail_sheet: map.get("include_detail_sheet").map(|v| v == "true").unwrap_or(true),
        merge_consecutive_sessions: map
            .get("merge_consecutive_sessions")
            .map(|v| v == "true")
            .unwrap_or(true),
        session_gap_minutes: map
            .get("session_gap_minutes")
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(210),
        default_year: map.get("default_year").cloned().unwrap_or_else(|| "2026".to_string()),
        theme: map.get("theme").cloned().unwrap_or_else(|| "light".to_string()),
        db_path: db_path.to_string_lossy().to_string(),
        visible_summary_cards,
        dashboard_widgets,
        report_columns,
        auto_check_updates: map
            .get("auto_check_updates")
            .map(|v| v == "true")
            .unwrap_or(true),
        search_droplets,
    })
}

pub fn update_setting(conn: &Connection, key: &str, value: &str) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

fn read_image_as_data_url(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| format!("Görsel okunamadı: {}", e))?;
    if bytes.len() > 2 * 1024 * 1024 {
        return Err("Görsel boyutu 2 MB'den küçük olmalıdır".into());
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        _ => "image/png",
    };
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:{};base64,{}", mime, b64))
}

pub fn list_channels(conn: &Connection) -> SqlResult<Vec<ChannelConfig>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, pattern, desc_text, active, color, logo_data FROM channels ORDER BY id ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(ChannelConfig {
            id: r.get(0)?,
            name: r.get(1)?,
            pattern: r.get(2)?,
            desc_text: r.get(3)?,
            active: r.get::<_, i64>(4)? != 0,
            color: r.get(5)?,
            logo_data: r.get(6)?,
        })
    })?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn add_channel(conn: &Connection, name: &str, pattern: &str, desc_text: &str) -> Result<ChannelConfig, String> {
    let clean_name = name.trim();
    if clean_name.is_empty() {
        return Err("Kanal adı boş olamaz".into());
    }
    let clean_pattern = if pattern.trim().is_empty() {
        clean_name.to_uppercase()
    } else {
        pattern.trim().to_uppercase()
    };
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM channels WHERE LOWER(name) = LOWER(?1)",
            params![clean_name],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if exists > 0 {
        return Err(format!("{} kanalı zaten mevcut", clean_name));
    }
    conn.execute(
        "INSERT INTO channels (name, pattern, desc_text, active, color, logo_data) VALUES (?1, ?2, ?3, 1, 'blue', '')",
        params![clean_name, clean_pattern, desc_text.trim()],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    Ok(ChannelConfig {
        id,
        name: clean_name.to_string(),
        pattern: clean_pattern,
        desc_text: desc_text.trim().to_string(),
        active: true,
        color: "blue".to_string(),
        logo_data: String::new(),
    })
}

pub fn set_channel_logo(conn: &Connection, channel_id: i64, image_path: &str) -> Result<String, String> {
    let data_url = if image_path.trim().is_empty() {
        String::new()
    } else {
        read_image_as_data_url(Path::new(image_path))?
    };
    conn.execute(
        "UPDATE channels SET logo_data = ?1 WHERE id = ?2",
        params![data_url, channel_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(data_url)
}

pub fn set_person_photo(conn: &Connection, person_name: &str, image_path: &str) -> Result<String, String> {
    let data_url = if image_path.trim().is_empty() {
        String::new()
    } else {
        read_image_as_data_url(Path::new(image_path))?
    };
    if data_url.is_empty() {
        conn.execute(
            "DELETE FROM person_photos WHERE person_name = ?1",
            params![person_name],
        )
        .map_err(|e| e.to_string())?;
    } else {
        conn.execute(
            "INSERT INTO person_photos (person_name, photo_data) VALUES (?1, ?2) ON CONFLICT(person_name) DO UPDATE SET photo_data = excluded.photo_data",
            params![person_name, data_url],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(data_url)
}

fn normalize_tr(s: &str) -> String {
    s.replace('İ', "i")
        .replace('I', "i")
        .replace('ı', "i")
        .replace('Ğ', "g")
        .replace('ğ', "g")
        .replace('Ü', "u")
        .replace('ü', "u")
        .replace('Ş', "s")
        .replace('ş', "s")
        .replace('Ö', "o")
        .replace('ö', "o")
        .replace('Ç', "c")
        .replace('ç', "c")
        .to_lowercase()
        .replace(['_', '-', '.'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn import_photo_folder(conn: &Connection, folder_path: &str) -> Result<BulkPhotoResult, String> {
    let known = list_all_known_people(conn).map_err(|e| e.to_string())?;
    let norm_to_exact: HashMap<String, String> = known
        .into_iter()
        .map(|(name, _, _)| (normalize_tr(&name), name))
        .collect();

    let mut total_files = 0usize;
    let mut matched = 0usize;

    for entry in WalkDir::new(folder_path).max_depth(2).into_iter().flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let ext = entry
            .path()
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        if !matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
            continue;
        }
        total_files += 1;
        let stem = entry.path().file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let norm_stem = normalize_tr(stem);
        if let Some(exact_name) = norm_to_exact.get(&norm_stem) {
            if let Ok(data_url) = read_image_as_data_url(entry.path()) {
                let _ = conn.execute(
                    "INSERT INTO person_photos (person_name, photo_data) VALUES (?1, ?2) ON CONFLICT(person_name) DO UPDATE SET photo_data = excluded.photo_data",
                    params![exact_name, data_url],
                );
                matched += 1;
            }
        }
    }

    Ok(BulkPhotoResult { matched, total_files })
}

fn load_photo_map(conn: &Connection) -> SqlResult<HashMap<String, String>> {
    let mut map = HashMap::new();
    let mut stmt = conn.prepare("SELECT person_name, photo_data FROM person_photos")?;
    for row in stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .flatten()
    {
        map.insert(row.0, row.1);
    }
    Ok(map)
}

pub fn toggle_channel(conn: &Connection, id: i64) -> SqlResult<()> {
    conn.execute(
        "UPDATE channels SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

pub fn update_channel(
    conn: &Connection,
    id: i64,
    name: &str,
    pattern: &str,
    desc_text: &str,
) -> Result<ChannelConfig, String> {
    let clean_name = name.trim();
    if clean_name.is_empty() {
        return Err("Kanal adı boş olamaz".into());
    }
    let clean_pattern = if pattern.trim().is_empty() {
        clean_name.to_uppercase()
    } else {
        pattern.trim().to_uppercase()
    };
    let old_name: String = conn
        .query_row("SELECT name FROM channels WHERE id = ?1", params![id], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    let conflict: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM channels WHERE LOWER(name) = LOWER(?1) AND id != ?2",
            params![clean_name, id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if conflict > 0 {
        return Err(format!("{} adında başka bir kanal zaten var", clean_name));
    }

    conn.execute(
        "UPDATE channels SET name = ?1, pattern = ?2, desc_text = ?3 WHERE id = ?4",
        params![clean_name, clean_pattern, desc_text.trim(), id],
    )
    .map_err(|e| e.to_string())?;

    if old_name != clean_name {
        let _ = conn.execute(
            "UPDATE clips SET channel = ?1 WHERE channel = ?2",
            params![clean_name, old_name],
        );
    }

    let list = list_channels(conn).map_err(|e| e.to_string())?;
    list.into_iter()
        .find(|c| c.id == id)
        .ok_or_else(|| "Kanal güncellenemedi".into())
}

pub fn rename_person(conn: &Connection, old_name: &str, new_name: &str) -> Result<(), String> {
    let clean_new = new_name.trim();
    if clean_new.is_empty() {
        return Err("Kişi adı boş olamaz".into());
    }
    if old_name == clean_new {
        return Ok(());
    }
    conn.execute(
        "UPDATE appearances SET person_name = ?1 WHERE person_name = ?2",
        params![clean_new, old_name],
    )
    .map_err(|e| e.to_string())?;
    // Merge group memberships without PK collision
    let _ = conn.execute(
        "INSERT OR IGNORE INTO person_group_members (group_id, person_name)
         SELECT group_id, ?1 FROM person_group_members WHERE person_name = ?2",
        params![clean_new, old_name],
    );
    let _ = conn.execute(
        "DELETE FROM person_group_members WHERE person_name = ?1",
        params![old_name],
    );
    let _ = conn.execute(
        "UPDATE OR IGNORE person_photos SET person_name = ?1 WHERE person_name = ?2",
        params![clean_new, old_name],
    );
    Ok(())
}

pub fn update_person_location(
    conn: &Connection,
    person_name: &str,
    new_location: &str,
) -> Result<(), String> {
    let clean_loc = clean_location(new_location);
    conn.execute(
        "UPDATE appearances SET location = ?1 WHERE person_name = ?2",
        params![clean_loc, person_name],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_channel(conn: &Connection, id: i64) -> SqlResult<()> {
    conn.execute("DELETE FROM channels WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn list_cameras(conn: &Connection) -> SqlResult<Vec<CameraEntry>> {
    let mut stmt = conn.prepare(
        "SELECT c.code, c.label, c.auto_detected, c.excluded,
                (SELECT COUNT(*) FROM clips cl WHERE cl.camera_code = c.code) as cnt
         FROM cameras c
         ORDER BY cnt DESC, c.code ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(CameraEntry {
            code: r.get(0)?,
            label: r.get(1)?,
            auto_detected: r.get::<_, i64>(2)? != 0,
            excluded: r.get::<_, i64>(3)? != 0,
            clip_count: r.get(4)?,
        })
    })?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn add_camera(conn: &Connection, code: &str, label: &str) -> Result<CameraEntry, String> {
    let clean_code = code.trim().to_uppercase();
    if clean_code.is_empty() {
        return Err("Kamera kodu boş olamaz".into());
    }
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM cameras WHERE UPPER(code) = ?1",
            params![clean_code],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if exists > 0 {
        return Err(format!("{} kamera kodu zaten kayıtlı", clean_code));
    }
    conn.execute(
        "INSERT INTO cameras (code, label, auto_detected, excluded) VALUES (?1, ?2, 0, 1)",
        params![clean_code, label.trim()],
    )
    .map_err(|e| e.to_string())?;
    Ok(CameraEntry {
        code: clean_code,
        label: label.trim().to_string(),
        clip_count: 0,
        auto_detected: false,
        excluded: true,
    })
}

pub fn update_camera(conn: &Connection, code: &str, label: &str, excluded: bool) -> SqlResult<()> {
    conn.execute(
        "UPDATE cameras SET label = ?1, excluded = ?2 WHERE code = ?3",
        params![label.trim(), if excluded { 1 } else { 0 }, code],
    )?;
    Ok(())
}

pub fn delete_camera(conn: &Connection, code: &str) -> SqlResult<()> {
    conn.execute("DELETE FROM cameras WHERE code = ?1", params![code])?;
    Ok(())
}

pub fn list_groups(conn: &Connection) -> SqlResult<Vec<PersonGroup>> {
    let mut stmt = conn.prepare("SELECT id, name, color FROM person_groups ORDER BY id ASC")?;
    let group_rows: Vec<(i64, String, String)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .filter_map(|r| r.ok())
        .collect();

    let mut result = Vec::new();
    for (id, name, color) in group_rows {
        let mut mstmt = conn.prepare(
            "SELECT person_name FROM person_group_members WHERE group_id = ?1 ORDER BY person_name ASC",
        )?;
        let members: Vec<String> = mstmt
            .query_map(params![id], |r| r.get(0))?
            .filter_map(|r| r.ok())
            .collect();
        result.push(PersonGroup { id, name, color, members });
    }
    Ok(result)
}

pub fn create_group(conn: &Connection, name: &str, color: &str) -> Result<PersonGroup, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("Grup adı boş olamaz".into());
    }
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM person_groups WHERE LOWER(name) = LOWER(?1)",
            params![clean],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if exists > 0 {
        return Err(format!("{} grubu zaten mevcut", clean));
    }
    let c = if color.trim().is_empty() { "indigo" } else { color.trim() };
    conn.execute(
        "INSERT INTO person_groups (name, color) VALUES (?1, ?2)",
        params![clean, c],
    )
    .map_err(|e| e.to_string())?;
    Ok(PersonGroup {
        id: conn.last_insert_rowid(),
        name: clean.to_string(),
        color: c.to_string(),
        members: vec![],
    })
}

pub fn apply_group_suggestion(
    conn: &Connection,
    group_name: &str,
    color: &str,
    members: &[String],
) -> Result<PersonGroup, String> {
    let existing_id: Option<i64> = conn
        .query_row(
            "SELECT id FROM person_groups WHERE LOWER(name) = LOWER(?1)",
            params![group_name.trim()],
            |r| r.get(0),
        )
        .ok();
    let group_id = match existing_id {
        Some(id) => id,
        None => {
            conn.execute(
                "INSERT INTO person_groups (name, color) VALUES (?1, ?2)",
                params![group_name.trim(), color],
            )
            .map_err(|e| e.to_string())?;
            conn.last_insert_rowid()
        }
    };
    for m in members {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO person_group_members (group_id, person_name) VALUES (?1, ?2)",
            params![group_id, m],
        );
    }
    let groups = list_groups(conn).map_err(|e| e.to_string())?;
    groups
        .into_iter()
        .find(|g| g.id == group_id)
        .ok_or_else(|| "Grup bulunamadı".into())
}

pub fn suggest_groups(conn: &Connection) -> SqlResult<Vec<GroupSuggestion>> {
    let istanbul_keys = [
        "İSTANBUL", "ISTANBUL", "ŞİLE", "PENDİK", "FATİH", "KADIKÖY", "BEYOĞLU",
        "BEŞİKTAŞ", "ÜSKÜDAR", "BAKIRKÖY", "ESENLER", "SULTANGAZİ", "ŞİŞLİ", "TERKOS",
    ];
    let yurt_cities = [
        "DİYARBAKIR", "DIYARBAKIR", "GAZİANTEP", "GAZIANTEP", "KONYA", "İZMİR", "IZMIR",
        "ANTALYA", "ERZURUM", "ADANA", "VAN", "TRABZON", "BURSA", "ULUDAĞ", "MALATYA",
        "BALIKESİR", "SAMSUN", "KAYSERİ", "ERCİYES", "MERSİN", "HATAY", "ŞANLIURFA", "URFA",
        "KAHRAMANMARAŞ", "MARAŞ", "AFYONKARAHİSAR", "AFYON", "DENİZLİ", "RİZE", "MARMARİS",
        "BODRUM", "MUĞLA", "MANİSA", "MARDİN", "BİTLİS", "GİRESUN", "OSMANİYE", "KASTAMONU",
        "ÇORUM", "TOKAT", "SİVAS", "EDİRNE", "ÇANAKKALE", "NİĞDE", "NEVŞEHİR", "ISPARTA",
        "BARTIN", "KOCAELİ", "SAKARYA", "ESKİŞEHİR", "ZONGULDAK", "ELAZIĞ", "ŞIRNAK", "IĞDIR",
    ];
    let dis_places = [
        "ABD", "WASHINGTON", "NEW", "İRAN", "IRAN", "TAHRAN", "AMSTERDAM", "HOLLANDA",
        "İNGİLTERE", "LONDRA", "FRANSA", "PARİS", "ALMANYA", "BERLİN", "YUNANİSTAN", "ATİNA",
        "RUSYA", "MOSKOVA", "ÇİN", "PEKİN", "PAKİSTAN", "İSLAMABAD", "İTALYA", "ROMA",
        "LÜBNAN", "BEYRUT", "SURİYE", "ŞAM", "HALEP", "KUDÜS", "İSRAİL", "GAZZE", "SIRBİSTAN",
        "BELGRAD", "AZERBAYCAN", "BAKÜ", "KOSOVA", "PRİŞTİNE", "BELÇİKA", "BRÜKSEL", "İSPANYA",
        "MADRİD", "UKRAYNA", "KİEV", "MISIR", "KAHİRE", "KATAR", "DOHA", "IRAK", "BAĞDAT",
        "GİRNE", "LEFKOŞA", "KKTC",
    ];

    let mut stmt = conn.prepare(
        "SELECT a.person_name, a.role, a.location, a.snippet
         FROM appearances a
         JOIN clips c ON c.id = a.clip_id
         JOIN archives ar ON ar.id = c.archive_id
         WHERE ar.active = 1",
    )?;

    // Track per-person location counts and whether simultane appeared
    let mut person_locs: HashMap<String, HashMap<String, i64>> = HashMap::new();
    let mut simultane_set: HashSet<String> = HashSet::new();
    let mut live_people: HashSet<String> = HashSet::new();

    for row in stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })?
        .flatten()
    {
        let (person, role, loc, snip) = row;
        let hay = format!("{} {} {}", person.to_uppercase(), loc.to_uppercase(), snip.to_uppercase());
        if hay.contains("SİMULTANE") || hay.contains("SIMULTANE") || hay.contains("TERCÜMAN") {
            simultane_set.insert(person.clone());
        }
        if role == "Canlı Bağlantı" || role == "Telefon Bağlantısı" || role == "M-Muhabir" {
            live_people.insert(person.clone());
            if !loc.is_empty() {
                *person_locs.entry(person).or_default().entry(loc.to_uppercase()).or_insert(0) += 1;
            }
        }
    }

    let mut istanbul = Vec::new();
    let mut ankara = Vec::new();
    let mut yurt = Vec::new();
    let mut dis = Vec::new();

    for person in live_people {
        let Some(locs) = person_locs.get(&person) else { continue };
        let mut ist_c = 0i64;
        let mut ank_c = 0i64;
        let mut yurt_c = 0i64;
        let mut dis_c = 0i64;
        for (loc, cnt) in locs {
            if istanbul_keys.iter().any(|k| loc.contains(k)) {
                ist_c += cnt;
            } else if loc.contains("ANKARA") {
                ank_c += cnt;
            } else if dis_places.iter().any(|k| loc.contains(k)) {
                dis_c += cnt;
            } else if yurt_cities.iter().any(|k| loc.contains(k)) {
                yurt_c += cnt;
            }
        }
        let max_v = ist_c.max(ank_c).max(yurt_c).max(dis_c);
        if max_v == 0 {
            continue;
        }
        if dis_c == max_v {
            dis.push(person);
        } else if ist_c == max_v {
            istanbul.push(person);
        } else if ank_c == max_v {
            ankara.push(person);
        } else {
            yurt.push(person);
        }
    }

    istanbul.sort();
    ankara.sort();
    yurt.sort();
    dis.sort();
    let mut sim: Vec<String> = simultane_set.into_iter().collect();
    sim.sort();

    let existing_groups = list_groups(conn)?;
    let existing_map: HashMap<String, HashSet<String>> = existing_groups
        .into_iter()
        .map(|g| {
            (
                g.name.to_lowercase(),
                g.members.into_iter().collect::<HashSet<String>>(),
            )
        })
        .collect();

    let mut out = Vec::new();
    let candidates = [
        ("İstanbul Haber", "blue", "İstanbul ve ilçelerinden bağlanan muhabirler", istanbul),
        ("Ankara Haber", "amber", "Ankara merkez bağlantısı yapan muhabirler", ankara),
        ("Yurt Haber", "teal", "Türkiye genelindeki bölge ve il muhabirleri", yurt),
        ("Dış Haber", "red", "Yurt dışı şehir ve ülkelerden bağlanan muhabirler", dis),
        ("Simultane", "indigo", "Açıklamalarında simultane veya tercüman geçen kişiler", sim),
    ];

    for (gname, color, reason, members) in candidates {
        if members.is_empty() {
            continue;
        }
        if let Some(existing_members) = existing_map.get(&gname.to_lowercase()) {
            let missing: Vec<String> = members
                .into_iter()
                .filter(|m| !existing_members.contains(m))
                .collect();
            if missing.is_empty() {
                // Already fully applied — hide this suggestion!
                continue;
            }
            out.push(GroupSuggestion {
                group_name: gname.into(),
                color: color.into(),
                reason: format!("Mevcut gruba {} yeni kişi eklenebilir", missing.len()),
                members: missing,
            });
        } else {
            out.push(GroupSuggestion {
                group_name: gname.into(),
                color: color.into(),
                reason: reason.into(),
                members,
            });
        }
    }
    Ok(out)
}

pub fn delete_group(conn: &Connection, id: i64) -> SqlResult<()> {
    conn.execute("DELETE FROM person_groups WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn toggle_group_member(conn: &Connection, group_id: i64, person_name: &str) -> SqlResult<bool> {
    let exists: i64 = conn.query_row(
        "SELECT COUNT(*) FROM person_group_members WHERE group_id = ?1 AND person_name = ?2",
        params![group_id, person_name],
        |r| r.get(0),
    )?;
    if exists > 0 {
        conn.execute(
            "DELETE FROM person_group_members WHERE group_id = ?1 AND person_name = ?2",
            params![group_id, person_name],
        )?;
        Ok(false)
    } else {
        conn.execute(
            "INSERT OR IGNORE INTO person_group_members (group_id, person_name) VALUES (?1, ?2)",
            params![group_id, person_name],
        )?;
        Ok(true)
    }
}

pub fn list_all_known_people(conn: &Connection) -> SqlResult<Vec<(String, String, i64)>> {
    let mut stmt = conn.prepare(
        "SELECT a.person_name, a.role, COUNT(*) as cnt
         FROM appearances a
         JOIN clips c ON c.id = a.clip_id
         JOIN archives ar ON ar.id = c.archive_id
         WHERE ar.active = 1
         GROUP BY a.person_name
         ORDER BY cnt DESC, a.person_name ASC
         LIMIT 600",
    )?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn list_archives(conn: &Connection) -> SqlResult<Vec<ArchivePack>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, file_count, clip_count, imported_at, active FROM archives ORDER BY id DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(ArchivePack {
            id: r.get(0)?,
            name: r.get(1)?,
            file_count: r.get(2)?,
            clip_count: r.get(3)?,
            imported_at: r.get(4)?,
            active: r.get::<_, i64>(5)? != 0,
        })
    })?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn toggle_archive(conn: &Connection, id: i64) -> SqlResult<()> {
    conn.execute(
        "UPDATE archives SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

pub fn delete_archive(conn: &Connection, id: i64) -> SqlResult<()> {
    conn.execute("DELETE FROM archives WHERE id = ?1", params![id])?;
    Ok(())
}

fn clip_passes_filters(
    channel: &str,
    camera_code: &str,
    year: i64,
    query: &DashboardQuery,
    excluded_cameras: &HashMap<String, bool>,
) -> bool {
    if !query.channels.is_empty() && !query.channels.iter().any(|c| c.eq_ignore_ascii_case(channel)) {
        return false;
    }
    if query.year != "Tümü" && !query.year.is_empty() {
        if let Ok(target_y) = query.year.parse::<i64>() {
            if year != target_y {
                return false;
            }
        }
    }
    if !camera_code.is_empty() {
        let is_excluded = excluded_cameras.get(camera_code).copied().unwrap_or(query.hide_field_feeds);
        if query.hide_field_feeds && is_excluded {
            return false;
        }
    }
    true
}

/// Merge consecutive hourly clip timestamps (within gap_min) into distinct broadcast sessions.
/// Returns the indices of session-representative entries.
fn keep_session_starts(mut items: Vec<(i64, usize)>, gap_min: i64) -> HashSet<usize> {
    items.sort_by_key(|(t, _)| *t);
    let mut kept = HashSet::new();
    let mut last_t: Option<i64> = None;
    for (t, idx) in items {
        match last_t {
            None => {
                kept.insert(idx);
                last_t = Some(t);
            }
            Some(prev) => {
                if t - prev > gap_min {
                    kept.insert(idx);
                }
                last_t = Some(t);
            }
        }
    }
    kept
}

pub fn query_dashboard(conn: &Connection, query: &DashboardQuery) -> SqlResult<DashboardResponse> {
    let gap_min: i64 = conn
        .query_row("SELECT value FROM app_settings WHERE key = 'session_gap_minutes'", [], |r| {
            r.get::<_, String>(0)
        })
        .ok()
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(210);

    let total_clips_in_db: i64 = conn.query_row(
        "SELECT COUNT(*) FROM clips c JOIN archives ar ON ar.id = c.archive_id WHERE ar.active = 1",
        [],
        |r| r.get(0),
    )?;
    let active_archives: i64 = conn.query_row(
        "SELECT COUNT(*) FROM archives WHERE active = 1",
        [],
        |r| r.get(0),
    )?;

    let mut ystmt = conn.prepare(
        "SELECT DISTINCT c.year FROM clips c JOIN archives ar ON ar.id = c.archive_id WHERE ar.active = 1 AND c.year > 0 ORDER BY c.year DESC",
    )?;
    let available_years: Vec<String> = ystmt
        .query_map([], |r| Ok(r.get::<_, i64>(0)?.to_string()))?
        .filter_map(|r| r.ok())
        .collect();

    let mut excluded_cameras = HashMap::new();
    let mut cam_stmt = conn.prepare("SELECT code, excluded FROM cameras")?;
    for row in cam_stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? != 0)))?
        .flatten()
    {
        excluded_cameras.insert(row.0, row.1);
    }

    let groups = list_groups(conn)?;
    let photo_map = load_photo_map(conn)?;
    let mut person_to_groups: HashMap<String, Vec<String>> = HashMap::new();
    let mut allowed_group_members: Option<Vec<String>> = None;
    for g in &groups {
        if query.group_id == Some(g.id) {
            allowed_group_members = Some(g.members.clone());
        }
        for m in &g.members {
            person_to_groups.entry(m.clone()).or_default().push(g.name.clone());
        }
    }

    // Load active filtered clips
    // (cid, year, month, abs_min, duration_sec, presenter, program)
    let mut valid_clips: HashMap<i64, (i64, i64, i64, i64, String, String)> = HashMap::new();
    let mut cstmt = conn.prepare(
        "SELECT c.id, c.year, c.month, c.abs_minutes, c.channel, c.camera_code, c.presenter, c.program_name, c.duration_sec
         FROM clips c
         JOIN archives ar ON ar.id = c.archive_id
         WHERE ar.active = 1",
    )?;

    let mut prog_clip_times: HashMap<(String, String), Vec<(i64, i64, i64)>> = HashMap::new(); // (abs_min, month, dur)
    for row in cstmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, i64>(8)?,
            ))
        })?
        .flatten()
    {
        let (cid, year, month, abs_min, channel, cam, presenter, program, dur) = row;
        if !clip_passes_filters(&channel, &cam, year, query, &excluded_cameras) {
            continue;
        }
        if !presenter.is_empty() && !program.is_empty() {
            prog_clip_times
                .entry((presenter.clone(), program.clone()))
                .or_default()
                .push((abs_min, month, dur));
        }
        valid_clips.insert(cid, (year, month, abs_min, dur, presenter, program));
    }

    // Compute Presenter & Program session counts (merging consecutive hourly blocks!)
    let mut cat_map: HashMap<&'static str, i64> = HashMap::new();
    let mut prog_acc: HashMap<(String, String), (i64, i64, i64, i64)> = HashMap::new();
    let mut prog_monthly = [0i64; 12];
    let search_lower = query.search.trim().to_lowercase();

    for ((pres, prog), items) in prog_clip_times {
        let total_sec: i64 = items.iter().map(|(_, _, d)| *d).sum();
        let broadcasts = if query.merge_consecutive_sessions {
            let indexed: Vec<(i64, usize)> = items.iter().enumerate().map(|(i, (t, _, _))| (*t, i)).collect();
            let kept = keep_session_starts(indexed, gap_min);
            for &idx in &kept {
                let m = items[idx].1;
                if (1..=12).contains(&m)
                    && (search_lower.is_empty()
                        || pres.to_lowercase().contains(&search_lower)
                        || prog.to_lowercase().contains(&search_lower))
                {
                    prog_monthly[(m - 1) as usize] += 1;
                }
            }
            kept.len() as i64
        } else {
            for &(_, m, _) in &items {
                if (1..=12).contains(&m)
                    && (search_lower.is_empty()
                        || pres.to_lowercase().contains(&search_lower)
                        || prog.to_lowercase().contains(&search_lower))
                {
                    prog_monthly[(m - 1) as usize] += 1;
                }
            }
            items.len() as i64
        };
        *cat_map.entry("sunucu").or_insert(0) += broadcasts;
        prog_acc.insert((pres, prog), (broadcasts, 0, 0, total_sec));
    }

    // Load all appearances belonging to valid clips
    struct RawApp {
        month: i64,
        abs_min: i64,
        person: String,
        role: String,
        location: String,
        snippet: String,
        presenter: String,
        program: String,
    }

    let mut all_apps: Vec<RawApp> = Vec::new();
    let mut astmt = conn.prepare(
        "SELECT a.clip_id, a.person_name, a.role, a.location, a.snippet FROM appearances a",
    )?;
    for row in astmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
            ))
        })?
        .flatten()
    {
        let (cid, person, role, location, snippet) = row;
        if let Some((_y, month, abs_min, _dur, presenter, program)) = valid_clips.get(&cid) {
            all_apps.push(RawApp {
                month: *month,
                abs_min: *abs_min,
                person,
                role,
                location,
                snippet,
                presenter: presenter.clone(),
                program: program.clone(),
            });
        }
    }

    // Session-deduplicate consecutive hourly guest appearances (Stüdyo Konuğu / Konuk Canlı Bağlantı)
    let mut skipped_guest_indices: HashSet<usize> = HashSet::new();
    if query.merge_consecutive_sessions {
        let mut guest_groups: HashMap<(String, String), Vec<(i64, usize)>> = HashMap::new();
        for (idx, a) in all_apps.iter().enumerate() {
            if a.role == "Stüdyo Konuğu" || a.role == "Konuk Canlı Bağlantı" {
                guest_groups
                    .entry((a.person.clone(), a.program.clone()))
                    .or_default()
                    .push((a.abs_min, idx));
            }
        }
        for (_k, vec) in guest_groups {
            let kept = keep_session_starts(vec.clone(), gap_min);
            for (_, idx) in vec {
                if !kept.contains(&idx) {
                    skipped_guest_indices.insert(idx);
                }
            }
        }
    }

    let mut person_acc: HashMap<String, (String, HashMap<String, i64>, [i64; 12])> = HashMap::new();
    let mut monthly_totals = [0i64; 12];

    for (idx, a) in all_apps.iter().enumerate() {
        if skipped_guest_indices.contains(&idx) {
            continue;
        }

        match a.role.as_str() {
            "Canlı Bağlantı" => {
                *cat_map.entry("canli").or_insert(0) += 1;
                if let Some(p) = prog_acc.get_mut(&(a.presenter.clone(), a.program.clone())) {
                    p.1 += 1;
                }
            }
            "Telefon Bağlantısı" => {
                *cat_map.entry("telefon").or_insert(0) += 1;
            }
            "Stüdyo Konuğu" | "Konuk Canlı Bağlantı" => {
                *cat_map.entry("konuk").or_insert(0) += 1;
                if let Some(p) = prog_acc.get_mut(&(a.presenter.clone(), a.program.clone())) {
                    p.2 += 1;
                }
            }
            "Yakın Plan Röportaj" => {
                *cat_map.entry("roportaj").or_insert(0) += 1;
            }
            "M-Muhabir" | "K-Kameraman" => {
                *cat_map.entry("mk").or_insert(0) += 1;
            }
            _ => {}
        }

        let cat_match = match query.category.as_str() {
            "canli" => a.role == "Canlı Bağlantı",
            "telefon" => a.role == "Telefon Bağlantısı",
            "konuk" => a.role == "Stüdyo Konuğu" || a.role == "Konuk Canlı Bağlantı",
            "roportaj" => a.role == "Yakın Plan Röportaj",
            "mk" => a.role == "M-Muhabir" || a.role == "K-Kameraman",
            "sunucu" => false,
            _ => true,
        };
        if !cat_match {
            continue;
        }

        if let Some(ref members) = allowed_group_members {
            if !members.iter().any(|m| m == &a.person) {
                continue;
            }
        }

        if !search_lower.is_empty() {
            let hay = format!(
                "{} {} {} {} {}",
                a.person.to_lowercase(),
                a.location.to_lowercase(),
                a.snippet.to_lowercase(),
                a.presenter.to_lowercase(),
                a.program.to_lowercase()
            );
            if !hay.contains(&search_lower) {
                continue;
            }
        }

        if !(1..=12).contains(&a.month) {
            continue;
        }
        let m_idx = (a.month - 1) as usize;
        monthly_totals[m_idx] += 1;
        let entry = person_acc
            .entry(a.person.clone())
            .or_insert_with(|| (a.role.clone(), HashMap::new(), [0i64; 12]));
        entry.2[m_idx] += 1;
        if !a.location.is_empty() {
            *entry.1.entry(a.location.clone()).or_insert(0) += 1;
        }
    }

    let mut people: Vec<PersonSummary> = person_acc
        .into_iter()
        .map(|(name, (role, loc_map, counts))| {
            let total: i64 = counts.iter().sum();
            let top_location = loc_map
                .into_iter()
                .max_by_key(|(_, c)| *c)
                .map(|(l, _)| l)
                .unwrap_or_default();
            let p_groups = person_to_groups.get(&name).cloned().unwrap_or_default();
            let photo_data = photo_map.get(&name).cloned().unwrap_or_default();
            PersonSummary {
                name,
                role,
                top_location,
                counts,
                total,
                groups: p_groups,
                photo_data,
            }
        })
        .collect();
    people.sort_by(|a, b| b.total.cmp(&a.total).then_with(|| a.name.cmp(&b.name)));

    let mut programs: Vec<ProgramSummary> = prog_acc
        .into_iter()
        .filter(|((pres, prog), _)| {
            search_lower.is_empty()
                || pres.to_lowercase().contains(&search_lower)
                || prog.to_lowercase().contains(&search_lower)
        })
        .map(|((presenter, program_name), (broadcasts, live_count, guest_count, total_sec))| {
            let total_minutes = total_sec / 60;
            let avg_minutes = if broadcasts > 0 { total_minutes / broadcasts } else { 0 };
            ProgramSummary {
                presenter,
                program_name,
                broadcasts,
                live_count,
                guest_count,
                total_minutes,
                avg_minutes,
            }
        })
        .collect();
    programs.sort_by(|a, b| b.broadcasts.cmp(&a.broadcasts));

    if query.category == "sunucu" {
        monthly_totals = prog_monthly;
    }

    let grand_total: i64 = monthly_totals.iter().sum();

    let category_counts = vec![
        CategoryCount { id: "canli".into(), label: "Canlı Bağlantılar".into(), count: *cat_map.get("canli").unwrap_or(&0) },
        CategoryCount { id: "sunucu".into(), label: "Sunucu & Programlar".into(), count: *cat_map.get("sunucu").unwrap_or(&0) },
        CategoryCount { id: "konuk".into(), label: "Stüdyo Konukları".into(), count: *cat_map.get("konuk").unwrap_or(&0) },
        CategoryCount { id: "roportaj".into(), label: "Yakın Plan Röportaj".into(), count: *cat_map.get("roportaj").unwrap_or(&0) },
        CategoryCount { id: "telefon".into(), label: "Telefon Bağlantısı".into(), count: *cat_map.get("telefon").unwrap_or(&0) },
        CategoryCount { id: "mk".into(), label: "Muhabir & Kameraman".into(), count: *cat_map.get("mk").unwrap_or(&0) },
    ];

    Ok(DashboardResponse {
        category_counts,
        monthly_totals,
        grand_total,
        people,
        programs,
        available_years,
        total_clips_in_db,
        active_archives,
    })
}

pub fn query_person_detail(
    conn: &Connection,
    person_name: &str,
    query: &DashboardQuery,
) -> SqlResult<PersonDetailResponse> {
    let gap_min: i64 = conn
        .query_row("SELECT value FROM app_settings WHERE key = 'session_gap_minutes'", [], |r| {
            r.get::<_, String>(0)
        })
        .ok()
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(210);

    let mut excluded_cameras = HashMap::new();
    let mut cam_stmt = conn.prepare("SELECT code, excluded FROM cameras")?;
    for row in cam_stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? != 0)))?
        .flatten()
    {
        excluded_cameras.insert(row.0, row.1);
    }

    let photo_data: String = conn
        .query_row(
            "SELECT photo_data FROM person_photos WHERE person_name = ?1",
            params![person_name],
            |r| r.get(0),
        )
        .unwrap_or_default();

    let mut stmt = conn.prepare(
        "SELECT c.id, c.date_str, c.year, c.month, c.start_time, c.abs_minutes, c.duration_sec, c.channel,
                c.turu, c.presenter, c.program_name, c.camera_code, c.clip_name,
                a.role, a.location, a.snippet
         FROM appearances a
         JOIN clips c ON c.id = a.clip_id
         JOIN archives ar ON ar.id = c.archive_id
         WHERE ar.active = 1 AND a.person_name = ?1
         ORDER BY c.abs_minutes ASC",
    )?;

    let mut raw_rows = Vec::new();
    for row in stmt
        .query_map(params![person_name], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, String>(10)?,
                r.get::<_, String>(11)?,
                r.get::<_, String>(12)?,
                r.get::<_, String>(13)?,
                r.get::<_, String>(14)?,
                r.get::<_, String>(15)?,
            ))
        })?
        .flatten()
    {
        let (_, _, year, _, _, _, _, ref channel, _, _, _, ref cam, _, ref role, _, _) = row;
        if !clip_passes_filters(channel, cam, year, query, &excluded_cameras) {
            continue;
        }
        let cat_match = match query.category.as_str() {
            "canli" => role == "Canlı Bağlantı",
            "telefon" => role == "Telefon Bağlantısı",
            "konuk" => role == "Stüdyo Konuğu" || role == "Konuk Canlı Bağlantı",
            "roportaj" => role == "Yakın Plan Röportaj",
            "mk" => role == "M-Muhabir" || role == "K-Kameraman",
            _ => true,
        };
        if cat_match {
            raw_rows.push(row);
        }
    }

    // Apply session merging to guest appearances here too so Detail matches Dashboard 1-to-1!
    let mut skipped: HashSet<usize> = HashSet::new();
    if query.merge_consecutive_sessions {
        let mut guest_by_prog: HashMap<String, Vec<(i64, usize)>> = HashMap::new();
        for (i, r) in raw_rows.iter().enumerate() {
            if r.13 == "Stüdyo Konuğu" || r.13 == "Konuk Canlı Bağlantı" {
                guest_by_prog.entry(r.10.clone()).or_default().push((r.5, i));
            }
        }
        for (_, vec) in guest_by_prog {
            let kept = keep_session_starts(vec.clone(), gap_min);
            for (_, idx) in vec {
                if !kept.contains(&idx) {
                    skipped.insert(idx);
                }
            }
        }
    }

    let mut counts = [0i64; 12];
    let mut locs: HashMap<String, i64> = HashMap::new();
    let mut clips = Vec::new();
    let mut primary_role = String::new();

    for (i, row) in raw_rows.into_iter().enumerate() {
        if skipped.contains(&i) {
            continue;
        }
        let (id, date_str, _year, month, start_time, _abs, dur_sec, channel, turu, presenter, program_name, cam, clip_name, role, location, snippet) = row;
        if primary_role.is_empty() {
            primary_role = role.clone();
        }
        if (1..=12).contains(&month) {
            counts[(month - 1) as usize] += 1;
        }
        if !location.is_empty() {
            *locs.entry(location.clone()).or_insert(0) += 1;
        }
        clips.push(ClipRecord {
            id,
            date_str,
            start_time,
            duration_min: dur_sec / 60,
            channel,
            turu,
            presenter,
            program_name,
            person_name: person_name.to_string(),
            role,
            location,
            snippet,
            camera_code: cam,
            clip_name,
        });
    }
    clips.reverse(); // newest first

    let total: i64 = counts.iter().sum();
    let top_location = locs.into_iter().max_by_key(|(_, c)| *c).map(|(l, _)| l).unwrap_or_default();

    Ok(PersonDetailResponse {
        name: person_name.to_string(),
        role: primary_role,
        top_location,
        counts,
        total,
        clips,
        photo_data,
    })
}

pub fn query_database_records(conn: &Connection, q: &DatabaseQuery) -> SqlResult<Vec<ClipRecord>> {
    let limit = if q.limit <= 0 { 200 } else { q.limit.min(2000) };
    let search_lower = q.search.trim().to_lowercase();

    let mut stmt = conn.prepare(
        "SELECT c.id, c.date_str, c.year, c.start_time, c.duration_sec, c.channel, c.turu,
                c.presenter, c.program_name, c.camera_code, c.clip_name,
                a.person_name, a.role, a.location, a.snippet
         FROM appearances a
         JOIN clips c ON c.id = a.clip_id
         JOIN archives ar ON ar.id = c.archive_id
         WHERE ar.active = 1
         ORDER BY c.abs_minutes DESC",
    )?;

    let mut out = Vec::new();
    for row in stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, String>(10)?,
                r.get::<_, String>(11)?,
                r.get::<_, String>(12)?,
                r.get::<_, String>(13)?,
                r.get::<_, String>(14)?,
            ))
        })?
        .flatten()
    {
        let (id, date_str, year, start_time, dur_sec, channel, turu, presenter, program_name, cam, clip_name, person_name, role, location, snippet) = row;
        if q.channel != "Tümü" && !q.channel.is_empty() && !channel.eq_ignore_ascii_case(&q.channel) {
            continue;
        }
        if q.year != "Tümü" && !q.year.is_empty() {
            if let Ok(ty) = q.year.parse::<i64>() {
                if year != ty {
                    continue;
                }
            }
        }
        if !search_lower.is_empty() {
            let hay = format!(
                "{} {} {} {} {} {} {}",
                person_name.to_lowercase(),
                presenter.to_lowercase(),
                program_name.to_lowercase(),
                location.to_lowercase(),
                snippet.to_lowercase(),
                cam.to_lowercase(),
                role.to_lowercase()
            );
            if !hay.contains(&search_lower) {
                continue;
            }
        }
        out.push(ClipRecord {
            id,
            date_str,
            start_time,
            duration_min: dur_sec / 60,
            channel,
            turu,
            presenter,
            program_name,
            person_name,
            role,
            location,
            snippet,
            camera_code: cam,
            clip_name,
        });
        if out.len() as i64 >= limit {
            break;
        }
    }
    Ok(out)
}
