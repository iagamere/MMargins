//! Repairs Arabic text extracted from PDFs whose fonts have broken Unicode maps.

fn is_letter(c: char) -> bool {
    matches!(c, '\u{0621}'..='\u{063A}' | '\u{0641}'..='\u{064A}')
}
fn is_mark(c: char) -> bool {
    matches!(c, '\u{064B}'..='\u{0652}')
}

pub fn repair(input: &str) -> String {
    let s: Vec<char> = input.chars().collect();
    let mut out: Vec<char> = Vec::with_capacity(s.len());
    let mut i = 0;
    while i < s.len() {
        let c = s[i];
        let next = s.get(i + 1).copied();
        // A glyph with an empty ToUnicode entry comes out as "&": it is the hamza-alef when glued to Arabic.
        if c == '&' {
            let glued = next.map_or(false, |n| is_letter(n) || is_mark(n))
                || out.last().map_or(false, |&p| is_letter(p));
            out.push(if glued { 'أ' } else { '&' });
            i += 1;
            continue;
        }
        // A vowel mark pushed away from its letter: "تدر ّ" -> "تدرّ"
        if c == ' ' && next.map_or(false, is_mark) && out.last().map_or(false, |&p| is_letter(p)) {
            i += 1;
            continue;
        }
        // "ثريا (ًدون" -> "ثريًا (دون"
        if c == 'ا' && next == Some(' ') && s.get(i + 2) == Some(&'(') && s.get(i + 3) == Some(&'\u{064B}') {
            out.extend(['\u{064B}', 'ا', ' ', '(']);
            i += 4;
            continue;
        }
        // Tanween thrown past punctuation: "مرارا.)ً" -> "مرارًا.)"
        if c == 'ا' && out.last().map_or(false, |&p| is_letter(p)) {
            let mut j = i + 1;
            while j < s.len() && j <= i + 3 && matches!(s[j], '.' | '،' | ')' | '(' | ':' | '؛') {
                j += 1;
            }
            if j > i + 1 && s.get(j) == Some(&'\u{064B}') {
                out.push('\u{064B}');
                out.extend_from_slice(&s[i..j]);
                i = j + 1;
                continue;
            }
        }
        // A mark with no letter under it is drawn as an empty box: drop it
        if is_mark(c) && out.last().map_or(false, |&p| matches!(p, '.' | '،' | ')' | '(' | ':' | '؛')) {
            i += 1;
            continue;
        }
        // Tanween separated from its alef: "شيئا ً" or "يا.ً" -> "شيئًا" / "يًا."
        if c == 'ا' && out.last().map_or(false, |&p| is_letter(p)) {
            let gap = matches!(next, Some(' ') | Some('.') | Some('،'));
            if gap && s.get(i + 2) == Some(&'\u{064B}') {
                out.push('\u{064B}');
                out.push('ا');
                if next != Some(' ') {
                    out.push(next.unwrap());
                }
                i += 3;
                continue;
            }
        }
        out.push(c);
        i += 1;
    }
    out.into_iter().collect()
}

/* Minimal C ABI (no wasm-bindgen, no external crates). */
static mut BUF: Vec<u8> = Vec::new();

/// Returns a buffer of `len` bytes for the caller to write UTF-8 into.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    #[allow(static_mut_refs)]
    unsafe {
        BUF = vec![0; len];
        BUF.as_mut_ptr()
    }
}

/// Repairs the text in the buffer; returns the new length. Read it from `ptr()`.
#[no_mangle]
pub extern "C" fn run() -> usize {
    #[allow(static_mut_refs)]
    unsafe {
        BUF = repair(&String::from_utf8_lossy(&BUF)).into_bytes();
        BUF.len()
    }
}

#[no_mangle]
pub extern "C" fn ptr() -> *const u8 {
    #[allow(static_mut_refs)]
    unsafe {
        BUF.as_ptr()
    }
}

#[cfg(test)]
mod tests {
    use super::repair;
    #[test]
    fn hamza() {
        assert_eq!(repair("يمكنك &ن"), "يمكنك أن");
        assert_eq!(repair("Tom & Jerry"), "Tom & Jerry");
    }
    #[test]
    fn marks() {
        assert_eq!(repair("تدر \u{0651}"), "تدر\u{0651}");
    }
    #[test]
    fn orphan() {
        assert_eq!(repair("مرارا.)\u{064B}"), "مرار\u{064B}ا.)");
        assert_eq!(repair("نص )\u{064E}"), "نص )");
    }
    #[test]
    fn tanween() {
        assert_eq!(repair("شيئا ً"), "شيئ\u{064B}ا");
        assert_eq!(repair("يا.ً"), "ي\u{064B}ا.");
    }
}
