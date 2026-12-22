import urllib.request
import xml.etree.ElementTree as ET
import json
import re
from datetime import datetime, timezone
import os
import sys

# ===== サイト設定 =====
SITES = [
    {
        "id": "hachima",
        "name": "はちま起稿",
        "shortName": "はちま",
        "rss": "http://blog.esuteru.com/index.rdf",
        "color": "#f472b6",
        "gradient": "linear-gradient(135deg, #f472b6, #fb923c)",
        "bgAlpha": "rgba(244, 114, 182, 0.12)",
    },
    {
        "id": "jin",
        "name": "俺的ゲーム速報＠刃",
        "shortName": "俺的",
        "rss": "http://jin115.com/index.rdf",
        "color": "#60a5fa",
        "gradient": "linear-gradient(135deg, #60a5fa, #a78bfa)",
        "bgAlpha": "rgba(96, 165, 250, 0.12)",
    },
    {
        "id": "byokan",
        "name": "秒刊SUNDAY",
        "shortName": "秒刊",
        "rss": "https://yukawanet.com/feed/",
        "color": "#fb923c",
        "gradient": "linear-gradient(135deg, #fb923c, #fbbf24)",
        "bgAlpha": "rgba(251, 146, 60, 0.12)",
    },
    {
        "id": "buzzfeed",
        "name": "BuzzFeed Japan",
        "shortName": "BuzzFeed",
        "rss": "https://buzzfeed.com/jp.xml",
        "color": "#a78bfa",
        "gradient": "linear-gradient(135deg, #a78bfa, #f472b6)",
        "bgAlpha": "rgba(167, 139, 250, 0.12)",
    },
    {
        "id": "rocketnews",
        "name": "ロケットニュース24",
        "shortName": "ロケニュー",
        "rss": "https://rocketnews24.com/feed/",
        "color": "#f87171",
        "gradient": "linear-gradient(135deg, #f87171, #fb923c)",
        "bgAlpha": "rgba(248, 113, 113, 0.12)",
    },
    {
        "id": "sumida",
        "name": "号外NET墨田区",
        "shortName": "号外NET",
        "rss": "https://sumida.goguynet.jp/feed/",
        "color": "#22d3ee",
        "gradient": "linear-gradient(135deg, #22d3ee, #60a5fa)",
        "bgAlpha": "rgba(34, 211, 238, 0.12)",
    },
    {
        "id": "artscape",
        "name": "artscape",
        "shortName": "artscape",
        "rss": "https://artscape.jp/feed/",
        "color": "#c084fc",
        "gradient": "linear-gradient(135deg, #c084fc, #f472b6)",
        "bgAlpha": "rgba(192, 132, 252, 0.12)",
    },
    {
        "id": "casabrutus",
        "name": "Casa BRUTUS",
        "shortName": "Casa",
        "rss": "https://casabrutus.com/feed/",
        "color": "#34d399",
        "gradient": "linear-gradient(135deg, #34d399, #22d3ee)",
        "bgAlpha": "rgba(52, 211, 153, 0.12)",
    },
    {
        "id": "brutus",
        "name": "BRUTUS",
        "shortName": "BRUTUS",
        "rss": "https://brutus.jp/feed/",
        "color": "#fbbf24",
        "gradient": "linear-gradient(135deg, #fbbf24, #fb923c)",
        "bgAlpha": "rgba(251, 191, 36, 0.12)",
    },
]


# ===== ヘルパー関数 =====
def strip_html(text):
    if not text:
        return ""
    text = re.sub(r'<[^>]+>', '', text)
    text = text.replace("&nbsp;", " ")
    text = text.replace("&amp;", "&")
    text = text.replace("&lt;", "<")
    text = text.replace("&gt;", ">")
    text = text.replace("&quot;", '"')
    return text.strip()

def parse_rss(xml_text, site):
    # 先頭の空行やBOMがあるとXML宣言エラーになるため除去（はちま・俺的で発生）
    xml_text = xml_text.lstrip("\ufeff \t\r\n")
    try:
        root = ET.fromstring(xml_text)
        # Strip all XML namespaces
        for elem in root.iter():
            if '}' in elem.tag:
                elem.tag = elem.tag.split('}', 1)[1]
    except ET.ParseError as e:
        print(f"[{site['id']}] XML parse error: {e}")
        return []

    items_data = []
    
    # Find all items/entries
    raw_items = root.findall(".//item")
    if not raw_items:
        raw_items = root.findall(".//entry")

    for item in raw_items[:20]:
        title_elem = item.find("title")
        title = ""
        if title_elem is not None:
            title = (title_elem.text or "").strip()
            if not title and len(title_elem) > 0:
                title = "".join(title_elem.itertext()).strip()

        link = ""
        link_elem = item.find("link")
        if link_elem is not None:
            link = (link_elem.text or "").strip()
            if not link:
                link = link_elem.get("href", "")
        if not link:
            guid_elem = item.find("guid")
            if guid_elem is not None:
                link = (guid_elem.text or "").strip()

        desc = ""
        for dtag in ["description", "summary", "encoded", "content"]:
            d = item.find(dtag)
            if d is not None and (d.text or "").strip():
                desc = d.text.strip()
                break
        
        # Extract thumbnail
        thumbnail = ""
        # 1. Check for enclosure or media:thumbnail
        media = item.find(".//{http://search.yahoo.com/mrss/}thumbnail") or item.find(".//thumbnail")
        if media is not None and media.get("url"):
            thumbnail = media.get("url")
        if not thumbnail:
            enc = item.find("enclosure")
            if enc is not None and enc.get("type", "").startswith("image/") and enc.get("url"):
                thumbnail = enc.get("url")
        
        # 2. Extract from description or encoded content if still no thumbnail
        if not thumbnail:
            m = re.search(r'<img[^>]+src=[\"\'](https?://[^\'\">]+)[\"\']', desc, re.IGNORECASE)
            if m:
                thumbnail = m.group(1)

        desc_clean = strip_html(desc)[:200]

        pub_date = ""
        for dtag in ["pubDate", "published", "updated", "date"]:
            d = item.find(dtag)
            if d is not None and d.text:
                pub_date = d.text.strip()
                break

        if not title:
            continue

        items_data.append({
            "siteId": site["id"],
            "siteName": site["name"],
            "siteShortName": site["shortName"],
            "siteColor": site["color"],
            "siteGradient": site["gradient"],
            "siteBgAlpha": site["bgAlpha"],
            "title": title,
            "description": desc_clean,
            "link": link,
            "pubDate": pub_date,
            "thumbnail": thumbnail,
        })

    return items_data

FETCH_STATUS = {}

def fetch_site(site):
    url = site["rss"]
    req = urllib.request.Request(
        url,
        headers={
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
            'Accept': 'application/rss+xml, application/rdf+xml, application/atom+xml, application/xml, text/xml, */*',
            'Accept-Language': 'ja,en;q=0.8',
        }
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            status = response.status
            raw = response.read()
            xml_text = ""
            for enc in ["utf-8", "shift_jis", "euc-jp", "cp932"]:
                try:
                    xml_text = raw.decode(enc)
                    break
                except UnicodeDecodeError:
                    continue
            else:
                xml_text = raw.decode("utf-8", errors="replace")
        articles = parse_rss(xml_text, site)
        FETCH_STATUS[site["id"]] = f"HTTP {status}, {len(raw)} bytes, {len(articles)} articles" + (
            "" if articles else f", head={xml_text[:150]!r}")
        print(f"[{site['id']}] OK: {len(articles)} articles")
        return articles
    except Exception as e:
        FETCH_STATUS[site["id"]] = f"FAIL: {type(e).__name__}: {e}"
        print(f"[{site['id']}] FAIL: {e}")
        return []

def sort_key(a):
    s = a.get("pubDate", "")
    if not s:
        return 0.0
    try:
        from email.utils import parsedate_to_datetime
        return parsedate_to_datetime(s).timestamp()
    except Exception:
        pass
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except Exception:
        pass
    return 0.0

# ===== Yahoo!ニュース ランキング（アクセス / コメント） =====
YAHOO_RANKINGS = {
    "ranking": "https://news.yahoo.co.jp/ranking/access/news",
    "commentRanking": "https://news.yahoo.co.jp/ranking/comment",
}

def fetch_yahoo_ranking(key):
    """ランキングページに埋め込まれた __PRELOADED_STATE__ からTOP40を取得"""
    req = urllib.request.Request(
        YAHOO_RANKINGS[key],
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            html = response.read().decode("utf-8", errors="replace")
        m = re.search(r'window\.__PRELOADED_STATE__\s*=\s*(\{.*?\})\s*</script>', html, re.S)
        if not m:
            raise ValueError("PRELOADED_STATE not found")
        state = json.loads(m.group(1))
        ranking = []
        for x in state.get("rankingFeed", {}).get("list", []):
            if not x.get("headline") or not x.get("newsLink"):
                continue
            thumb = (x.get("resizedThumbUrl") or {}).get("jpeg") or (x.get("thumb") or {}).get("url", "")
            ranking.append({
                "rank": x.get("rankingNumber"),
                "title": x.get("headline"),
                "media": x.get("mediaName", ""),
                "link": x.get("newsLink"),
                "thumbnail": thumb,
                "date": f"{x.get('dateString', '')} {x.get('timeString', '')}".strip(),
                "hasVideo": bool(x.get("hasVideo")),
                "isPay": bool(x.get("isPay")),
                "hourlyPosts": x.get("hourlyPosts"),
            })
        print(f"[yahoo-{key}] OK: {len(ranking)} items")
        return ranking
    except Exception as e:
        print(f"[yahoo-{key}] FAIL: {e}")
        return None

def load_previous(key):
    """取得失敗時は前回のランキングを使い回す"""
    try:
        with open('articles.json', encoding='utf-8') as f:
            return json.load(f).get(key, [])
    except Exception:
        return []

def build():
    from concurrent.futures import ThreadPoolExecutor
    print("Fetching feeds...")
    with ThreadPoolExecutor(max_workers=10) as executor:
        ranking_futures = {k: executor.submit(fetch_yahoo_ranking, k) for k in YAHOO_RANKINGS}
        results = list(executor.map(fetch_site, SITES))
        rankings = {k: f.result() for k, f in ranking_futures.items()}
    for k, v in rankings.items():
        if v is None:
            rankings[k] = load_previous(k)
    
    articles = [a for site_articles in results for a in site_articles]
    articles.sort(key=sort_key, reverse=True)
    
    data = {
        "ok": True,
        "articles": articles,
        "ranking": rankings["ranking"],
        "commentRanking": rankings["commentRanking"],
        "fetchStatus": FETCH_STATUS,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "sites": [
            {k: v for k, v in s.items() if k != "rss"}
            for s in SITES
        ],
    }

    # Write to articles.json
    with open('articles.json', 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    
    print(f"Build complete! Saved {len(articles)} articles to articles.json.")

if __name__ == '__main__':
    build()
