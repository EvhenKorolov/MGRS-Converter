//! Геодезическое ядро: поперечный Меркатор, СК-42 ⇄ WGS-84, MGRS.
//! Сдвиг датума — EPSG:5044 «Pulkovo 1942 to WGS 84 (20)» (ГОСТ), заявленная точность 3 м.

const WGS_A: f64 = 6_378_137.0;
const WGS_F: f64 = 1.0 / 298.257_223_563;
const KRASS_A: f64 = 6_378_245.0;
const KRASS_F: f64 = 1.0 / 298.3;

/// Ряды Крюгера до n⁴: погрешность в пределах зоны меньше миллиметра.
struct Tm {
    a: f64,
    e: f64,
    k0: f64,
    alpha: [f64; 4],
    beta: [f64; 4],
}

impl Tm {
    fn new(a: f64, f: f64, k0: f64) -> Self {
        let n = f / (2.0 - f);
        let (n2, n3, n4) = (n * n, n * n * n, n * n * n * n);
        Tm {
            a: a / (1.0 + n) * (1.0 + n2 / 4.0 + n4 / 64.0),
            e: (f * (2.0 - f)).sqrt(),
            k0,
            alpha: [
                n / 2.0 - 2.0 / 3.0 * n2 + 5.0 / 16.0 * n3 + 41.0 / 180.0 * n4,
                13.0 / 48.0 * n2 - 3.0 / 5.0 * n3 + 557.0 / 1440.0 * n4,
                61.0 / 240.0 * n3 - 103.0 / 140.0 * n4,
                49561.0 / 161280.0 * n4,
            ],
            beta: [
                n / 2.0 - 2.0 / 3.0 * n2 + 37.0 / 96.0 * n3 - 1.0 / 360.0 * n4,
                1.0 / 48.0 * n2 + 1.0 / 15.0 * n3 - 437.0 / 1440.0 * n4,
                17.0 / 480.0 * n3 - 37.0 / 840.0 * n4,
                4397.0 / 161280.0 * n4,
            ],
        }
    }

    /// Широта и разность долгот (рад) → (север, восток) без ложных сдвигов.
    fn forward(&self, lat: f64, dlon: f64) -> (f64, f64) {
        let t = (lat.sin().atanh() - self.e * (self.e * lat.sin()).atanh()).sinh();
        let xi = t.atan2(dlon.cos());
        let eta = (dlon.sin() / (1.0 + t * t).sqrt()).atanh();
        let (mut x, mut y) = (xi, eta);
        for (i, c) in self.alpha.iter().enumerate() {
            let j = 2.0 * (i + 1) as f64;
            x += c * (j * xi).sin() * (j * eta).cosh();
            y += c * (j * xi).cos() * (j * eta).sinh();
        }
        (self.k0 * self.a * x, self.k0 * self.a * y)
    }

    fn inverse(&self, north: f64, east: f64) -> (f64, f64) {
        let (xi, eta) = (north / (self.k0 * self.a), east / (self.k0 * self.a));
        let (mut x, mut y) = (xi, eta);
        for (i, c) in self.beta.iter().enumerate() {
            let j = 2.0 * (i + 1) as f64;
            x -= c * (j * xi).sin() * (j * eta).cosh();
            y -= c * (j * xi).cos() * (j * eta).sinh();
        }
        let chi = (x.sin() / y.cosh()).clamp(-1.0, 1.0).asin();
        let dlon = y.sinh().atan2(x.cos());
        // конформная широта → геодезическая
        let psi = chi.sin().atanh();
        let mut lat = chi;
        for _ in 0..12 {
            let next = (psi + self.e * (self.e * lat.sin()).atanh()).tanh().asin();
            let done = (next - lat).abs() < 1e-14;
            lat = next;
            if done {
                break;
            }
        }
        (lat, dlon)
    }
}

fn to_ecef(a: f64, f: f64, lat: f64, lon: f64) -> [f64; 3] {
    let e2 = f * (2.0 - f);
    let n = a / (1.0 - e2 * lat.sin().powi(2)).sqrt();
    [n * lat.cos() * lon.cos(), n * lat.cos() * lon.sin(), n * (1.0 - e2) * lat.sin()]
}

fn from_ecef(a: f64, f: f64, p: [f64; 3]) -> (f64, f64) {
    let e2 = f * (2.0 - f);
    let r = p[0].hypot(p[1]);
    let mut lat = p[2].atan2(r * (1.0 - e2));
    for _ in 0..12 {
        let n = a / (1.0 - e2 * lat.sin().powi(2)).sqrt();
        let next = (p[2] + e2 * n * lat.sin()).atan2(r);
        let done = (next - lat).abs() < 1e-14;
        lat = next;
        if done {
            break;
        }
    }
    (lat, p[1].atan2(p[0]))
}

const SHIFT: [f64; 3] = [23.57, -140.95, -79.8];
const SCALE: f64 = 1.0 - 0.22e-6;

/// Матрица поворота (coordinate frame), строки.
fn rotation() -> [[f64; 3]; 3] {
    let s = (1.0f64 / 3600.0).to_radians();
    let (rx, ry, rz) = (0.0, -0.35 * s, -0.79 * s);
    [[1.0, rz, -ry], [-rz, 1.0, rx], [ry, -rx, 1.0]]
}

/// Широта/долгота СК-42 (градусы) → WGS-84 (градусы).
fn sk_to_wgs(lat: f64, lon: f64) -> (f64, f64) {
    let p = to_ecef(KRASS_A, KRASS_F, lat.to_radians(), lon.to_radians());
    let m = rotation();
    let q = std::array::from_fn(|i| SHIFT[i] + SCALE * (0..3).map(|j| m[i][j] * p[j]).sum::<f64>());
    let (a, b) = from_ecef(WGS_A, WGS_F, q);
    (a.to_degrees(), b.to_degrees())
}

fn wgs_to_sk(lat: f64, lon: f64) -> (f64, f64) {
    let p = to_ecef(WGS_A, WGS_F, lat.to_radians(), lon.to_radians());
    let m = rotation();
    let d: [f64; 3] = std::array::from_fn(|i| (p[i] - SHIFT[i]) / SCALE);
    // обратный поворот — транспонированная матрица
    let q = std::array::from_fn(|i| (0..3).map(|j| m[j][i] * d[j]).sum::<f64>());
    let (a, b) = from_ecef(KRASS_A, KRASS_F, q);
    (a.to_degrees(), b.to_degrees())
}

fn norm_lon(lon: f64) -> f64 {
    (lon + 180.0).rem_euclid(360.0) - 180.0
}

/// X (север) и Y (восток, с номером зоны) Гаусса — Крюгера → WGS-84.
pub fn sk42_to_wgs(x: f64, y: f64) -> Option<(f64, f64)> {
    let zone = (y / 1e6).floor();
    let e = y - zone * 1e6;
    if !(1.0..=60.0).contains(&zone) || !(100_000.0..=900_000.0).contains(&e) || !(0.0..=9_400_000.0).contains(&x) {
        return None;
    }
    let (lat, dlon) = Tm::new(KRASS_A, KRASS_F, 1.0).inverse(x, e - 500_000.0);
    let (lat, lon) = sk_to_wgs(lat.to_degrees(), zone * 6.0 - 3.0 + dlon.to_degrees());
    Some((lat, norm_lon(lon)))
}

/// WGS-84 → X, Y. Зона — естественная (шестиградусная), если не задана явно.
pub fn wgs_to_sk42(lat: f64, lon: f64, zone: Option<u32>) -> Option<(f64, f64)> {
    if !(0.0..=84.0).contains(&lat) {
        return None;
    }
    let (la, lo) = wgs_to_sk(lat, lon);
    let zone = zone.unwrap_or_else(|| (lo.rem_euclid(360.0) / 6.0).floor() as u32 + 1);
    let dlon = norm_lon(lo - (zone as f64 * 6.0 - 3.0));
    let (n, e) = Tm::new(KRASS_A, KRASS_F, 1.0).forward(la.to_radians(), dlon.to_radians());
    Some((n, zone as f64 * 1e6 + 500_000.0 + e))
}

pub struct Utm {
    pub zone: u32,
    pub band: char,
    pub e: f64,
    pub n: f64,
}

const BANDS: &[u8] = b"CDEFGHJKLMNPQRSTUVWX";
const ROWS: &[u8] = b"ABCDEFGHJKLMNPQRSTUV";
const COLS: [&[u8]; 3] = [b"ABCDEFGH", b"JKLMNPQR", b"STUVWXYZ"];

fn utm_zone(lat: f64, lon: f64) -> u32 {
    let z = (((lon + 180.0) / 6.0).floor() as u32 % 60) + 1;
    if (56.0..64.0).contains(&lat) && (3.0..12.0).contains(&lon) {
        return 32; // юг Норвегии
    }
    if lat >= 72.0 && (0.0..42.0).contains(&lon) {
        return match lon {
            l if l < 9.0 => 31,
            l if l < 21.0 => 33,
            l if l < 33.0 => 35,
            _ => 37,
        }; // Шпицберген
    }
    z
}

fn utm_raw(lat: f64, lon: f64, zone: u32) -> (f64, f64) {
    let dlon = norm_lon(lon - (zone as f64 * 6.0 - 183.0));
    let (n, e) = Tm::new(WGS_A, WGS_F, 0.9996).forward(lat.to_radians(), dlon.to_radians());
    (n, e + 500_000.0)
}

pub fn wgs_to_utm(lat: f64, lon: f64) -> Option<Utm> {
    if !(-80.0..=84.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return None;
    }
    let zone = utm_zone(lat, norm_lon(lon));
    let band = BANDS[(((lat + 80.0) / 8.0).floor() as usize).min(19)] as char;
    let (n, e) = utm_raw(lat, lon, zone);
    Some(Utm { zone, band, e, n: if lat < 0.0 { n + 1e7 } else { n } })
}

/// MGRS с метровой точностью. Цифры отбрасываются, а не округляются — так требует стандарт.
pub fn wgs_to_mgrs(lat: f64, lon: f64) -> Option<String> {
    let u = wgs_to_utm(lat, lon)?;
    // микродопуск: 99999.9999999 из-за двоичной арифметики — это уже следующий метр
    let (e, n) = ((u.e + 1e-6).floor() as i64, (u.n + 1e-6).floor() as i64);
    let col = *COLS[(u.zone as usize - 1) % 3].get((e / 100_000 - 1) as usize)? as char;
    let shift = if u.zone % 2 == 0 { 5 } else { 0 };
    let row = ROWS[((n / 100_000 + shift) % 20) as usize] as char;
    Some(format!("{:02}{} {}{} {:05} {:05}", u.zone, u.band, col, row, e % 100_000, n % 100_000))
}

pub struct MgrsPoint {
    pub lat: f64,
    pub lon: f64,
    /// Сторона квадрата, м.
    pub size: f64,
    pub text: String,
}

/// Разбор MGRS (пробелы уже убраны, буквы латинские). Возвращает центр квадрата.
pub fn mgrs_to_wgs(s: &str) -> Result<MgrsPoint, &'static str> {
    let nd = s.bytes().take_while(u8::is_ascii_digit).count();
    let b = s.as_bytes();
    if !(1..=2).contains(&nd) || b.len() < nd + 3 || !s.is_ascii() {
        return Err("mgrs_format");
    }
    let zone: u32 = s[..nd].parse().map_err(|_| "mgrs_format")?;
    if !(1..=60).contains(&zone) {
        return Err("mgrs_zone");
    }
    let (band, col, row, digits) = (b[nd], b[nd + 1], b[nd + 2], &s[nd + 3..]);
    if !digits.bytes().all(|c| c.is_ascii_digit()) {
        return Err("mgrs_format");
    }
    if digits.len() % 2 != 0 || digits.len() > 10 {
        return Err("mgrs_digits");
    }
    let band_i = BANDS.iter().position(|c| *c == band).ok_or("mgrs_band")?;
    let col_i = COLS[(zone as usize - 1) % 3].iter().position(|c| *c == col).ok_or("mgrs_square")?;
    let row_i = ROWS.iter().position(|c| *c == row).ok_or("mgrs_square")?;

    let k = digits.len() / 2;
    let size = 10f64.powi(5 - k as i32);
    let part = |t: &str| if k == 0 { 0.0 } else { t.parse::<f64>().unwrap_or(0.0) * size };
    let e = (col_i as f64 + 1.0) * 1e5 + part(&digits[..k]);
    let shift = if zone % 2 == 0 { 5 } else { 0 };
    let n0 = ((row_i + 20 - shift) % 20) as f64 * 1e5 + part(&digits[k..]);

    let south = band < b'N';
    let tm = Tm::new(WGS_A, WGS_F, 0.9996);
    let (lo, hi) = (band_i as f64 * 8.0 - 80.0, if band == b'X' { 84.0 } else { band_i as f64 * 8.0 - 72.0 });
    // строки повторяются каждые 2000 км — подходит та, что попадает в свой пояс широт
    for cycle in 0..5 {
        let n = n0 + cycle as f64 * 2e6;
        let north = n - if south { 1e7 } else { 0.0 };
        let at = |de: f64, dn: f64| {
            let (la, dl) = tm.inverse(north + dn, e + de - 500_000.0);
            (la.to_degrees(), norm_lon(zone as f64 * 6.0 - 183.0 + dl.to_degrees()))
        };
        let corners = [at(0.0, 0.0), at(size, size), at(0.0, size), at(size, 0.0)];
        if corners.iter().any(|c| c.0 >= lo - 1e-6 && c.0 <= hi + 1e-6) {
            let (lat, lon) = at(size / 2.0, size / 2.0);
            // квадрат должен хотя бы краем лежать в своей зоне
            if !corners.iter().any(|c| utm_zone(c.0, c.1) == zone) && utm_zone(lat, lon) != zone {
                return Err("mgrs_square");
            }
            let mut text = format!("{:02}{} {}{}", zone, band as char, col as char, row as char);
            if k > 0 {
                text += &format!(" {} {}", &digits[..k], &digits[k..]);
            }
            return Ok(MgrsPoint { lat, lon, size, text });
        }
    }
    Err("mgrs_square")
}

/// Расстояние по сфере, м — для выбора ближайшего варианта.
pub fn distance(a: (f64, f64), b: (f64, f64)) -> f64 {
    let (la, lb) = (a.0.to_radians(), b.0.to_radians());
    let h = ((lb - la) / 2.0).sin().powi(2) + la.cos() * lb.cos() * ((b.1 - a.1).to_radians() / 2.0).sin().powi(2);
    2.0 * 6_371_000.0 * h.sqrt().min(1.0).asin()
}

pub fn dms(v: f64, pos: char, neg: char) -> String {
    let t = (v.abs() * 36_000.0).round() as i64; // десятые доли секунды
    format!("{}°{:02}'{:02}.{}\"{}", t / 36_000, t / 600 % 60, t / 10 % 60, t % 10, if v < 0.0 { neg } else { pos })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Эталон — pyproj 3.8 и mgrs (на них работала версия на Python).
    #[test]
    fn sk42_matches_pyproj() {
        for (x, y, lat, lon, m) in [
            (5490149., 7421743., 49.538211239209716, 37.91722589378619, "37U DQ 21660 87852"),
            (5489660., 7422454., 49.5339068439987, 37.92714355998993, "37U DQ 22371 87363"),
            (5600000., 5500000., 50.53068243353645, 26.998244046297142, "35U MR 99875 97637"),
            (5590123., 6325111., 50.415925116845045, 30.537559522452753, "36U UA 25061 87774"),
            (5400000., 6700000., 48.70057676198326, 35.71554839738539, "36U XU 99800 97729"),
            (5000000., 6500000., 45.13448023296002, 32.9985006483166, "36T VQ 99882 97889"),
            (5150000., 7250000., 46.43778825248325, 35.74536633925288, "36T YS 10893 46353"),
            (5780000., 6650000., 52.1283812779051, 35.18874124749803, "36U XC 49819 77576"),
        ] {
            let (a, b) = sk42_to_wgs(x, y).unwrap();
            assert!((a - lat).abs() < 2e-8 && (b - lon).abs() < 2e-8, "{x} {y}: {a} {b}");
            assert_eq!(wgs_to_mgrs(a, b).unwrap(), m);
            let (x2, y2) = wgs_to_sk42(a, b, Some((y / 1e6) as u32)).unwrap();
            assert!((x2 - x).abs() < 0.01 && (y2 - y).abs() < 0.01, "{x2} {y2}");
        }
    }

    #[test]
    fn mgrs_matches_geotrans() {
        for (lat, lon, m) in [
            (50.4501, 30.5234, "36U UA 24182 91607"),
            (48.4647, 35.0462, "36U XU 51257 69973"),
            (49.8397, 24.0297, "35U KR 86436 25040"),
            (-33.8688, 151.2093, "56H LH 34368 50948"),
            (0.0, 0.0, "31N AA 66021 00000"),
            (60.5, 5.5, "32V LN 07793 12209"),
            (78.2, 15.6, "33X WG 13696 80760"),
            (40.7128, -74.006, "18T WL 83959 07350"),
            (64.1466, -21.9426, "27W VM 54138 13689"),
            (-0.5, -179.99, "01M AV 67148 44659"),
        ] {
            assert_eq!(wgs_to_mgrs(lat, lon).unwrap(), m);
        }
    }

    #[test]
    fn mgrs_round_trip() {
        // сетка по всему миру: разобрали — собрали — получили ту же строку
        let mut n = 0;
        for i in -79..84 {
            for j in (-179..180).step_by(7) {
                let (lat, lon) = (i as f64 + 0.137, j as f64 + 0.291);
                let s = wgs_to_mgrs(lat, lon).unwrap();
                let p = mgrs_to_wgs(&s.replace(' ', "")).unwrap_or_else(|e| panic!("{s}: {e}"));
                assert!(distance((lat, lon), (p.lat, p.lon)) < 1.0, "{s}");
                assert_eq!(wgs_to_mgrs(p.lat, p.lon).unwrap(), s);
                n += 1;
            }
        }
        assert!(n > 8000);
    }

    #[test]
    fn mgrs_rejects_impossible() {
        for (s, e) in [
            ("37UDQ123", "mgrs_digits"),
            ("61UDQ1212", "mgrs_zone"),
            ("37IDQ1212", "mgrs_band"),
            ("37UAQ1212", "mgrs_square"), // столбец A в зоне 37 есть, но на этой широте — за краем зоны
            ("37UJQ1212", "mgrs_square"), // столбца J в зоне 37 нет
            ("", "mgrs_format"),
        ] {
            assert_eq!(mgrs_to_wgs(s).err(), Some(e), "{s}");
        }
        assert_eq!(wgs_to_mgrs(85.0, 10.0), None);
    }

    #[test]
    fn dms_carries() {
        assert_eq!(dms(49.99999999, 'N', 'S'), "50°00'00.0\"N");
        assert_eq!(dms(-33.5, 'N', 'S'), "33°30'00.0\"S");
    }
}
