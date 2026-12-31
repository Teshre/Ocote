// text_decode.rs — Convierte en texto lo que se lee del disco para la vista previa
//
// No todo texto es UTF-8: el Bloc de notas y Excel en Windows guardan en UTF-16
// o en Windows-1252, y TextEdit en macOS guarda RTF.

use encoding_rs::{Encoding, UTF_16BE, UTF_16LE, WINDOWS_1252};

/// Devuelve el texto del archivo, o `None` si es binario.
pub fn decode(bytes: &[u8]) -> Option<String> {
    if let Some((encoding, bom)) = Encoding::for_bom(bytes) {
        return Some(encoding.decode_without_bom_handling(&bytes[bom..]).0.into_owned());
    }
    if looks_binary(bytes) {
        return None;
    }
    if let Ok(text) = std::str::from_utf8(bytes) {
        return Some(text.to_string());
    }
    // Un UTF-8 con algún byte dañado sigue teniendo más acentos correctos que
    // errores. En Windows-1252, en cambio, casi todos los acentos son errores.
    let lossy = String::from_utf8_lossy(bytes);
    let errors = lossy.matches('\u{FFFD}').count();
    let accents = lossy.chars().filter(|c| !c.is_ascii()).count() - errors;
    if accents > errors {
        return Some(lossy.into_owned());
    }
    Some(WINDOWS_1252.decode_without_bom_handling(bytes).0.into_owned())
}

/// Un texto no lleva bytes nulos ni más que unos pocos caracteres de control;
/// casi todos los binarios (imágenes de disco, ejecutables, ZIP) sí. Con BOM de
/// UTF-16 los nulos son normales. Basta con el principio del archivo.
pub fn looks_binary(bytes: &[u8]) -> bool {
    if matches!(Encoding::for_bom(bytes), Some((e, _)) if e == UTF_16LE || e == UTF_16BE) {
        return false;
    }
    let head = &bytes[..bytes.len().min(8192)];
    // \t \n \f \r y ESC (colores ANSI en registros) aparecen en textos normales.
    let control = head.iter().filter(|&&b| b < 0x20 && !matches!(b, 9 | 10 | 12 | 13 | 27)).count();
    head.contains(&0) || control * 50 > head.len()
}

/// Grupos de RTF que describen el documento y no son parte de su texto.
const HIDDEN_GROUPS: [&str; 11] = [
    "fonttbl", "colortbl", "stylesheet", "listtable", "listoverridetable",
    "info", "pict", "object", "header", "footer", "themedata",
];

struct Group {
    hidden: bool,
    /// Cuántos caracteres de reemplazo siguen a cada `\u` (los fija `\uc`).
    fallback: usize,
}

/// Saca el texto de un RTF, sin su formato. `None` si no es RTF.
pub fn rtf_to_text(source: &[u8]) -> Option<String> {
    if !source.starts_with(b"{\\rtf") {
        return None;
    }
    let mut out = String::new();
    let mut encoding = WINDOWS_1252;
    let mut stack: Vec<Group> = Vec::new();
    let mut group = Group { hidden: false, fallback: 1 };
    let mut skip = 0;                    // reemplazos de `\u` por saltar
    let mut bytes: Vec<u8> = Vec::new(); // texto en la codificación del archivo
    let mut utf16: Vec<u16> = Vec::new(); // `\u` seguidos: un emoji son dos
    let mut i = 0;

    macro_rules! flush {
        () => {
            if !bytes.is_empty() {
                out.push_str(&encoding.decode_without_bom_handling(&bytes).0);
                bytes.clear();
            }
            if !utf16.is_empty() {
                out.push_str(&String::from_utf16_lossy(&utf16));
                utf16.clear();
            }
        };
    }

    while i < source.len() {
        let b = source[i];
        i += 1;
        match b {
            b'{' => {
                flush!();
                skip = 0;
                stack.push(Group { hidden: group.hidden, fallback: group.fallback });
            }
            b'}' => {
                flush!();
                skip = 0;
                match stack.pop() {
                    Some(outer) => group = outer,
                    None => break,
                }
            }
            b'\r' | b'\n' => {}
            b'\\' => {
                let Some(&next) = source.get(i) else { break };
                if next == b'\'' {
                    // \'e1 → el byte 0xE1
                    let hex = source.get(i + 1..i + 3)
                        .and_then(|h| std::str::from_utf8(h).ok())
                        .and_then(|h| u8::from_str_radix(h, 16).ok());
                    i = (i + 3).min(source.len());
                    if skip > 0 {
                        skip -= 1;
                    } else if let (Some(byte), false) = (hex, group.hidden) {
                        if !utf16.is_empty() { flush!(); }
                        bytes.push(byte);
                    }
                    continue;
                }
                if !next.is_ascii_alphabetic() {
                    // \\ \{ \} son el carácter; \~ es un espacio y \<salto> un párrafo.
                    i += 1;
                    if skip > 0 { skip -= 1; continue; }
                    if next == b'*' { group.hidden = true; }
                    if group.hidden { continue; }
                    flush!();
                    match next {
                        b'\\' | b'{' | b'}' => out.push(next as char),
                        b'~' => out.push('\u{A0}'),
                        b'_' => out.push('-'),
                        b'\r' | b'\n' => out.push('\n'),
                        _ => {}
                    }
                    continue;
                }
                let start = i;
                while source.get(i).is_some_and(|c| c.is_ascii_alphabetic()) { i += 1; }
                let word = std::str::from_utf8(&source[start..i]).unwrap_or("");
                let start = i;
                if source.get(i) == Some(&b'-') { i += 1; }
                while source.get(i).is_some_and(|c| c.is_ascii_digit()) { i += 1; }
                let number = std::str::from_utf8(&source[start..i]).ok().and_then(|n| n.parse::<i64>().ok());
                if source.get(i) == Some(&b' ') { i += 1; }   // separador, no texto

                if HIDDEN_GROUPS.contains(&word) { group.hidden = true; }
                match (word, number) {
                    ("ansicpg", Some(page)) => {
                        encoding = Encoding::for_label(format!("windows-{}", page).as_bytes())
                            .unwrap_or(WINDOWS_1252);
                    }
                    ("uc", Some(n)) => group.fallback = n.clamp(0, 16) as usize,
                    // Datos binarios: se saltan completos, pueden contener llaves.
                    ("bin", Some(n)) => i = i.saturating_add(n.max(0) as usize).min(source.len()),
                    _ => {}
                }
                if group.hidden { continue; }
                if let ("u", Some(n)) = (word, number) {
                    if !bytes.is_empty() { flush!(); }
                    utf16.push(n as u16);   // los mayores a 32767 vienen negativos
                    skip = group.fallback;
                    continue;
                }
                let text = match word {
                    "par" | "line" | "row" | "sect" | "page" => "\n",
                    "tab" | "cell" => "\t",
                    "emdash" => "—",
                    "endash" => "–",
                    "bullet" => "•",
                    "lquote" => "‘",
                    "rquote" => "’",
                    "ldblquote" => "“",
                    "rdblquote" => "”",
                    _ => continue,
                };
                flush!();
                out.push_str(text);
            }
            _ if skip > 0 => skip -= 1,
            _ if group.hidden => {}
            _ => {
                if !utf16.is_empty() { flush!(); }
                bytes.push(b);
            }
        }
    }
    flush!();
    // Viñetas de las fuentes Symbol y Wingdings: sin ellas se verían como un cuadro.
    Some(out.trim_end().replace(|c| ('\u{F000}'..='\u{F0FF}').contains(&c), "•"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lee_las_codificaciones_de_windows() {
        let text = "Señor Núñez: €350\r\n";
        let utf16 = |big: bool| -> Vec<u8> {
            "\u{FEFF}".encode_utf16().chain(text.encode_utf16())
                .flat_map(|u| if big { u.to_be_bytes() } else { u.to_le_bytes() })
                .collect()
        };
        let cp1252 = WINDOWS_1252.encode(text).0.into_owned();
        let with_bom = [b"\xEF\xBB\xBF", text.as_bytes()].concat();
        for bytes in [text.as_bytes().to_vec(), with_bom, utf16(false), utf16(true), cp1252] {
            assert_eq!(decode(&bytes).as_deref(), Some(text), "{:x?}", &bytes[..4]);
        }
    }

    #[test]
    fn un_byte_danado_no_arruina_los_acentos_de_un_utf8() {
        let bytes = [("canción ".repeat(5)).as_bytes(), b"\xFF"].concat();
        assert!(decode(&bytes).unwrap().starts_with("canción canción"));
    }

    #[test]
    fn distingue_texto_de_binario() {
        assert_eq!(decode(b"").as_deref(), Some(""));
        assert_eq!(decode(b"\x1b[32mok\x1b[0m").as_deref(), Some("\x1b[32mok\x1b[0m"));
        assert_eq!(decode(b"ANDROID!\0\0\x01"), None);
        assert_eq!(decode(b"\x01\x02\x03\x04\xff\xfe\xfa"), None);
    }

    #[test]
    fn saca_el_texto_de_un_rtf() {
        let rtf = br"{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Helvetica;}}{\colortbl;\red255;}
{\*\generator Algo;}\f0\fs24 Se\'f1or \b N\u250 ?\'f1ez\b0\par
{\pict\bin4 }{}}}a \{b\} \\ \u-3913 ?\tab d\line \uc0\u-10179\u-8704 fin}";
        assert_eq!(rtf_to_text(rtf).unwrap(), "Señor Núñez\na {b} \\ •\td\n😀fin");
        assert_eq!(rtf_to_text(b"hola"), None);
        // Cortado o mal cerrado: devuelve lo que haya, sin fallar.
        for broken in [&b"{\\rtf1 hola"[..], b"{\\rtf1 hola}}}", b"{\\rtf1 hola\\", b"{\\rtf1 hola\\'"] {
            assert_eq!(rtf_to_text(broken).unwrap(), "hola");
        }
    }
}
