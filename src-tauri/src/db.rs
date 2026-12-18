use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, Result as SqlResult};

use crate::models::{
    AppSettings, ArchivePack, CameraEntry, CategoryCount, ChannelConfig, ClipRecord,
    DashboardQuery, DashboardResponse, DatabaseQuery, PersonDetailResponse, PersonGroup,
    PersonSummary, ProgramSummary,
};

pub fn app_data_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("CinegyRapor");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn default_db_path() -> PathBuf {
    app_data_dir().join("archive.db")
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
            color TEXT NOT NULL DEFAULT 'blue'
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

    seed_defaults(&conn)?;
    Ok(conn)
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
                "INSERT OR IGNORE INTO channels (name, pattern, desc_text, active, color) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![name, pattern, desc, active, color],
            )?;
        }
    }

    let settings = [
        ("hide_field_feeds", "true"),
        ("include_detail_sheet", "true"),
        ("default_year", "2026"),
        ("theme", "light"),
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
    Ok(AppSettings {
        hide_field_feeds: map.get("hide_field_feeds").map(|v| v == "true").unwrap_or(true),
        include_detail_sheet: map.get("include_detail_sheet").map(|v| v == "true").unwrap_or(true),
        default_year: map.get("default_year").cloned().unwrap_or_else(|| "2026".to_string()),
        theme: map.get("theme").cloned().unwrap_or_else(|| "light".to_string()),
        db_path: db_path.to_string_lossy().to_string(),
    })
}

pub fn update_setting(conn: &Connection, key: &str, value: &str) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn list_channels(conn: &Connection) -> SqlResult<Vec<ChannelConfig>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, pattern, desc_text, active, color FROM channels ORDER BY id ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(ChannelConfig {
            id: r.get(0)?,
            name: r.get(1)?,
            pattern: r.get(2)?,
            desc_text: r.get(3)?,
            active: r.get::<_, i64>(4)? != 0,
            color: r.get(5)?,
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
        "INSERT INTO channels (name, pattern, desc_text, active, color) VALUES (?1, ?2, ?3, 1, 'blue')",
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
    })
}

pub fn toggle_channel(conn: &Connection, id: i64) -> SqlResult<()> {
    conn.execute(
        "UPDATE channels SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?1",
        params![id],
    )?;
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
         LIMIT 500",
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

pub fn role_for_category(category: &str) -> Option<&'static str> {
    match category {
        "canli" => Some("Canlı Bağlantı"),
        "telefon" => Some("Telefon Bağlantısı"),
        "konuk" => Some("Stüdyo Konuğu"),
        "konuk_canli" => Some("Konuk Canlı Bağlantı"),
        "roportaj" => Some("Yakın Plan Röportaj"),
        "mk" => Some("M/K"),
        "bant" => Some("Bant"),
        _ => None,
    }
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

pub fn query_dashboard(conn: &Connection, query: &DashboardQuery) -> SqlResult<DashboardResponse> {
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

    // Excluded cameras map
    let mut excluded_cameras = HashMap::new();
    let mut cam_stmt = conn.prepare("SELECT code, excluded FROM cameras")?;
    for row in cam_stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? != 0)))?
        .flatten()
    {
        excluded_cameras.insert(row.0, row.1);
    }

    // Group members map
    let groups = list_groups(conn)?;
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

    // Scan active clips for category counts, programs, and appearances
    let mut cat_map: HashMap<&'static str, i64> = HashMap::new();
    let mut prog_acc: HashMap<(String, String), (i64, i64, i64, i64)> = HashMap::new();

    // Map clip_id -> (year, month, channel, camera_code, presenter, program, duration_sec, raw_desc)
    let mut valid_clips: HashMap<i64, (i64, i64, String, String, String, String, i64)> = HashMap::new();
    let mut cstmt = conn.prepare(
        "SELECT c.id, c.year, c.month, c.channel, c.camera_code, c.presenter, c.program_name, c.duration_sec
         FROM clips c
         JOIN archives ar ON ar.id = c.archive_id
         WHERE ar.active = 1",
    )?;
    let clip_rows = cstmt.query_map([], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, i64>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
            r.get::<_, i64>(7)?,
        ))
    })?;

    for row in clip_rows.flatten() {
        let (cid, year, month, channel, cam, presenter, program, dur) = row;
        if !clip_passes_filters(&channel, &cam, year, query, &excluded_cameras) {
            continue;
        }
        if !presenter.is_empty() && !program.is_empty() {
            let entry = prog_acc.entry((presenter.clone(), program.clone())).or_insert((0, 0, 0, 0));
            entry.0 += 1;
            entry.3 += dur;
            *cat_map.entry("sunucu").or_insert(0) += 1;
        }
        valid_clips.insert(cid, (year, month, channel, cam, presenter, program, dur));
    }

    let search_lower = query.search.trim().to_lowercase();
    let mut person_acc: HashMap<String, (String, HashMap<String, i64>, [i64; 12])> = HashMap::new();
    let mut monthly_totals = [0i64; 12];

    let mut astmt = conn.prepare(
        "SELECT a.clip_id, a.person_name, a.role, a.location, a.snippet FROM appearances a",
    )?;
    let app_rows = astmt.query_map([], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
        ))
    })?;

    for row in app_rows.flatten() {
        let (cid, person, role, location, snippet) = row;
        let Some((_year, month, _ch, _cam, presenter, program, _dur)) = valid_clips.get(&cid) else {
            continue;
        };

        // Category counters
        match role.as_str() {
            "Canlı Bağlantı" => {
                *cat_map.entry("canli").or_insert(0) += 1;
                if let Some(p) = prog_acc.get_mut(&(presenter.clone(), program.clone())) {
                    p.1 += 1;
                }
            }
            "Telefon Bağlantısı" => {
                *cat_map.entry("telefon").or_insert(0) += 1;
            }
            "Stüdyo Konuğu" | "Konuk Canlı Bağlantı" => {
                *cat_map.entry("konuk").or_insert(0) += 1;
                if let Some(p) = prog_acc.get_mut(&(presenter.clone(), program.clone())) {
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

        // Filter by selected category
        let cat_match = match query.category.as_str() {
            "canli" => role == "Canlı Bağlantı",
            "telefon" => role == "Telefon Bağlantısı",
            "konuk" => role == "Stüdyo Konuğu" || role == "Konuk Canlı Bağlantı",
            "roportaj" => role == "Yakın Plan Röportaj",
            "mk" => role == "M-Muhabir" || role == "K-Kameraman",
            "sunucu" => false,
            _ => true,
        };
        if !cat_match {
            continue;
        }

        // Filter by selected group
        if let Some(ref members) = allowed_group_members {
            if !members.iter().any(|m| m == &person) {
                continue;
            }
        }

        // Filter by search text
        if !search_lower.is_empty() {
            let hay = format!(
                "{} {} {} {} {}",
                person.to_lowercase(),
                location.to_lowercase(),
                snippet.to_lowercase(),
                presenter.to_lowercase(),
                program.to_lowercase()
            );
            if !hay.contains(&search_lower) {
                continue;
            }
        }

        let m_idx = if *month >= 1 && *month <= 12 {
            (*month - 1) as usize
        } else {
            continue;
        };

        monthly_totals[m_idx] += 1;
        let entry = person_acc
            .entry(person)
            .or_insert_with(|| (role.clone(), HashMap::new(), [0i64; 12]));
        entry.2[m_idx] += 1;
        if !location.is_empty() {
            *entry.1.entry(location).or_insert(0) += 1;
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
            PersonSummary {
                name,
                role,
                top_location,
                counts,
                total,
                groups: p_groups,
            }
        })
        .collect();
    people.sort_by(|a, b| b.total.cmp(&a.total).then_with(|| a.name.cmp(&b.name)));

    let mut programs: Vec<ProgramSummary> = prog_acc
        .into_iter()
        .filter(|((pres, prog), _)| {
            if search_lower.is_empty() {
                true
            } else {
                pres.to_lowercase().contains(&search_lower)
                    || prog.to_lowercase().contains(&search_lower)
            }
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

    // If category is "sunucu", compute monthly totals from presenter broadcasts
    if query.category == "sunucu" {
        monthly_totals = [0i64; 12];
        for (_cid, (_y, month, _ch, _cam, pres, prog, _dur)) in &valid_clips {
            if !pres.is_empty() && !prog.is_empty() && *month >= 1 && *month <= 12 {
                if search_lower.is_empty()
                    || pres.to_lowercase().contains(&search_lower)
                    || prog.to_lowercase().contains(&search_lower)
                {
                    monthly_totals[(*month - 1) as usize] += 1;
                }
            }
        }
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
    let mut excluded_cameras = HashMap::new();
    let mut cam_stmt = conn.prepare("SELECT code, excluded FROM cameras")?;
    for row in cam_stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? != 0)))?
        .flatten()
    {
        excluded_cameras.insert(row.0, row.1);
    }

    let mut stmt = conn.prepare(
        "SELECT c.id, c.date_str, c.year, c.month, c.start_time, c.duration_sec, c.channel,
                c.turu, c.presenter, c.program_name, c.camera_code, c.clip_name,
                a.role, a.location, a.snippet
         FROM appearances a
         JOIN clips c ON c.id = a.clip_id
         JOIN archives ar ON ar.id = c.archive_id
         WHERE ar.active = 1 AND a.person_name = ?1
         ORDER BY c.year DESC, c.month DESC, c.date_str DESC, c.start_time DESC",
    )?;

    let mut counts = [0i64; 12];
    let mut locs: HashMap<String, i64> = HashMap::new();
    let mut clips = Vec::new();
    let mut primary_role = String::new();

    let rows = stmt.query_map(params![person_name], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, i64>(2)?,
            r.get::<_, i64>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, i64>(5)?,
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
    })?;

    for row in rows.flatten() {
        let (id, date_str, year, month, start_time, dur_sec, channel, turu, presenter, program_name, cam, clip_name, role, location, snippet) = row;
        if !clip_passes_filters(&channel, &cam, year, query, &excluded_cameras) {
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
        if !cat_match {
            continue;
        }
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

    let total: i64 = counts.iter().sum();
    let top_location = locs.into_iter().max_by_key(|(_, c)| *c).map(|(l, _)| l).unwrap_or_default();

    Ok(PersonDetailResponse {
        name: person_name.to_string(),
        role: primary_role,
        top_location,
        counts,
        total,
        clips,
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
         ORDER BY c.year DESC, c.month DESC, c.date_str DESC, c.start_time DESC",
    )?;

    let mut out = Vec::new();
    let rows = stmt.query_map([], |r| {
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
    })?;

    for row in rows.flatten() {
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
