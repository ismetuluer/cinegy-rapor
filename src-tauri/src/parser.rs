use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDate};
use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use rusqlite::{params, Connection};
use walkdir::WalkDir;

use crate::db::list_channels;
use crate::models::{ChannelConfig, ImportResult};

#[derive(Debug, Default)]
struct ParsedClip {
    clip_name: String,
    mog_id: String,
    pd_in: String,
    pd_out: String,
    tarih: String,
    ingest_date: String,
    duration_ticks: i64,
    copyright: String,
    turu: String,
    owner: String,
    description: String,
}

#[derive(Debug)]
struct ParsedAppearance {
    person_name: String,
    role: String,
    location: String,
    snippet: String,
}

fn collect_xml_files(paths: &[String]) -> Vec<PathBuf> {
    let mut files = Vec::new();
    for p in paths {
        let pb = PathBuf::from(p);
        if pb.is_file() {
            if pb.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("xml")).unwrap_or(false) {
                files.push(pb);
            }
        } else if pb.is_dir() {
            for entry in WalkDir::new(&pb).into_iter().flatten() {
                if entry.file_type().is_file() {
                    if entry.path().extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("xml")).unwrap_or(false) {
                        files.push(entry.path().to_path_buf());
                    }
                }
            }
        }
    }
    files.sort();
    files.dedup();
    files
}

fn parse_xml_clips(path: &Path) -> Result<Vec<ParsedClip>, String> {
    let content = fs::read_to_string(path).map_err(|e| format!("Dosya okunamadı {:?}: {}", path, e))?;
    let mut reader = Reader::from_str(&content);
    reader.config_mut().trim_text(false);

    let mut clips = Vec::new();
    let mut current: Option<ParsedClip> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                if name == "Clip" {
                    let mut clip = ParsedClip::default();
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"name" {
                            clip.clip_name = attr.unescape_value().map(|v| v.into_owned()).unwrap_or_default();
                        }
                    }
                    current = Some(clip);
                }
            }
            Ok(Event::Empty(e)) => {
                if let Some(ref mut clip) = current {
                    let tag = String::from_utf8_lossy(e.name().as_ref()).to_string();
                    let val = e
                        .attributes()
                        .flatten()
                        .find(|a| a.key.as_ref() == b"value")
                        .and_then(|a| a.unescape_value().ok())
                        .map(|v| v.into_owned())
                        .unwrap_or_default();

                    match tag.as_str() {
                        "s_clip_mog_id" => clip.mog_id = val,
                        "pd_in" => clip.pd_in = val,
                        "pd_out" => clip.pd_out = val,
                        "tarih" => clip.tarih = val,
                        "date_time_of_ingest" => clip.ingest_date = val,
                        "pd_clip_duration" => clip.duration_ticks = val.parse::<i64>().unwrap_or(0),
                        "copyright" => clip.copyright = val,
                        "turu" => clip.turu = val,
                        "pd_node_owner" => clip.owner = val,
                        "clip_description" => clip.description = val,
                        _ => {}
                    }
                }
            }
            Ok(Event::End(e)) => {
                if e.name().as_ref() == b"Clip" {
                    if let Some(clip) = current.take() {
                        clips.push(clip);
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
    }
    Ok(clips)
}

pub fn compute_abs_minutes(year: i64, month: i64, day: i64, subclip_time: &str) -> i64 {
    let base = NaiveDate::from_ymd_opt(2020, 1, 1).unwrap();
    let d = NaiveDate::from_ymd_opt(year as i32, month as u32, day as u32).unwrap_or(base);
    let days = (d - base).num_days();
    let parts: Vec<&str> = subclip_time.split(':').collect();
    let (h, m) = if parts.len() >= 2 {
        (parts[0].parse::<i64>().unwrap_or(0), parts[1].parse::<i64>().unwrap_or(0))
    } else {
        (0, 0)
    };
    days * 1440 + h * 60 + m
}

fn resolve_date_and_time(
    clip: &ParsedClip,
    name_date_rx: &Regex,
    time_rx: &Regex,
) -> (String, i64, i64, String, i64) {
    // In Cinegy clip names like "30.01.2026 20:47:17 21:47:17:06.4", the 2nd timestamp is the actual subclip start
    let all_times: Vec<String> = time_rx
        .captures_iter(&clip.clip_name)
        .filter_map(|c| c.get(1).map(|m| m.as_str().to_string()))
        .collect();
    let subclip_time = if all_times.len() >= 2 {
        all_times[1].clone()
    } else {
        all_times.first().cloned().unwrap_or_default()
    };

    if !clip.tarih.is_empty() {
        let parts: Vec<&str> = clip.tarih.split('.').collect();
        if parts.len() == 3 {
            if let (Ok(d), Ok(m), Ok(y)) = (
                parts[0].parse::<i64>(),
                parts[1].parse::<i64>(),
                parts[2].parse::<i64>(),
            ) {
                let abs_m = compute_abs_minutes(y, m, d, &subclip_time);
                return (format!("{:02}.{:02}.{:04}", d, m, y), y, m, subclip_time, abs_m);
            }
        }
    }

    if let Some(caps) = name_date_rx.captures(&clip.clip_name) {
        if let (Ok(d), Ok(m), Ok(y)) = (
            caps[1].parse::<i64>(),
            caps[2].parse::<i64>(),
            caps[3].parse::<i64>(),
        ) {
            let abs_m = compute_abs_minutes(y, m, d, &subclip_time);
            return (format!("{:02}.{:02}.{:04}", d, m, y), y, m, subclip_time, abs_m);
        }
    }

    if !clip.ingest_date.is_empty() {
        let parts: Vec<&str> = clip.ingest_date.split('.').collect();
        if parts.len() == 3 {
            if let (Ok(p1), Ok(p2), Ok(y)) = (
                parts[0].parse::<i64>(),
                parts[1].parse::<i64>(),
                parts[2].parse::<i64>(),
            ) {
                let (d, m) = if p1 > 12 { (p1, p2) } else { (p2, p1) };
                let abs_m = compute_abs_minutes(y, m, d, &subclip_time);
                return (format!("{:02}.{:02}.{:04}", d, m, y), y, m, subclip_time, abs_m);
            }
        }
    }

    (String::new(), 0, 0, subclip_time, 0)
}

fn detect_channel(clip: &ParsedClip, channels: &[ChannelConfig]) -> String {
    let upper_name = clip.clip_name.to_uppercase();
    let upper_cp = clip.copyright.to_uppercase();

    for ch in channels {
        let pat = ch.pattern.to_uppercase();
        if !pat.is_empty() && upper_name.contains(&pat) {
            return ch.name.clone();
        }
    }
    for ch in channels {
        let pat = ch.pattern.to_uppercase();
        let compact_pat = pat.replace(' ', "");
        let compact_cp = upper_cp.replace(' ', "");
        if !compact_pat.is_empty() && (upper_cp.contains(&pat) || compact_cp.contains(&compact_pat)) {
            if upper_name.contains("SKYPE") {
                return "Skype".to_string();
            }
            return ch.name.clone();
        }
    }
    if upper_name.contains("SKYPE") || upper_name.contains("SKPYE") {
        return "Skype".to_string();
    }
    if !clip.copyright.trim().is_empty() {
        return clip.copyright.trim().to_string();
    }
    "Diğer".to_string()
}

fn split_top_and_rundown(desc: &str) -> (&str, &str) {
    if let Some(idx) = desc.find("GERÇEKLEŞEN AKIŞ") {
        (&desc[..idx], &desc[idx..])
    } else {
        (desc, "")
    }
}

fn extract_presenter_and_program(top_desc: &str, presenter_rx: &Regex) -> (String, String) {
    let first_line = top_desc
        .lines()
        .map(|l| l.trim())
        .find(|l| !l.is_empty())
        .unwrap_or("");
    let first_seg = first_line.split("  ").next().unwrap_or(first_line).trim();

    if let Some(caps) = presenter_rx.captures(first_seg) {
        let presenter = caps[1].trim().to_string();
        let mut program = caps[2].trim().to_string();
        for stop in [
            "TAKVİM GAZETESİ",
            "GAZETECİ",
            "AKADEMİSYEN",
            "PROF.",
            "DOÇ.",
            "DR.",
            "EMEKLİ",
            "STRATEJİST",
            "A HABER",
            "ULUSLARARASI",
            "ASKERİ",
            "TERÖR",
        ] {
            if let Some(pos) = program.find(stop) {
                program = program[..pos].trim().to_string();
            }
        }
        if presenter.len() >= 4 && program.len() >= 3 {
            return (presenter, program);
        }
    }
    (String::new(), String::new())
}

fn clean_person_name(raw: &str) -> String {
    let prefixes = [
        "A HABER WASHINGTON MUHABİRİ ",
        "A HABER MUHABİRİ ",
        "ANADOLU AJANSI MUHABİRİ ",
        "AA MUHABİRİ ",
        "A SPOR YORUMCUSU ",
        "TAKVİM GAZETESİ EKONOMİ MÜDÜRÜ ",
        "GAZETECİ ",
        "AKADEMİSYEN ",
        "TERÖR VE GÜVENLİK UZMANI ",
        "ASKERİ STRATEJİST ",
        "ULUSLARARASI İLİŞKİLER UZMANI ",
        "DIŞ POLİTİKA UZMANI ",
        "METEOROLOJİ UZMANI ",
        "SOSYAL GÜVENLİK UZMANI ",
        "DEPREM UZMANI ",
        "KARDİYOLOJİ UZMANI ",
        "ARAMA KURTARMA UZMANI ",
        "EMEKLİ İSTİHBARAT ALBAY ",
        "EMEKLİ HAVA PİLOT TUĞGENERAL ",
        "EMEKLİ TUĞGENERAL ",
        "EMEKLİ PİLOT ",
        "AVUKAT ",
        "SİMULTANE TERCÜMAN ",
        "SİMULTANE ",
    ];

    let mut s = raw.trim().trim_start_matches(['-', '/', ':', ',', '.', ' ']).to_string();
    if let Some(last) = s.rsplit("  ").next() {
        s = last.trim().to_string();
    }
    if s.len() > 6 && s.chars().nth(2) == Some(':') && s.chars().nth(5) == Some(' ') {
        s = s[6..].trim().to_string();
    }
    let mut changed = true;
    while changed {
        changed = false;
        for p in prefixes {
            if let Some(rest) = s.strip_prefix(p) {
                s = rest.trim().to_string();
                changed = true;
            }
        }
    }
    if s == "GŞİN KİŞİYEV" {
        s = "AGŞİN KİŞİYEV".to_string();
    }
    s.trim().to_string()
}

pub fn clean_location(raw: &str) -> String {
    // Collapse "SURİYE / TABKA" -> "SURİYE/TABKA", "SURİYE /" -> "SURİYE"
    let collapsed = raw
        .replace(" / ", "/")
        .replace(" /", "/")
        .replace("/ ", "/");
    let first = collapsed
        .split_whitespace()
        .next()
        .unwrap_or("")
        .trim_matches(|c: char| matches!(c, '/' | '\\' | '-' | ',' | '.' | ':' | ';' | ' '));
    first.to_string()
}

fn extract_appearances(
    top_desc: &str,
    role_rx: &Regex,
    mk_rx: &Regex,
) -> Vec<ParsedAppearance> {
    let mut results = Vec::new();
    let normalized = top_desc.replace('\r', "\n");

    for block in normalized.split('\n') {
        let trimmed = block.trim();
        if trimmed.is_empty() {
            continue;
        }
        for seg in trimmed.split("  ") {
            let seg = seg.trim();
            if seg.is_empty() {
                continue;
            }
            let mut matched_role = false;
            for caps in role_rx.captures_iter(seg) {
                let raw_name = caps.get(1).map(|m| m.as_str()).unwrap_or("");
                let raw_role = caps.get(2).map(|m| m.as_str()).unwrap_or("");
                let trailing = caps.get(3).map(|m| m.as_str()).unwrap_or("").trim();

                let person_name = clean_person_name(raw_name);
                if person_name.len() < 3 || person_name.len() > 55 {
                    continue;
                }
                if person_name.contains(" İLE ") {
                    continue;
                }

                let role = match raw_role {
                    "CANLI BAĞLANTI" | "CANLI BAĞLANIT" => "Canlı Bağlantı",
                    "CANLI TELEFON BAĞLANTISI" | "CANLI TELEFON BAĞLANTI" => "Telefon Bağlantısı",
                    "KONUK STÜDYO" => "Stüdyo Konuğu",
                    "KONUK CANLI BAĞLANTI" | "KONUK CANLI TELEFON BAĞLANTISI" => "Konuk Canlı Bağlantı",
                    "KONUK YAKIN PLAN RÖPORTAJ" => "Yakın Plan Röportaj",
                    "BANT" => "Bant",
                    _ => raw_role,
                };

                let location = clean_location(trailing);
                let mut snippet = trailing
                    .trim_matches(|c: char| matches!(c, '/' | '-' | ' '))
                    .chars()
                    .take(120)
                    .collect::<String>();
                // Preserve SİMULTANE marker if it was in raw_name so auto-group can detect it
                if raw_name.to_uppercase().contains("SİMULTANE") && !snippet.to_uppercase().contains("SİMULTANE") {
                    snippet = format!("SİMULTANE {}", snippet).trim().to_string();
                }

                results.push(ParsedAppearance {
                    person_name,
                    role: role.to_string(),
                    location,
                    snippet,
                });
                matched_role = true;
            }

            if !matched_role {
                for caps in mk_rx.captures_iter(seg) {
                    let prefix = caps.get(1).map(|m| m.as_str()).unwrap_or("");
                    let person = caps.get(2).map(|m| m.as_str()).unwrap_or("").trim().to_string();
                    if person.len() >= 4 && person.len() <= 40 {
                        let role = if prefix == "M" { "M-Muhabir" } else { "K-Kameraman" };
                        results.push(ParsedAppearance {
                            person_name: person,
                            role: role.to_string(),
                            location: String::new(),
                            snippet: seg.chars().take(120).collect(),
                        });
                    }
                }
            }
        }
    }
    results
}

pub fn import_xml_paths(
    conn: &mut Connection,
    paths: &[String],
    archive_name_override: Option<String>,
) -> Result<ImportResult, String> {
    let xml_files = collect_xml_files(paths);
    if xml_files.is_empty() {
        return Err("Seçilen konumda hiç XML dosyası bulunamadı".into());
    }

    let channels = list_channels(conn).map_err(|e| e.to_string())?;
    let archive_name = archive_name_override.unwrap_or_else(|| {
        if xml_files.len() == 1 {
            xml_files[0]
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("XML Paketi")
                .trim()
                .to_string()
        } else if let Some(parent) = xml_files[0].parent().and_then(|p| p.file_name()).and_then(|s| s.to_str()) {
            format!("{} ({} XML)", parent, xml_files.len())
        } else {
            format!("XML Paketi ({} dosya)", xml_files.len())
        }
    });

    let name_date_rx = Regex::new(r"\b(\d{2})\.(\d{2})\.(\d{4})\b").unwrap();
    let time_rx = Regex::new(r"\b(\d{2}:\d{2}:\d{2})\b").unwrap();
    let cam_rx = Regex::new(r"\b([345]G-\d+)\b").unwrap();
    let presenter_rx = Regex::new(r"^([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ\s\.]{2,32}?)\s+İLE\s+([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ\s]{2,36})").unwrap();
    let role_rx = Regex::new(
        r"([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ\s\.\/']{2,65}?)\s*-\s*(CANLI TELEFON BAĞLANTISI|CANLI TELEFON BAĞLANTI|CANLI BAĞLANTI|CANLI BAĞLANIT|KONUK CANLI TELEFON BAĞLANTISI|KONUK CANLI BAĞLANTI|KONUK YAKIN PLAN RÖPORTAJ|KONUK STÜDYO|BANT)\b\s*([^\n]*)"
    ).unwrap();
    let mk_rx = Regex::new(r"\b([MK])-([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ]+\s+[A-ZÇĞİÖŞÜ]+(?:\s+[A-ZÇĞİÖŞÜ]+)?)").unwrap();

    let now = Local::now().format("%d.%m.%Y %H:%M").to_string();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    tx.execute(
        "INSERT INTO archives (name, file_count, clip_count, imported_at, active) VALUES (?1, ?2, 0, ?3, 1)",
        params![archive_name, xml_files.len() as i64, now],
    )
    .map_err(|e| e.to_string())?;
    let archive_id = tx.last_insert_rowid();

    let mut clips_added = 0usize;
    let mut clips_skipped = 0usize;
    let mut appearances_added = 0usize;
    let mut detected_cams: HashSet<String> = HashSet::new();

    for file in &xml_files {
        let parsed = parse_xml_clips(file)?;
        for clip in parsed {
            let unique_key = if !clip.mog_id.is_empty() {
                format!("{}|{}|{}", clip.mog_id, clip.pd_in, clip.pd_out)
            } else {
                clip.clip_name.clone()
            };

            let (date_str, year, month, start_time, abs_minutes) =
                resolve_date_and_time(&clip, &name_date_rx, &time_rx);
            let channel = detect_channel(&clip, &channels);
            let camera_code = cam_rx
                .captures(&clip.clip_name.to_uppercase())
                .and_then(|c| c.get(1))
                .map(|m| m.as_str().to_string())
                .unwrap_or_default();

            if !camera_code.is_empty() {
                detected_cams.insert(camera_code.clone());
                let _ = tx.execute(
                    "INSERT OR IGNORE INTO cameras (code, label, auto_detected, excluded) VALUES (?1, '', 1, 1)",
                    params![camera_code],
                );
            }

            let (top_desc, rundown) = split_top_and_rundown(&clip.description);
            let (presenter, program_name) = extract_presenter_and_program(top_desc, &presenter_rx);
            let duration_sec = clip.duration_ticks / 10_000_000;

            let inserted = tx
                .execute(
                    "INSERT OR IGNORE INTO clips (
                        unique_key, archive_id, clip_name, channel, turu, copyright,
                        date_str, year, month, start_time, abs_minutes, duration_sec, presenter,
                        program_name, camera_code, owner, raw_description, rundown_text
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
                    params![
                        unique_key,
                        archive_id,
                        clip.clip_name,
                        channel,
                        clip.turu,
                        clip.copyright,
                        date_str,
                        year,
                        month,
                        start_time,
                        abs_minutes,
                        duration_sec,
                        presenter,
                        program_name,
                        camera_code,
                        clip.owner,
                        clip.description,
                        rundown
                    ],
                )
                .map_err(|e| e.to_string())?;

            if inserted == 0 {
                clips_skipped += 1;
                continue;
            }

            let clip_id = tx.last_insert_rowid();
            clips_added += 1;

            let apps = extract_appearances(top_desc, &role_rx, &mk_rx);
            for app in apps {
                tx.execute(
                    "INSERT INTO appearances (clip_id, person_name, role, location, snippet) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![clip_id, app.person_name, app.role, app.location, app.snippet],
                )
                .map_err(|e| e.to_string())?;
                appearances_added += 1;
            }
        }
    }

    tx.execute(
        "UPDATE archives SET clip_count = ?1 WHERE id = ?2",
        params![clips_added as i64, archive_id],
    )
    .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;

    Ok(ImportResult {
        archive_id,
        archive_name,
        files_processed: xml_files.len(),
        clips_added,
        clips_skipped_duplicate: clips_skipped,
        appearances_added,
        cameras_detected: detected_cams.len(),
    })
}
