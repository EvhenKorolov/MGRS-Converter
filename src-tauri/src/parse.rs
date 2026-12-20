//! Разбор того, что человек реально вставляет: СК-42 с дефисами и пробелами, десятичные запятые,
//! градусы-минуты-секунды, MGRS с пробелами и кириллическими буквами-двойниками.

use crate::geo::{self, distance};
use regex::Regex;
use serde::Serialize;
use std::sync::OnceLock;

type Res<T> = Result<T, &'static str>;

#[derive(Serialize, Clone, Debug)]
pub struct Alt {
    pub sk42: String,
    pub lat: f64,
    pub lon: f64,
    pub mgrs: String,
    pub km: f64,
}

/// Готовый ответ для интерфейса: одна точка во всех системах.
#[derive(Serialize, Clone, Debug)]
pub struct Point {
    pub source: &'static str,
    pub lat: f64,
    pub lon: f64,
    pub mgrs: String,
    pub wgs: String,
    pub dms: String,
    pub sk42: String,
    pub sk42_short: String,
    pub utm: String,
    /// Сторона квадрата неточности, м (1 — обычная метровая точность).
    pub size: f64,
    pub notes: Vec<&'static str>,
    pub alts: Vec<Alt>,
}

struct Num {
    v: f64,
    /// Цифр до десятичного разделителя, вместе с ведущими нулями.
    digits: usize,
}

macro_rules! re {
    ($s:expr) => {{
        static R: OnceLock<Regex> = OnceLock::new();
        R.get_or_init(|| Regex::new($s).unwrap())
    }};
}

pub fn fmt_sk42(x: f64, y: f64) -> String {
    let p = |v: f64| {
        let v = v.round() as i64;
        format!("{:02}-{:05}", v / 100_000, v % 100_000)
    };
    format!("{}, {}", p(x), p(y))
}

fn in_area(lat: f64, lon: f64) -> bool {
    (44.0..=52.5).contains(&lat) && (22.0..=40.5).contains(&lon)
}

fn point(source: &'static str, lat: f64, lon: f64, sk: Option<(f64, f64)>) -> Res<Point> {
    let mgrs = geo::wgs_to_mgrs(lat, lon).ok_or("polar")?;
    let u = geo::wgs_to_utm(lat, lon).ok_or("polar")?;
    let sk = sk.or_else(|| geo::wgs_to_sk42(lat, lon, None));
    let short = |v: f64| v.round() as i64 % 100_000;
    Ok(Point {
        source,
        lat,
        lon,
        mgrs,
        wgs: format!("{lat:.6}, {lon:.6}"),
        dms: format!("{} {}", geo::dms(lat, 'N', 'S'), geo::dms(lon, 'E', 'W')),
        sk42: sk.map(|(x, y)| fmt_sk42(x, y)).unwrap_or_default(),
        sk42_short: sk.map(|(x, y)| format!("{:05}, {:05}", short(x), short(y))).unwrap_or_default(),
        utm: format!("{:02}{} {:.0} {:.0}", u.zone, u.band, (u.e + 1e-6).floor(), (u.n + 1e-6).floor()),
        size: 1.0,
        notes: if in_area(lat, lon) { vec![] } else { vec!["outside"] },
        alts: vec![],
    })
}

pub fn from_latlon(lat: f64, lon: f64) -> Res<Point> {
    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return Err("wgs_range");
    }
    point("wgs", lat, lon, None)
}

/// Буквы, которые в кириллице выглядят как латинские. «У» на месте пояса — это U, дальше — Y.
fn latin(s: &str) -> String {
    let mut first = true;
    s.chars()
        .map(|c| {
            let r = match c {
                'А' => 'A',
                'В' => 'B',
                'С' => 'C',
                'Е' => 'E',
                'Н' => 'H',
                'К' => 'K',
                'М' => 'M',
                'Р' => 'P',
                'Т' => 'T',
                'Х' => 'X',
                'І' => 'I',
                'О' => 'O',
                'У' if first => 'U',
                'У' => 'Y',
                c => c,
            };
            if r.is_alphabetic() {
                first = false;
            }
            r
        })
        .collect()
}

fn parse_mgrs(t: &str) -> Res<Point> {
    let s: String = latin(t).chars().filter(|c| !c.is_whitespace() && !"-,.;".contains(*c)).collect();
    let m = geo::mgrs_to_wgs(&s)?;
    let mut p = point("mgrs", m.lat, m.lon, None)?;
    p.mgrs = m.text;
    p.size = m.size;
    if m.size > 1.0 {
        p.notes.push("square");
    }
    Ok(p)
}

/// Градусы, минуты, секунды в любом оформлении, полушария — латиницей или «пн. ш. / сх. д.».
fn parse_dms(t: &str) -> Res<Point> {
    let mut s = t.to_string();
    for (r, to) in [
        (re!(r"ПН\.?\s*Ш\.?|С\.?\s*Ш\.?"), " N "),
        (re!(r"ПД\.?\s*Ш\.?|Ю\.?\s*Ш\.?"), " S "),
        (re!(r"СХ\.?\s*Д\.?|В\.?\s*Д\.?"), " E "),
        (re!(r"ЗХ\.?\s*Д\.?|З\.?\s*Д\.?"), " W "),
    ] {
        s = r.replace_all(&s, to).into_owned();
    }
    let hemi: Vec<char> = s.chars().filter(|c| c.is_alphabetic()).collect();
    if hemi.iter().any(|c| !"NSEW".contains(*c)) || !matches!(hemi.len(), 0 | 2) {
        return Err("format");
    }
    // (значение, минус, стоит ли за числом знак градуса)
    let mut nums: Vec<(f64, bool, bool)> = vec![];
    for m in re!(r"\d+(?:[.,]\d+)?").find_iter(&s) {
        let before: Vec<char> = s[..m.start()].chars().rev().take(2).collect();
        let neg = before.first() == Some(&'-') && !before.get(1).is_some_and(|c| c.is_ascii_digit());
        let deg = s[m.end()..].trim_start().starts_with('°');
        nums.push((m.as_str().replace(',', ".").parse().map_err(|_| "number")?, neg, deg));
    }
    let marks: Vec<usize> = nums.iter().enumerate().filter(|(_, n)| n.2).map(|(i, _)| i).collect();
    let cut = match marks[..] {
        [0, k] => k,
        [] if matches!(nums.len(), 2 | 4 | 6) => nums.len() / 2,
        _ => return Err("format"),
    };
    let angle = |g: &[(f64, bool, bool)]| -> Res<f64> {
        if !(1..=3).contains(&g.len()) || g[1..].iter().any(|n| n.0 >= 60.0 || n.1) {
            return Err("dms_range");
        }
        // дробной может быть только последняя часть
        if g[..g.len() - 1].iter().any(|n| n.0.fract() != 0.0) {
            return Err("dms_range");
        }
        let v = g.iter().rev().fold(0.0, |acc, n| acc / 60.0 + n.0);
        Ok(if g[0].1 { -v } else { v })
    };
    let (mut a, mut b) = (angle(&nums[..cut])?, angle(&nums[cut..])?);
    if let [h1, h2] = hemi[..] {
        if "SW".contains(h1) {
            a = -a.abs();
        }
        if "SW".contains(h2) {
            b = -b.abs();
        }
        match ("NS".contains(h1), "NS".contains(h2)) {
            (true, false) => {}
            (false, true) => std::mem::swap(&mut a, &mut b),
            _ => return Err("format"),
        }
    }
    from_latlon(a, b)
}

/// Делит строку на две координаты, отличая запятую-разделитель от десятичной.
fn split_pair(s: &str) -> Option<[String; 2]> {
    let two = |v: Vec<&str>| -> Option<[String; 2]> {
        let v: Vec<String> = v.iter().map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect();
        v.try_into().ok()
    };
    if s.contains(';') {
        return two(s.split(';').collect());
    }
    let sep = re!(r"\s+,\s*|,\s+");
    if sep.find_iter(s).count() == 1 {
        return two(sep.split(s).collect());
    }
    let words: Vec<&str> = s.split_whitespace().collect();
    match words.len() {
        1 => {
            let c: Vec<&str> = s.split(',').collect();
            match c.len() {
                2 => two(c),
                4 => Some([format!("{}.{}", c[0], c[1]), format!("{}.{}", c[2], c[3])]),
                _ => None,
            }
        }
        2 => two(words),
        n if n % 2 == 0 => Some([words[..n / 2].join(" "), words[n / 2..].join(" ")]),
        _ => None,
    }
}

fn number(t: &str) -> Res<Num> {
    let t = t.trim().replace(',', ".");
    // 54-90149, 54 90149, 5 490 149 — группы цифр одного числа, а не минус
    let t = if re!(r"^\d{1,2}[- ]\d{5}(\.\d+)?$|^\d{1,3}( \d{3})+(\.\d+)?$").is_match(&t) {
        t.replace(['-', ' '], "")
    } else {
        t
    };
    if !re!(r"^[+-]?\d+(\.\d+)?$").is_match(&t) {
        return Err("number");
    }
    let digits = t.trim_start_matches(['+', '-']).split('.').next().unwrap_or("").len();
    Ok(Num { v: t.parse().map_err(|_| "number")?, digits })
}

fn full_sk42(a: f64, b: f64, fixed: bool) -> Res<Point> {
    let direct = geo::sk42_to_wgs(a, b).map(|g| (a, b, g));
    let turned = if fixed { None } else { geo::sk42_to_wgs(b, a).map(|g| (b, a, g)) };
    let good = |c: &(f64, f64, (f64, f64))| {
        let (lat, lon) = c.2;
        in_area(lat, lon)
    };
    let swap = !direct.as_ref().is_some_and(good) && (turned.as_ref().is_some_and(good) || direct.is_none());
    let (x, y, (lat, lon)) = if swap { turned } else { direct }.ok_or("sk42_range")?;
    let mut p = point("sk42", lat, lon, Some((x, y)))?;
    if swap {
        p.notes.push("swapped");
    }
    Ok(p)
}

/// Сокращённые координаты повторяются каждые 100 км — берём ближайшую к району работ, остальные предлагаем.
fn short_sk42(a: &Num, b: &Num, anchor: (f64, f64)) -> Res<Point> {
    if a.digits != b.digits || !(3..=5).contains(&a.digits) || a.v < 0.0 || b.v < 0.0 {
        return Err("short_digits");
    }
    let scale = 10f64.powi(5 - a.digits as i32);
    let (x0, y0) = (a.v * scale, b.v * scale);
    let (_, ay) = geo::wgs_to_sk42(anchor.0, anchor.1, None).ok_or("anchor")?;
    let home = (ay / 1e6) as i64;
    let mut found: Vec<(f64, f64, f64, (f64, f64))> = vec![];
    for z in (home - 1).max(1)..=(home + 1).min(60) {
        let Some((ax, ay)) = geo::wgs_to_sk42(anchor.0, anchor.1, Some(z as u32)) else { continue };
        let (kx, ky) = (((ax - x0) / 1e5).round(), ((ay - z as f64 * 1e6 - y0) / 1e5).round());
        for dx in -1..=1 {
            for dy in -1..=1 {
                let (x, e) = (x0 + (kx + dx as f64) * 1e5, y0 + (ky + dy as f64) * 1e5);
                if !(0.0..1e6).contains(&e) {
                    continue;
                }
                let y = z as f64 * 1e6 + e;
                let Some(g) = geo::sk42_to_wgs(x, y) else { continue };
                // у края зоны местность уже относится к соседней — лишние варианты не нужны
                if (g.1 / 6.0).floor() as i64 + 1 == z {
                    found.push((distance(anchor, g), x, y, g));
                }
            }
        }
    }
    found.sort_by(|a, b| a.0.total_cmp(&b.0));
    let (_, x, y, (lat, lon)) = *found.first().ok_or("sk42_range")?;
    let mut p = point("short", lat, lon, Some((x, y)))?;
    p.size = scale;
    p.notes.push("by_area");
    if scale > 1.0 {
        p.notes.push("rounded");
    }
    p.alts = found[1..]
        .iter()
        .take(4)
        .filter_map(|(d, x, y, (lat, lon))| {
            let mgrs = geo::wgs_to_mgrs(*lat, *lon)?;
            Some(Alt { sk42: fmt_sk42(*x, *y), lat: *lat, lon: *lon, mgrs, km: d / 1000.0 })
        })
        .collect();
    Ok(p)
}

/// `fmt`: auto, sk42, short, wgs, mgrs.
pub fn parse(text: &str, fmt: &str, anchor: (f64, f64)) -> Res<Point> {
    let mut t = text.trim().to_uppercase();
    for (from, to) in [
        ("\u{a0}", " "),
        ("\u{2009}", " "),
        ("\u{202f}", " "),
        ("−", "-"),
        ("–", "-"),
        ("—", "-"),
        ("’", "'"),
        ("′", "'"),
        ("‘", "'"),
        ("''", "\""),
        ("″", "\""),
        ("”", "\""),
        ("“", "\""),
        ("º", "°"),
        ("\t", ";"),
        ("|", ";"),
        ("/", ";"),
        ("(", " "),
        (")", " "),
    ] {
        t = t.replace(from, to);
    }
    let t = re!(r"^\s*(?:MGRS|WGS[- ]?84|[СCS][КK][- ]?42)\s*[:=]?\s*").replace(&t, "");
    let t = t.trim().trim_end_matches([',', ';', '.']).trim();
    if t.is_empty() {
        return Err("empty");
    }
    let looks_mgrs = re!(r"^\d{1,2}\s*-?[A-Z]\s*-?[A-Z]\s*[A-Z][\d\s,-]*$").is_match(&latin(t));
    if fmt == "mgrs" || (fmt == "auto" && looks_mgrs) {
        return parse_mgrs(t);
    }
    if looks_mgrs {
        return Err("is_mgrs");
    }

    // подписи: X= / Y=, LAT / LON
    let y_first = re!(r"^[YУ]\s*[=:]").is_match(t);
    let labelled = y_first || re!(r"^[XХ]\s*[=:]").is_match(t);
    let t = re!(r"(?:LATITUDE|LONGITUDE|LAT|LON|LNG)\s*[=:]?|[XХYУ]\s*[=:]").replace_all(t, " ");
    let t = t.trim();

    if matches!(fmt, "auto" | "wgs") && re!(r#"[°'"\p{L}]"#).is_match(t) {
        return parse_dms(t);
    }
    let pair = split_pair(t).ok_or("format")?;
    let (a, b) = match (number(&pair[0]), number(&pair[1])) {
        (Ok(a), Ok(b)) => (a, b),
        // «49 32 17, 37 55 02» без значков
        _ if matches!(fmt, "auto" | "wgs") && re!(r"^[\d\s.,;+-]+$").is_match(t) => {
            return parse_dms(&pair.join(" ; "));
        }
        _ => return Err("number"),
    };
    let (a, b) = if y_first { (b, a) } else { (a, b) };
    match fmt {
        "wgs" => from_latlon(a.v, b.v),
        "sk42" => full_sk42(a.v, b.v, labelled),
        "short" => short_sk42(&a, &b, anchor),
        _ if a.v.abs() <= 90.0 && b.v.abs() <= 180.0 && a.digits <= 3 && b.digits <= 3 => from_latlon(a.v, b.v),
        _ if a.v >= 1e6 && b.v >= 1e6 => full_sk42(a.v, b.v, labelled),
        _ if (3..=5).contains(&a.digits) && (3..=5).contains(&b.digits) => short_sk42(&a, &b, anchor),
        _ if a.digits <= 3 && b.digits <= 3 => Err("wgs_range"),
        _ => Err("unknown"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const HERE: (f64, f64) = (49.538211, 37.917226);
    const M: &str = "37U DQ 21660 87852";

    fn ok(s: &str) -> Point {
        parse(s, "auto", HERE).unwrap_or_else(|e| panic!("{s}: {e}"))
    }

    #[test]
    fn sk42_in_any_spelling() {
        for s in [
            "54-90149, 74-21743",
            "54-90149 74-21743",
            "5490149,7421743",
            "5490149 7421743",
            "54 90149 74 21743",
            "54 90149, 74 21743",
            "5 490 149; 7 421 743",
            "54–90149, 74–21743",
            "X=5490149 Y=7421743",
            "Y: 7421743, X: 5490149",
            "Х=54-90149; У=74-21743",
            "СК-42: 54-90149, 74-21743",
            "5490149,0 7421743,0",
        ] {
            let p = ok(s);
            assert_eq!((p.mgrs.as_str(), p.source), (M, "sk42"), "{s}");
            assert_eq!(p.sk42, "54-90149, 74-21743");
        }
    }

    #[test]
    fn swapped_axes_are_fixed() {
        // прежняя версия показывала Финляндию (66.9, 26.8)
        let p = ok("74-21743, 54-90149");
        assert_eq!(p.mgrs, M);
        assert!(p.notes.contains(&"swapped"));
    }

    #[test]
    fn short_uses_area() {
        // прежняя версия показывала Румынию (45.78, 26.85)
        let p = ok("90149, 21743");
        assert_eq!((p.mgrs.as_str(), p.sk42.as_str()), (M, "54-90149, 74-21743"));
        assert_eq!(p.alts.len(), 4);
        assert!(p.alts.iter().all(|a| a.km > 50.0));
        assert_eq!(ok("9014 2174").size, 10.0);
        // другой район — другая точка
        let k = parse("90123, 25111", "auto", (50.45, 30.52)).unwrap();
        assert_eq!(k.sk42, "55-90123, 63-25111");
        // рядом с границей зон 6 и 7
        let z = parse("50000, 85000", "short", (48.75, 35.99)).unwrap();
        assert!(distance((48.75, 35.99), (z.lat, z.lon)) < 75_000.0);
        assert_eq!(parse("9014, 21743", "auto", HERE).unwrap_err(), "short_digits");
    }

    #[test]
    fn degrees_in_any_spelling() {
        for s in [
            "49.538211, 37.917226",
            "49.538211 37.917226",
            "49,538211 37,917226",
            "49,538211, 37,917226",
            "49,538211,37,917226",
            "49.538211N 37.917226E",
            "37.917226E, 49.538211N",
            "N49.538211 E37.917226",
            "49.538211° пн.ш., 37.917226° сх.д.",
            "WGS-84: 49.538211, 37.917226",
            "lat: 49.538211, lon: 37.917226",
            "(49.538211, 37.917226)",
        ] {
            let p = ok(s);
            assert!((p.lat - HERE.0).abs() < 1e-9 && (p.lon - HERE.1).abs() < 1e-9, "{s}: {} {}", p.lat, p.lon);
        }
        for s in [
            "49°32'17.6\"N 37°55'02.0\"E",
            "49°32′17,6″ 37°55′02″",
            "49 32 17.6, 37 55 02",
            "49 32 17.6 37 55 02",
            "N 49 32 17.6 E 37 55 02",
        ] {
            let p = ok(s);
            assert!((p.lat - 49.538222).abs() < 1e-5 && (p.lon - 37.917222).abs() < 1e-5, "{s}: {} {}", p.lat, p.lon);
        }
    }

    #[test]
    fn minus_survives() {
        // прежняя версия теряла минус и уводила точку в другое полушарие
        assert_eq!(ok("-33.8688, 151.2093").mgrs, "56H LH 34368 50948");
        assert_eq!(ok("33°52'07.7\"S 151°12'33.5\"E").mgrs[..6], *"56H LH");
        assert!(ok("40.7128 -74.006").lon < 0.0);
        assert_eq!(parse("95, 200", "auto", HERE).unwrap_err(), "wgs_range");
        assert_eq!(ok("-33.8688, 151.2093").notes, vec!["outside"]);
    }

    #[test]
    fn mgrs_in_any_spelling() {
        for s in [
            "37U DQ 21660 87852",
            "37UDQ2166087852",
            "37u dq 21660 87852",
            "37У DQ 21660 87852",
            "MGRS: 37U DQ 21660 87852",
            "37U-DQ-21660-87852",
        ] {
            let p = ok(s);
            assert_eq!(p.mgrs, M, "{s}");
            assert!((p.lat - HERE.0).abs() < 1e-5);
        }
        // UTM и MGRS показывают один и тот же метр
        assert_eq!(ok("37U DQ 21661 87853").utm, "37U 421661 5487853");
        let p = ok("37U DQ 216 878");
        assert_eq!((p.mgrs.as_str(), p.size), ("37U DQ 216 878", 100.0));
    }

    #[test]
    fn everything_reads_back() {
        let p = ok("54-90149, 74-21743");
        for s in [&p.mgrs, &p.wgs, &p.dms, &p.sk42, &p.sk42_short] {
            let q = ok(s);
            assert!(distance((p.lat, p.lon), (q.lat, q.lon)) < 3.0, "{s}");
        }
    }

    #[test]
    fn garbage_is_an_error() {
        for s in [
            "", "   ", "привіт", "49.5", "1 2 3", "95, 200", "49°75' 37°10'", "99999999 1", "37U DQ 123", ",", "-", "°",
            "é€😀", "N E", "49N 50N",
        ] {
            for f in ["auto", "sk42", "short", "wgs", "mgrs"] {
                assert!(parse(s, f, HERE).is_err(), "{f}: {s}");
            }
        }
    }
}
