use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::Path;
use time::{format_description::well_known::Iso8601, Date};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

#[derive(Deserialize, Serialize, Clone)]
pub struct Stock {
    pub book: String,
    id: String,
    name: String,
    sector: String,
}
pub fn catalog() -> Vec<Stock> {
    serde_json::from_str(include_str!("../catalog.json")).expect("instrumentlista")
}

#[derive(Deserialize, Serialize)]
struct Story {
    title: String,
    publisher: String,
    at: i64,
    theme: String,
    key: String,
    #[serde(skip_serializing)]
    url: String,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Ratios {
    price_earnings_ratio: Option<f64>,
    price_book_ratio: Option<f64>,
    return_on_equity: Option<f64>,
    return_on_capital_employed: Option<f64>,
    net_debt_ebitda_ratio: Option<f64>,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Card {
    book: String,
    id: String,
    at: i64,
    last: Option<f64>,
    quote_at: Option<i64>,
    ratios: Option<Ratios>,
    event: Option<String>,
    #[serde(default)]
    news_at: Option<i64>,
    #[serde(default)]
    news_ok: Option<bool>,
    #[serde(default)]
    news: Vec<Story>,
}
#[derive(Deserialize)]
struct Bar {
    date: String,
    close: i64,
}
#[derive(Deserialize)]
struct History {
    book: String,
    id: String,
    bars: Vec<Bar>,
}
#[derive(Serialize)]
struct Performance {
    last: f64,
    daily: f64,
    change: f64,
    low: f64,
    high: f64,
    drawdown: f64,
    volatility: f64,
    values: Vec<f64>,
}
#[derive(Serialize)]
struct Row {
    #[serde(flatten)]
    stock: Stock,
    card: Option<Card>,
    prices: Option<Performance>,
}
#[derive(Serialize, Deserialize)]
struct Outcome {
    pct: f64,
    drawdown: f64,
    orders: i64,
}
#[derive(Serialize, Deserialize)]
struct Period {
    id: String,
    from: String,
    to: String,
}
#[derive(Serialize, Deserialize)]
struct Cost {
    fee: i64,
    bps: i64,
}
#[derive(Serialize, Deserialize)]
struct Run {
    period: Period,
    c: Cost,
    result: Outcome,
    benchmark: Outcome,
    passed: bool,
}
#[derive(Serialize, Deserialize)]
struct Study {
    runs: Vec<Run>,
    passed: bool,
}
#[derive(Serialize)]
pub struct Snapshot {
    rows: Vec<Row>,
    dates: Vec<String>,
    basket: Vec<f64>,
    study: Option<Study>,
    pub partial: bool,
}

fn validate(bars: &[Bar]) -> Result<()> {
    if bars.len() < 2 || bars.len() > 30000 {
        return Err("Längd".into());
    }
    for (i, b) in bars.iter().enumerate() {
        if b.close <= 0
            || b.close > 10_000_000_000
            || b.date.len() != 10
            || Date::parse(&b.date, &Iso8601::DEFAULT).is_err()
            || (i > 0 && bars[i - 1].date >= b.date)
        {
            return Err("Pris eller datum".into());
        }
    }
    Ok(())
}

fn start(bars: &[Bar], months: u32) -> Result<usize> {
    if months == 0 {
        return Ok(0);
    }
    if ![1, 3, 6, 12, 36].contains(&months) {
        return Err("Period".into());
    }
    let d = Date::parse(&bars.last().ok_or("Datum")?.date, &Iso8601::DEFAULT)?;
    let index = d.year() * 12 + i32::from(d.month() as u8) - 1 - months as i32;
    // Senaste stängning på eller före gränsen, även vid kort månad eller helg.
    let cutoff = format!(
        "{:04}-{:02}-{:02}",
        index.div_euclid(12),
        index.rem_euclid(12) + 1,
        d.day()
    );
    Ok(bars
        .partition_point(|b| b.date <= cutoff)
        .saturating_sub(1)
        .min(bars.len() - 2))
}
fn pct(a: f64, b: f64) -> f64 {
    100.0 * (a / b - 1.0)
}
fn metrics(bars: &[Bar]) -> Performance {
    let values: Vec<_> = bars.iter().map(|b| b.close as f64 / 100.0).collect();
    let last = values[values.len() - 1];
    let mut high = values[0];
    let mut low = high;
    let mut drawdown = 0.0_f64;
    let mut avg = 0.;
    let mut m2 = 0.;
    for (i, pair) in values.windows(2).enumerate() {
        let v = pair[1];
        high = high.max(v);
        low = low.min(v);
        drawdown = drawdown.min(pct(v, high));
        let r = pct(v, pair[0]);
        let delta = r - avg;
        avg += delta / (i + 1) as f64;
        m2 += delta * (r - avg);
    }
    let volatility = if values.len() > 2 {
        (252. * m2.max(0.) / (values.len() - 2) as f64).sqrt()
    } else {
        0.
    };
    Performance {
        last,
        daily: pct(last, values[values.len() - 2]),
        change: pct(last, values[0]),
        low,
        high,
        drawdown,
        volatility,
        values,
    }
}
pub fn snapshot(dir: &Path, months: u32) -> Result<Snapshot> {
    let path = dir.join("radar.sqlite");
    let mut out = Snapshot {
        rows: vec![],
        dates: vec![],
        basket: vec![],
        study: None,
        partial: false,
    };
    if !path.try_exists()? {
        return Ok(out);
    }
    let mut db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.busy_timeout(std::time::Duration::from_secs(2))?;
    let tx = db.transaction()?;
    let books = catalog();
    let mut calendar = vec![];
    let mut offset = 0;
    for stock in &books {
        let card = tx
            .query_row("SELECT body FROM board WHERE book=?1", [&stock.book], |r| {
                r.get::<_, String>(0)
            })
            .optional()?
            .map(|s| serde_json::from_str::<Card>(&s))
            .transpose()?;
        if card
            .as_ref()
            .is_some_and(|c| c.id != stock.id || c.book != stock.book)
        {
            return Err("Fel kort".into());
        }
        let history = tx
            .query_row(
                "SELECT body FROM candles WHERE book=?1",
                [&stock.book],
                |r| r.get::<_, String>(0),
            )
            .optional()?
            .map(|s| serde_json::from_str::<History>(&s))
            .transpose()?;
        let mut prices = None;
        if let Some(h) = history {
            if h.id != stock.id || h.book != stock.book {
                return Err("Fel serie".into());
            }
            validate(&h.bars)?;
            if calendar.is_empty() {
                offset = start(&h.bars, months)?;
                calendar = h.bars.iter().map(|b| b.date.clone()).collect::<Vec<_>>();
                out.dates = calendar[offset..].to_vec();
            }
            if calendar.iter().eq(h.bars.iter().map(|b| &b.date)) {
                prices = Some(metrics(&h.bars[offset..]));
            }
        }
        out.rows.push(Row {
            stock: stock.clone(),
            card,
            prices,
        });
    }
    out.partial = out.dates.is_empty() || out.rows.iter().any(|r| r.prices.is_none());
    if !out.partial {
        out.basket = vec![0.; out.dates.len()];
        for p in out.rows.iter().filter_map(|r| r.prices.as_ref()) {
            for (i, v) in p.values.iter().enumerate() {
                out.basket[i] += pct(*v, p.values[0]) / books.len() as f64
            }
        }
    }
    out.study = tx
        .query_row(
            "SELECT body FROM trials WHERE id LIKE '%-check' ORDER BY rowid DESC LIMIT 1",
            [],
            |r| r.get::<_, String>(0),
        )
        .optional()?
        .map(|s| serde_json::from_str::<Study>(&s))
        .transpose()?;
    tx.commit()?;
    Ok(out)
}
pub fn source(dir: &Path, book: &str, key: &str) -> Option<String> {
    let data = snapshot(dir, 1).ok()?;
    let c = data.rows.into_iter().find(|r| r.stock.book == book)?.card?;
    let story = c.news.into_iter().find(|s| s.key == key)?;
    let url = tauri::Url::parse(&story.url).ok()?;
    (url.scheme() == "https"
        && super::reader::publisher(url.as_str()).is_some()
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none())
    .then(|| url.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    fn series() -> Vec<Bar> {
        ["2024-01-30", "2024-02-29", "2024-03-01", "2024-03-31"]
            .into_iter()
            .zip([10000, 12000, 9000, 11000])
            .map(|(d, close)| Bar {
                date: d.into(),
                close,
            })
            .collect()
    }
    #[test]
    fn percent_and_peak() {
        let p = metrics(&series());
        assert!((p.change - 10.).abs() < 1e-8);
        assert_eq!(p.drawdown, -25.);
        assert_eq!(p.low, 90.);
        assert!(p.volatility.is_finite());
    }
    #[test]
    fn month_end() {
        let v = series();
        validate(&v).unwrap();
        assert_eq!(start(&v, 1).unwrap(), 1);
        assert!(start(&v, 7).is_err());
    }
    #[test]
    fn rejects_bad_series() {
        let mut v = series();
        v[1].date = "2024-02-30".into();
        assert!(validate(&v).is_err());
        v[1].date = v[0].date.clone();
        assert!(validate(&v).is_err());
        v = series();
        v[2].close = 0;
        assert!(validate(&v).is_err());
    }
    #[test]
    fn database() {
        let dir = std::env::temp_dir().join(format!(
            "seeberg-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let db = Connection::open(dir.join("radar.sqlite")).unwrap();
        db.execute_batch("CREATE TABLE candles(book,body);CREATE TABLE board(book,body);CREATE TABLE trials(id,body);").unwrap();
        for s in catalog() {
            let data = serde_json::json!({"id":s.id,"book":s.book,"bars":[{"date":"2026-01-01","close":100},{"date":"2026-01-02","close":110}]});
            db.execute(
                "INSERT INTO candles VALUES(?,?)",
                [s.book, data.to_string()],
            )
            .unwrap();
        }
        let d = snapshot(&dir, 0).unwrap();
        assert!((d.basket[1] - 10.).abs() < 1e-8);
        db.execute("DELETE FROM candles WHERE rowid=1", []).unwrap();
        let d = snapshot(&dir, 0).unwrap();
        assert!(d.partial && d.basket.is_empty());
        drop(db);
        std::fs::remove_file(dir.join("radar.sqlite")).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
