use std::fs::File;
use std::io::Write;

use rusqlite::Connection;
use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook};
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

use crate::db::{query_dashboard, query_person_detail};
use crate::models::{ClipRecord, ExportRequest};

const MONTHS_TR: [&str; 12] = [
    "OCAK", "ŞUBAT", "MART", "NİSAN", "MAYIS", "HAZİRAN",
    "TEMMUZ", "AĞUSTOS", "EYLÜL", "EKİM", "KASIM", "ARALIK",
];

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub fn export_report(conn: &Connection, req: &ExportRequest) -> Result<String, String> {
    if req.format.eq_ignore_ascii_case("docx") {
        export_docx(conn, req)
    } else {
        export_excel(conn, req)
    }
}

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
    let cols = &req.columns;

    let people_rows: Vec<_> = if let Some(ref p_name) = req.person_filter {
        dash.people.iter().filter(|p| &p.name == p_name).collect()
    } else {
        dash.people.iter().collect()
    };

    // Sheet 1: Özet (unless category == "sunucu" and no people rows, then Programlar is primary)
    if !people_rows.is_empty() || req.query.category != "sunucu" {
        let ws = wb.add_worksheet();
        ws.set_name("Özet").map_err(|e| e.to_string())?;
        ws.write_string_with_format(0, 1, &req.report_title, &title_fmt)
            .map_err(|e| e.to_string())?;

        // Build dynamic summary headers
        let mut c_idx = 0u16;
        ws.write_string_with_format(2, c_idx, "KİŞİ / BİRİM", &header_left_fmt)
            .map_err(|e| e.to_string())?;
        ws.set_column_width(c_idx, 28).map_err(|e| e.to_string())?;
        c_idx += 1;

        let loc_col = if cols.summary_location {
            let col = c_idx;
            ws.write_string_with_format(2, col, "KONUM", &header_left_fmt)
                .map_err(|e| e.to_string())?;
            ws.set_column_width(col, 18).map_err(|e| e.to_string())?;
            c_idx += 1;
            Some(col)
        } else {
            None
        };

        let grp_col = if cols.summary_groups {
            let col = c_idx;
            ws.write_string_with_format(2, col, "GRUP", &header_left_fmt)
                .map_err(|e| e.to_string())?;
            ws.set_column_width(col, 20).map_err(|e| e.to_string())?;
            c_idx += 1;
            Some(col)
        } else {
            None
        };

        let first_month_col = c_idx;
        for m in MONTHS_TR {
            ws.write_string_with_format(2, c_idx, m, &header_fmt)
                .map_err(|e| e.to_string())?;
            ws.set_column_width(c_idx, 11).map_err(|e| e.to_string())?;
            c_idx += 1;
        }
        let last_month_col = c_idx - 1;
        let total_col = c_idx;
        ws.write_string_with_format(2, total_col, "TOPLAM", &header_fmt)
            .map_err(|e| e.to_string())?;
        ws.set_column_width(total_col, 12).map_err(|e| e.to_string())?;

        let first_letter = (b'A' + first_month_col as u8) as char;
        let last_letter = (b'A' + last_month_col as u8) as char;

        for (i, person) in people_rows.iter().enumerate() {
            let r = (3 + i) as u32;
            ws.write_string_with_format(r, 0, &person.name, &text_fmt)
                .map_err(|e| e.to_string())?;
            if let Some(lc) = loc_col {
                ws.write_string_with_format(r, lc, &person.top_location, &text_fmt)
                    .map_err(|e| e.to_string())?;
            }
            if let Some(gc) = grp_col {
                ws.write_string_with_format(r, gc, &person.groups.join(", "), &text_fmt)
                    .map_err(|e| e.to_string())?;
            }
            for m in 0..12 {
                ws.write_number_with_format(r, first_month_col + m as u16, person.counts[m] as f64, &num_fmt)
                    .map_err(|e| e.to_string())?;
            }
            let excel_row = r + 1;
            let formula = format!("=SUM({}{}:{}{})", first_letter, excel_row, last_letter, excel_row);
            ws.write_formula_with_format(r, total_col, formula.as_str(), &total_fmt)
                .map_err(|e| e.to_string())?;
        }

        if !people_rows.is_empty() {
            let sum_r = (3 + people_rows.len()) as u32;
            ws.write_string_with_format(sum_r, 0, "GENEL TOPLAM", &total_fmt)
                .map_err(|e| e.to_string())?;
            let last_data_excel_row = 3 + people_rows.len();
            for col in first_month_col..=total_col {
                let col_letter = (b'A' + col as u8) as char;
                let f = format!("=SUM({}4:{}{})", col_letter, col_letter, last_data_excel_row);
                ws.write_formula_with_format(sum_r, col, f.as_str(), &total_fmt)
                    .map_err(|e| e.to_string())?;
            }
        }
    }

    // Sheet 2: Sunucu ve Programlar
    if req.include_programs || req.query.category == "sunucu" {
        let wsp = wb.add_worksheet();
        wsp.set_name("Sunucu ve Programlar").map_err(|e| e.to_string())?;
        wsp.write_string_with_format(0, 0, &req.report_title, &title_fmt)
            .map_err(|e| e.to_string())?;

        let mut p_headers: Vec<&str> = vec!["SUNUCU", "PROGRAM", "YAYIN SAYISI", "CANLI BAĞLANTI", "KONUK SAYISI"];
        if cols.detail_clip_duration {
            p_headers.push("TOPLAM KLİP SÜRESİ (DK)");
        }
        for (c, h) in p_headers.iter().enumerate() {
            wsp.write_string_with_format(2, c as u16, *h, if c < 2 { &header_left_fmt } else { &header_fmt })
                .map_err(|e| e.to_string())?;
        }
        for (i, pr) in dash.programs.iter().enumerate() {
            let r = (3 + i) as u32;
            wsp.write_string_with_format(r, 0, &pr.presenter, &text_fmt).map_err(|e| e.to_string())?;
            wsp.write_string_with_format(r, 1, &pr.program_name, &text_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 2, pr.broadcasts as f64, &num_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 3, pr.live_count as f64, &num_fmt).map_err(|e| e.to_string())?;
            wsp.write_number_with_format(r, 4, pr.guest_count as f64, &num_fmt).map_err(|e| e.to_string())?;
            if cols.detail_clip_duration {
                wsp.write_number_with_format(r, 5, pr.total_minutes as f64, &num_fmt).map_err(|e| e.to_string())?;
            }
        }
        wsp.set_column_width(0, 24).map_err(|e| e.to_string())?;
        wsp.set_column_width(1, 30).map_err(|e| e.to_string())?;
        for c in 2..p_headers.len() as u16 {
            wsp.set_column_width(c, 18).map_err(|e| e.to_string())?;
        }
    }

    // Sheet 3: Detay (respecting user-chosen columns!)
    if req.include_detail && req.query.category != "sunucu" {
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

        let mut active_cols: Vec<(&str, &str, f64)> = Vec::new();
        if cols.detail_date { active_cols.push(("date", "TARİH", 13.0)); }
        if cols.detail_clip_time { active_cols.push(("time", "KLİP SAATİ", 12.0)); }
        if cols.detail_clip_duration { active_cols.push(("dur", "KLİP SÜRESİ (DK)", 15.0)); }
        if cols.detail_channel { active_cols.push(("channel", "KANAL", 14.0)); }
        if cols.detail_presenter { active_cols.push(("presenter", "SUNUCU", 22.0)); }
        if cols.detail_program { active_cols.push(("program", "PROGRAM", 24.0)); }
        if cols.detail_person { active_cols.push(("person", "KİŞİ", 24.0)); }
        if cols.detail_role { active_cols.push(("role", "ROL", 18.0)); }
        if cols.detail_location { active_cols.push(("location", "KONUM", 18.0)); }
        if cols.detail_snippet { active_cols.push(("snippet", "AÇIKLAMA", 44.0)); }

        if !active_cols.is_empty() {
            let wsd = wb.add_worksheet();
            wsd.set_name("Detay").map_err(|e| e.to_string())?;
            for (c, (_, title, width)) in active_cols.iter().enumerate() {
                wsd.write_string_with_format(0, c as u16, *title, &header_left_fmt)
                    .map_err(|e| e.to_string())?;
                wsd.set_column_width(c as u16, *width).map_err(|e| e.to_string())?;
            }
            for (i, cl) in detail_clips.iter().enumerate() {
                let r = (i + 1) as u32;
                for (c, (key, _, _)) in active_cols.iter().enumerate() {
                    let col_i = c as u16;
                    match *key {
                        "date" => { wsd.write_string_with_format(r, col_i, &cl.date_str, &text_fmt).map_err(|e| e.to_string())?; }
                        "time" => { wsd.write_string_with_format(r, col_i, &cl.start_time, &text_fmt).map_err(|e| e.to_string())?; }
                        "dur" => { wsd.write_number_with_format(r, col_i, cl.duration_min as f64, &num_fmt).map_err(|e| e.to_string())?; }
                        "channel" => { wsd.write_string_with_format(r, col_i, &cl.channel, &text_fmt).map_err(|e| e.to_string())?; }
                        "presenter" => { wsd.write_string_with_format(r, col_i, &cl.presenter, &text_fmt).map_err(|e| e.to_string())?; }
                        "program" => { wsd.write_string_with_format(r, col_i, &cl.program_name, &text_fmt).map_err(|e| e.to_string())?; }
                        "person" => { wsd.write_string_with_format(r, col_i, &cl.person_name, &text_fmt).map_err(|e| e.to_string())?; }
                        "role" => { wsd.write_string_with_format(r, col_i, &cl.role, &text_fmt).map_err(|e| e.to_string())?; }
                        "location" => { wsd.write_string_with_format(r, col_i, &cl.location, &text_fmt).map_err(|e| e.to_string())?; }
                        "snippet" => { wsd.write_string_with_format(r, col_i, &cl.snippet, &text_fmt).map_err(|e| e.to_string())?; }
                        _ => {}
                    }
                }
            }
        }
    }

    wb.save(&req.output_path).map_err(|e| format!("Excel kaydedilemedi: {}", e))?;
    Ok(req.output_path.clone())
}

/// Native Rust Word (.docx) generator with clean Turkish UTF-8 tables
pub fn export_docx(conn: &Connection, req: &ExportRequest) -> Result<String, String> {
    let dash = query_dashboard(conn, &req.query).map_err(|e| e.to_string())?;
    let people_rows: Vec<_> = if let Some(ref p_name) = req.person_filter {
        dash.people.iter().filter(|p| &p.name == p_name).collect()
    } else {
        dash.people.iter().collect()
    };

    let mut body = String::new();
    // Title paragraph
    body.push_str(&format!(
        "<w:p><w:pPr><w:spacing w:after=\"160\"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val=\"32\"/><w:color w:val=\"1F4E78\"/></w:rPr><w:t>{}</w:t></w:r></w:p>",
        xml_escape(&req.report_title)
    ));
    body.push_str(&format!(
        "<w:p><w:pPr><w:spacing w:after=\"240\"/></w:pPr><w:r><w:rPr><w:sz w:val=\"20\"/><w:color w:val=\"555555\"/></w:rPr><w:t>Toplam Kayıt: {}  |  Yıl: {}  |  Kanal: {}</w:t></w:r></w:p>",
        dash.grand_total,
        xml_escape(&req.query.year),
        xml_escape(&if req.query.channels.is_empty() { "Tümü".into() } else { req.query.channels.join(", ") })
    ));

    // Helper to build a clean bordered table row
    let make_row = |cells: &[String], is_header: bool| -> String {
        let mut r = String::from("<w:tr>");
        for c in cells {
            let shd = if is_header { "<w:shd w:val=\"clear\" w:fill=\"1F4E78\"/>" } else { "" };
            let rpr = if is_header {
                "<w:rPr><w:b/><w:color w:val=\"FFFFFF\"/><w:sz w:val=\"18\"/></w:rPr>"
            } else {
                "<w:rPr><w:sz w:val=\"18\"/></w:rPr>"
            };
            r.push_str(&format!(
                "<w:tc><w:tcPr>{}</w:tcPr><w:p><w:r>{}<w:t xml:space=\"preserve\">{}</w:t></w:r></w:p></w:tc>",
                shd,
                rpr,
                xml_escape(c)
            ));
        }
        r.push_str("</w:tr>");
        r
    };

    let tbl_open = "<w:tbl><w:tblPr><w:tblW w:w=\"9500\" w:type=\"dxa\"/><w:tblBorders><w:top w:val=\"single\" w:sz=\"4\" w:color=\"D0D0D5\"/><w:bottom w:val=\"single\" w:sz=\"4\" w:color=\"D0D0D5\"/><w:insideH w:val=\"single\" w:sz=\"4\" w:color=\"E5E5EA\"/></w:tblBorders></w:tblPr>";

    if req.query.category == "sunucu" {
        body.push_str(tbl_open);
        body.push_str(&make_row(
            &["Sunucu".into(), "Program".into(), "Yayın".into(), "Canlı".into(), "Konuk".into()],
            true,
        ));
        for pr in &dash.programs {
            body.push_str(&make_row(
                &[
                    pr.presenter.clone(),
                    pr.program_name.clone(),
                    pr.broadcasts.to_string(),
                    pr.live_count.to_string(),
                    pr.guest_count.to_string(),
                ],
                false,
            ));
        }
        body.push_str("</w:tbl>");
    } else {
        body.push_str(tbl_open);
        let mut hdr = vec!["Kişi / Birim".to_string()];
        if req.columns.summary_location {
            hdr.push("Konum".into());
        }
        if req.columns.summary_groups {
            hdr.push("Grup".into());
        }
        hdr.push("Toplam".into());
        body.push_str(&make_row(&hdr, true));

        for p in &people_rows {
            let mut row = vec![p.name.clone()];
            if req.columns.summary_location {
                row.push(p.top_location.clone());
            }
            if req.columns.summary_groups {
                row.push(p.groups.join(", "));
            }
            row.push(p.total.to_string());
            body.push_str(&make_row(&row, false));
        }
        body.push_str("</w:tbl>");
    }

    let document_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>{}<w:sectPr/></w:body>
</w:document>"#,
        body
    );

    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"#;

    let rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;

    let file = File::create(&req.output_path).map_err(|e| format!("Word dosyası oluşturulamadı: {}", e))?;
    let mut zip = ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    zip.start_file("[Content_Types].xml", opts).map_err(|e| e.to_string())?;
    zip.write_all(content_types.as_bytes()).map_err(|e| e.to_string())?;

    zip.start_file("_rels/.rels", opts).map_err(|e| e.to_string())?;
    zip.write_all(rels.as_bytes()).map_err(|e| e.to_string())?;

    zip.start_file("word/document.xml", opts).map_err(|e| e.to_string())?;
    zip.write_all(document_xml.as_bytes()).map_err(|e| e.to_string())?;

    zip.finish().map_err(|e| e.to_string())?;
    Ok(req.output_path.clone())
}
