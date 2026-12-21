//! Splits a T-SQL script into the batches separated by `GO`.
//!
//! `GO` is not T-SQL: it is a command for the client (sqlcmd, SSMS), which sends the text before it
//! to the server as one batch. It must be alone on its line, optionally followed by a repeat count
//! (`GO 5` runs the batch five times) and a `--` comment. A `GO` inside a string, a quoted or
//! bracketed identifier, or a block comment is ordinary text.

/// One batch of a script.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Batch<'a> {
    /// The batch text, exactly as it appears in the script.
    pub sql: &'a str,
    /// Lines of the script before this batch, so a server line number (which counts from the
    /// batch's first line) can be reported against the whole script.
    pub line_offset: u32,
    /// How many times to run it (the count after `GO`; 1 without one).
    pub repeat: u32,
}

#[derive(Clone, Copy, PartialEq)]
enum State {
    Normal,
    /// Inside `/* */`, which nests in T-SQL.
    Comment(u32),
    Single,
    Double,
    Bracket,
}

/// A script cut at its `GO` lines, keeping the separators (for rewriting a script batch by batch).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Piece<'a> {
    /// Text between separators (may be blank), with the number of script lines before it.
    Sql { sql: &'a str, line_offset: u32 },
    /// A `GO` line, without its line ending, and its repeat count.
    Go { line: &'a str, repeat: u32 },
}

/// `script` as alternating text and `GO` lines, in order; joined back together they are the script.
pub fn split_pieces(script: &str) -> Vec<Piece<'_>> {
    let mut pieces = Vec::new();
    let mut state = State::Normal;
    let mut start = 0usize;
    let mut start_line = 0u32;
    let mut pos = 0usize;
    let mut line_no = 0u32;
    for line in script.split_inclusive('\n') {
        let next = pos + line.len();
        if let (State::Normal, Some(repeat)) = (state, go_count(line)) {
            pieces.push(Piece::Sql { sql: &script[start..pos], line_offset: start_line });
            pieces.push(Piece::Go { line: line.trim_end_matches(['\r', '\n']), repeat });
            start = next;
            start_line = line_no + 1;
        } else {
            state = scan_line(line, state);
        }
        pos = next;
        line_no += 1;
    }
    pieces.push(Piece::Sql { sql: &script[start..], line_offset: start_line });
    pieces
}

/// The batches of `script`, in order. Blank batches are left out, so a script that is only
/// separators yields nothing. A script without `GO` is one batch.
pub fn split_batches(script: &str) -> Vec<Batch<'_>> {
    let pieces = split_pieces(script);
    let mut batches = Vec::new();
    for (i, piece) in pieces.iter().enumerate() {
        let Piece::Sql { sql, line_offset } = piece else { continue };
        let repeat = match pieces.get(i + 1) {
            Some(Piece::Go { repeat, .. }) => *repeat,
            _ => 1,
        };
        if !sql.trim().is_empty() && repeat > 0 {
            batches.push(Batch { sql, line_offset: *line_offset, repeat });
        }
    }
    batches
}

/// The repeat count if `line` is a `GO` separator.
fn go_count(line: &str) -> Option<u32> {
    let mut rest = line.trim();
    if let Some(i) = rest.find("--") {
        rest = rest[..i].trim_end();
    }
    let rest = rest.strip_suffix(';').unwrap_or(rest).trim_end();
    let head = rest.get(..2)?;
    if !head.eq_ignore_ascii_case("go") {
        return None;
    }
    let tail = &rest[2..];
    if tail.is_empty() {
        return Some(1);
    }
    if !tail.starts_with(char::is_whitespace) {
        return None;
    }
    let count = tail.trim_start();
    if count.is_empty() || !count.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    count.parse().ok()
}

/// The lexical state after `line`, given the state at its start.
fn scan_line(line: &str, mut state: State) -> State {
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let c = bytes[i];
        let next = bytes.get(i + 1).copied();
        match state {
            State::Normal => match c {
                b'-' if next == Some(b'-') => return state,
                b'/' if next == Some(b'*') => {
                    state = State::Comment(1);
                    i += 1;
                }
                b'\'' => state = State::Single,
                b'"' => state = State::Double,
                b'[' => state = State::Bracket,
                _ => {}
            },
            State::Comment(depth) => {
                if c == b'/' && next == Some(b'*') {
                    state = State::Comment(depth + 1);
                    i += 1;
                } else if c == b'*' && next == Some(b'/') {
                    state = if depth == 1 { State::Normal } else { State::Comment(depth - 1) };
                    i += 1;
                }
            }
            // A doubled quote is an escaped one: it closes and reopens, which lands in the same state.
            State::Single => {
                if c == b'\'' {
                    state = State::Normal;
                }
            }
            State::Double => {
                if c == b'"' {
                    state = State::Normal;
                }
            }
            State::Bracket => {
                if c == b']' {
                    if next == Some(b']') {
                        i += 1;
                    } else {
                        state = State::Normal;
                    }
                }
            }
        }
        i += 1;
    }
    state
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(script: &str) -> Vec<&str> {
        split_batches(script).into_iter().map(|b| b.sql.trim()).collect()
    }

    #[test]
    fn script_without_go_is_one_batch() {
        let script = "SELECT 1;\nSELECT 2;";
        assert_eq!(split_batches(script), vec![Batch { sql: script, line_offset: 0, repeat: 1 }]);
    }

    #[test]
    fn splits_on_go_lines() {
        assert_eq!(texts("CREATE TABLE t (id int)\nGO\nINSERT t VALUES (1)\ngo\nSELECT * FROM t"), vec![
            "CREATE TABLE t (id int)",
            "INSERT t VALUES (1)",
            "SELECT * FROM t"
        ]);
    }

    #[test]
    fn accepts_case_spacing_crlf_comment_and_semicolon() {
        assert_eq!(texts("SELECT 1\r\n  Go  \r\nSELECT 2\r\nGO -- next\r\nSELECT 3\r\nGO;\r\nSELECT 4"), vec!["SELECT 1", "SELECT 2", "SELECT 3", "SELECT 4"]);
    }

    #[test]
    fn go_with_a_count_repeats_the_batch() {
        let b = split_batches("INSERT t DEFAULT VALUES\nGO 3\nSELECT 1\nGO 0\nSELECT 2");
        assert_eq!(b.iter().map(|b| (b.sql.trim(), b.repeat)).collect::<Vec<_>>(), vec![("INSERT t DEFAULT VALUES", 3), ("SELECT 2", 1)]);
    }

    #[test]
    fn skips_blank_batches() {
        assert_eq!(texts("GO\n\nGO\nSELECT 1\nGO\nGO\n"), vec!["SELECT 1"]);
        assert!(split_batches("GO").is_empty());
    }

    #[test]
    fn line_offsets_count_script_lines() {
        let b = split_batches("SELECT 1\nGO\n\nSELECT 2\nSELECT oops\nGO\nSELECT 3");
        assert_eq!(b.iter().map(|b| b.line_offset).collect::<Vec<_>>(), vec![0, 2, 6]);
        // Line 3 of the second batch is line 5 of the script.
        assert_eq!(b[1].sql.lines().nth(2), Some("SELECT oops"));
    }

    #[test]
    fn go_inside_text_is_not_a_separator() {
        assert_eq!(texts("SELECT 'a\nGO\nb'").len(), 1);
        assert_eq!(texts("SELECT 'it''s\nGO\n'").len(), 1);
        assert_eq!(texts("/* outer /* inner */\nGO\n*/ SELECT 1").len(), 1);
        assert_eq!(texts("SELECT [a]]\nGO\n] FROM t").len(), 1);
        assert_eq!(texts("SELECT \"x\nGO\n\" FROM t").len(), 1);
        // Closed on the same line, so the GO after it counts.
        assert_eq!(texts("SELECT 'a' -- it's\nGO\nSELECT /* x */ 2").len(), 2);
    }

    #[test]
    fn only_a_lone_go_counts() {
        assert_eq!(texts("SELECT 1\nGOTO done\nGO now\nGO 2x\nSELECT go\ndone:").len(), 1);
    }
}
