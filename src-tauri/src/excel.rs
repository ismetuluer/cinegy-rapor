use rusqlite::Connection;
use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook};

use crate::db::{query_dashboard, query_person_detail};
use crate::models::{ClipRecord, ExportRequest};

const MONTHS_TR: [&str; 12] = [
    "OCAK", "ŞUBAT", "MART", "NİSAN", "MAYIS", "HAZİRAN",
    "TEMMUZ", "AĞUSTOS", "EYLÜL", "EKİM", "KASIM", "ARALIK",
];

pub fn export_excel(conn: &Connection, req: &ExportRequest) -> Result<String, String> {
    let mut wb = Workbook::new();

    let title_fmt = Format::new()
        .set_bold()
        .set_font_size(13)
        .set_font_color(Color::RGB(0x1F4E78));

    let header_fmt = Format::new()
        .set_bold()
        .set_font_size(11)
        .set_font_color(Color::White)
        .set_background_color(Color::RGB(0x1F4E78))
        .set_align(FormatAlign::Center)
        .set_border(FormatBorder::Thin);

    let header_left_fmt = Format::new()
        .set_bold()
        .set_font_size(11)
        .set_font_color(Color::White)
        .set_background_color(Color::RGB(0x1F4E78))
        .set_align(FormatAlign::Left)
        .set_border(FormatBorder::Thin);

    let text_fmt = Format::new()
        .set_font_size(11)
        .set_align(FormatAlign::Left)
        .set_border(FormatBorder::Thin);

    let num_fmt = Format::new()
        .set_font_size(11)
        .set_align(FormatAlign::Center)
        .set_border(FormatBorder::Thin);

    let total_fmt = Format::new()
        .set_bold()
        .set_font_size(11)
        .set_align(FormatAlign::Center)
        .set_border(FormatBorder::Thin);

    let dash = query_dashboard(conn, &req.query).map_err(|e| e.to_string())?;

    // Sheet 1: Özet (Monthly Matrix)
    let ws = wb.add_worksheet();
    ws.set_name("Özet").map_err(|e| e.to_string())?;

    let title = if let Some(ref p) = req.person_filter {
        format!("CİNEGY YAYIN RAPORU - {} ({})", p, req.query.year)
    } else {
        format!("CİNEGY YAYIN RAPORU - {}", req.query.year)
    };
    ws.write_string_with_format(0, 1, &title, &title_fmt).map_err(|e| e.to_string())?;

    ws.write_string_with_format(2, 0, "KİŞİ / BİRİM", &header_left_fmt).map_err(|e| e.to_string())?;
    for (idx, m) in MONTHS_TR.iter().enumerate() {
        ws.write_string_with_format(2, (idx + 1) as u16, *m, &header_fmt)
            .map_err(|e| e.to_string())?;
    }
    ws.write_string_with_format(2, 13, "TOPLAM", &header_fmt).map_err(|e| e.to_string())?;

    let people_rows: Vec<_> = if let Some(ref p_name) = req.person_filter {
        dash.people.iter().filter(|p| &p.name == p_name).collect()
    } else {
        dash.people.iter().collect()
    };

    for (i, person) in people_rows.iter().enumerate() {
        let r = (3 + i) as u32;
        ws.write_string_with_format(r, 0, &person.name, &text_fmt).map_err(|e| e.to_string())?;
        for m in 0..12 {
            ws.write_number_with_format(r, (m + 1) as u16, person.counts[m] as f64, &num_fmt)
                .map_err(|e| e.to_string())?;
        }
        let excel_row = r + 1;
        let formula = format!("=SUM(B{}:M{})", excel_row, excel_row);
        ws.write_formula_with_format(r, 13, formula.as_str(), &total_fmt)
            .map_err(|e| e.to_string())?;
    }

    if !people_rows.is_empty() {
        let sum_r = (3 + people_rows.len()) as u32;
        ws.write_string_with_format(sum_r, 0, "GENEL TOPLAM", &total_fmt)
            .map_err(|e| e.to_string())?;
        let last_data_excel_row = 3 + people_rows.len();
        for col in 1..=13u16 {
            let col_letter = (b'A' + col as u8) as char;
            let f = format!("=SUM({}4:{}{})", col_letter, col_letter, last_data_excel_row);
            ws.write_formula_with_format(sum_r, col, f.as_str(), &total_fmt)
                .map_err(|e| e.to_string())?;
        }
    }

    ws.set_column_width(0, 28).map_err(|e| e.to_string())?;
    for c in 1..=13u16 {
        ws.set_column_width(c, 11).map_err(|e| e.to_string())?;
    }

    // Sheet 2: Sunucu ve Programlar (if requested or category == sunucu)
    if req.include_programs || req.query.category == "sunucu" {
        let wsp = wb.add_worksheet();
        wsp.set_name("Sunucu ve Programlar").map_err(|e| e.to_string())?;
        let p_headers = ["SUNUCU", "PROGRAM", "YAYIN SAYISI", "CANLI BAĞLANTI", "KONUK SAYISI", "TOPLAM SÜRE (DK)", "ORT. SÜRE (DK)"];
        for (c, h) in p_headers.iter().enumerate() {
            wsp.write_string_with_format(0, c as u16, *h, if c < 2 { &header_left_fmt } else { &header_fmt })
                .map_err(|e| e.to_string())?;
        }
        for (i, pr) in dash.programs.iter().enumerate() {
            let r = (i + 1) as u32;
            wsp.write_string_with_format(r, 0, &pr.presenter, &text_fmt).map_err(|e| e.to_string())?;
            wsp.write_string_with_format(r, 1, &pr.program_name, &text_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 2, pr.broadcasts as f64, &num_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 3, pr.live_count as f64, &num_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 4, pr.guest_count as f64, &num_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 5, pr.total_minutes as f64, &num_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 6, pr.avg_minutes as f64, &num_fmt).map_err(|e| e.to_string())?;
        }
        wsp.set_column_width(0, 24).map_err(|e| e.to_string())?;
        wsp.set_column_width(1, 30).map_err(|e| e.to_string())?;
        for c in 2..=6u16 {
            wsp.set_column_width(c, 16).map_err(|e| e.to_string())?;
        }
    }

    // Sheet 3: Detay (Clip-level records)
    if req.include_detail {
        let mut detail_clips: Vec<ClipRecord> = Vec::new();
        if let Some(ref p_name) = req.person_filter {
            if let Ok(pd) = query_person_detail(conn, p_name, &req.query) {
                detail_clips = pd.clips;
            }
        } else {
            for p in people_rows.iter().take(120) {
                if let Ok(pd) = query_person_detail(conn, &p.name, &req.query) {
                    detail_clips.extend(pd.clips);
                }
            }
        }

        let wsd = wb.add_worksheet();
        wsd.set_name("Detay").map_err(|e| e.to_string())?;
        let d_headers = ["TARİH", "SAAT", "SÜRE (DK)", "KANAL", "SUNUCU", "PROGRAM", "KİŞİ", "ROL", "KONUM", "AÇIKLAMA"];
        for (c, h) in d_headers.iter().enumerate() {
            wsd.write_string_with_format(0, c as u16, *h, &header_left_fmt)
                .map_err(|e| e.to_string())?;
        }
        for (i, cl) in detail_clips.iter().enumerate() {
            let r = (i + 1) as u32;
            wsd.write_string_with_format(r, 0, &cl.date_str, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 1, &cl.start_time, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_number_with_format(r, 2, cl.duration_min as f64, &num_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 3, &cl.channel, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 4, &cl.presenter, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 5, &cl.program_name, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 6, &cl.person_name, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 7, &cl.role, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 8, &cl.location, &text_fmt).map_err(|e| e.to_string())?;
            wsd.write_string_with_format(r, 9, &cl.snippet, &text_fmt).map_err(|e| e.to_string())?;
        }
        wsd.set_column_width(0, 12).map_err(|e| e.to_string())?;
        wsd.set_column_width(1, 10).map_err(|e| e.to_string())?;
        wsd.set_column_width(2, 10).map_err(|e| e.to_string())?;
        wsd.set_column_width(3, 14).map_err(|e| e.to_string())?;
        wsd.set_column_width(4, 20).map_err(|e| e.to_string())?;
        wsd.set_column_width(5, 24).map_err(|e| e.to_string())?;
        wsd.set_column_width(6, 24).map_err(|e| e.to_string())?;
        wsd.set_column_width(7, 18).map_err(|e| e.to_string())?;
        wsd.set_column_width(8, 18).map_err(|e| e.to_string())?;
        wsd.set_column_width(9, 44).map_err(|e| e.to_string())?;
    }

    wb.save(&req.output_path).map_err(|e| format!("Excel kaydedilemedi: {}", e))?;
    Ok(req.output_path.clone())
}
