// spreadsheet.rs — Lee hojas de cálculo para la vista previa
//
// Devuelve una hoja a la vez, ya convertida a texto. Solo lee valores: las
// fórmulas llegan con el último resultado que guardó el programa que hizo el
// archivo, y las macros nunca se ejecutan.

use calamine::{open_workbook_auto, Data, Reader, SheetVisible};
use serde::Serialize;
use std::path::Path;

/// Lo que cabe leer en un panel lateral. Más celdas harían lenta la interfaz.
const MAX_ROWS: usize = 1000;
const MAX_COLS: usize = 50;

/// Un ZIP pequeño puede contener gigabytes al descomprimirse y agotar la memoria.
const MAX_UNZIPPED_SIZE: u64 = 200 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct Sheet {
    /// Nombres de las hojas visibles, en orden.
    pub names: Vec<String>,
    /// Celdas de la hoja pedida, recortadas a MAX_ROWS x MAX_COLS.
    pub rows: Vec<Vec<String>>,
    /// Posición de la primera celda con datos (desde 0): una hoja puede empezar en C5.
    pub first_row: u32,
    pub first_col: u32,
    /// Hay más filas o columnas de las que se devuelven.
    pub truncated: bool,
}

/// Rechaza los archivos basados en ZIP (docx, xlsx, ods) que al abrirse ocuparían
/// demasiada memoria. Lo que no es un ZIP, como un .xls, pasa sin revisar.
pub fn check_unzipped_size(path: &Path) -> Result<(), String> {
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let Ok(mut zip) = zip::ZipArchive::new(file) else { return Ok(()) };
    let mut total: u64 = 0;
    for i in 0..zip.len() {
        // `by_index_raw` lee solo el índice del ZIP: no descomprime nada.
        total = total.saturating_add(zip.by_index_raw(i).map_err(|e| e.to_string())?.size());
    }
    if total > MAX_UNZIPPED_SIZE {
        return Err(format!("El contenido es demasiado grande para la vista previa ({} MB).", total / 1_048_576));
    }
    Ok(())
}

/// Convierte una celda en el texto que se muestra.
fn cell_text(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        Data::String(s) | Data::DurationIso(s) => s.clone(),
        Data::DateTimeIso(s) => s.replacen('T', " ", 1),   // así las guarda ods
        Data::Int(n) => n.to_string(),
        Data::Float(n) => number_text(*n),
        Data::Bool(b) => if *b { "TRUE" } else { "FALSE" }.to_string(),
        Data::Error(e) => e.to_string(),
        Data::DateTime(d) => match (d.is_duration(), d.as_datetime()) {
            (false, Some(date)) => {
                // Llega como «2026-12-30 09:30:00». Excel guarda fecha y hora
                // juntas: se omite la parte que no se usó.
                let text = date.to_string();
                let range = if d.as_f64() < 1.0 { 11..16 }
                    else if d.as_f64().fract() == 0.0 { 0..10 }
                    else { 0..16 };
                text.get(range).unwrap_or(&text).to_string()
            }
            _ => {
                let minutes = (d.as_f64() * 24.0 * 60.0).round() as i64;
                format!("{}:{:02}", minutes / 60, (minutes % 60).abs())
            }
        },
    }
}

/// Excel muestra 15 cifras: 0.1 + 0.2 se lee 0.3 y no 0.30000000000000004.
fn number_text(n: f64) -> String {
    format!("{:.14e}", n).parse::<f64>().unwrap_or(n).to_string()
}

fn read_sheet(path: &Path, index: usize) -> Result<Sheet, String> {
    check_unzipped_size(path)?;
    let mut book = open_workbook_auto(path).map_err(|e| e.to_string())?;
    let names: Vec<String> = book.sheets_metadata().iter()
        .filter(|s| s.visible == SheetVisible::Visible)
        .map(|s| s.name.clone())
        .collect();
    let name = names.get(index).ok_or("El archivo no tiene hojas visibles.")?;
    let range = book.worksheet_range(name).map_err(|e| e.to_string())?;
    let (first_row, first_col) = range.start().unwrap_or((0, 0));
    let rows = range.rows().take(MAX_ROWS)
        .map(|row| row.iter().take(MAX_COLS).map(cell_text).collect())
        .collect();
    Ok(Sheet {
        rows,
        first_row,
        first_col,
        truncated: range.height() > MAX_ROWS || range.width() > MAX_COLS,
        names,
    })
}

/// Comando Tauri: leer una hoja de un archivo xlsx, xlsm, xlsb, xls u ods.
/// `async` lo saca del hilo principal: un archivo grande no congela la ventana.
#[tauri::command(async)]
pub fn read_spreadsheet(
    path:      String,
    sheet:     usize,
    shell_id:  Option<String>,
    pty_state: tauri::State<crate::pty::PtyState>,
) -> Result<Sheet, String> {
    let p = crate::fs_explorer::check_path_for_shell(&path, shell_id.as_deref(), &pty_state)?;
    crate::fs_explorer::check_media_size(&p)?;
    read_sheet(&p, sheet)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> std::path::PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/ui/fixtures").join(name)
    }

    #[test]
    fn lee_las_mismas_celdas_en_los_tres_formatos() {
        for name in ["ventas.xlsx", "ventas.xls", "ventas.ods"] {
            let sheet = read_sheet(&fixture(name), 0).unwrap();
            // La hoja oculta no aparece.
            assert_eq!(sheet.names, ["Órdenes", "Vacía", "Larga"], "{}", name);
            assert_eq!((sheet.first_row, sheet.first_col), (1, 1), "{}", name);
            assert_eq!(sheet.rows[0], ["Cliente", "Fecha", "Total", "Pagado"], "{}", name);
            assert_eq!(sheet.rows[1], ["Núñez", "2026-12-30", "0.3", "TRUE"], "{}", name);
            assert!(!sheet.truncated);
        }
    }

    #[test]
    fn recorta_hojas_largas_y_acepta_las_vacias() {
        let empty = read_sheet(&fixture("ventas.xlsx"), 1).unwrap();
        assert!(empty.rows.is_empty() && !empty.truncated);
        let long = read_sheet(&fixture("ventas.xlsx"), 2).unwrap();
        assert_eq!(long.rows.len(), MAX_ROWS);
        assert!(long.truncated);
        assert!(read_sheet(&fixture("ventas.xlsx"), 9).is_err());
    }

    #[test]
    fn un_archivo_que_no_es_hoja_de_calculo_da_error() {
        assert!(read_sheet(&fixture("documento.pdf"), 0).is_err());
    }

    #[test]
    fn rechaza_un_zip_que_crece_demasiado() {
        use std::io::Write;
        let path = std::env::temp_dir().join(format!("ocote-bomba-{}.xlsx", std::process::id()));
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        zip.start_file("hoja.xml", options).unwrap();
        let block = vec![0u8; 1_048_576];
        for _ in 0..201 { zip.write_all(&block).unwrap(); }
        zip.finish().unwrap();
        let small = std::fs::metadata(&path).unwrap().len() < 1_048_576;
        let result = read_sheet(&path, 0);
        std::fs::remove_file(&path).unwrap();
        assert!(small);
        assert!(result.unwrap_err().contains("demasiado grande"));
    }
}
