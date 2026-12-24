"""抓取新加坡、马来西亚和美国经济新闻的标题与链接，过滤娱乐和体育，写成 news.json。只用标准库。"""
import concurrent.futures as cf, datetime as dt, email.utils, html, json, re, sys, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

def g(q, zh=True):
    p = dict(q=q + ' when:3d', hl='zh-CN' if zh else 'en-SG', gl='CN' if zh else 'SG', ceid='CN:zh-Hans' if zh else 'SG:en')
    return 'https://news.google.com/rss/search?' + urllib.parse.urlencode(p)

FEEDS = [  # 地区, 来源名（空 = 用条目自带来源）, 地址
    ('sg', 'CNA', 'https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416'),
    ('sg', '海峡时报', 'https://www.straitstimes.com/news/singapore/rss.xml'),
    ('sg', '商业时报', 'https://www.businesstimes.com.sg/rss/singapore'),
    ('sg', '', g('新加坡 (经济 OR 政府 OR 就业 OR 企业)')),
    ('sg', '', g('site:zaobao.com.sg OR site:8world.com 新加坡')),
    ('my', 'Malay Mail', 'https://www.malaymail.com/feed/rss/malaysia'),
    ('my', 'FMT', 'https://www.freemalaysiatoday.com/category/category/nation/feed/'),
    ('my', 'Malay Mail', 'https://www.malaymail.com/feed/rss/money'),
    ('my', 'FMT', 'https://www.freemalaysiatoday.com/category/category/business/feed/'),
    ('my', '', g('site:sinchew.com.my OR site:enanyang.my OR site:chinapress.com.my OR site:orientaldaily.com.my')),
    ('my', '', g('马来西亚 (经济 OR 政府 OR 就业 OR 企业)')),
    ('us', '美联储', 'https://www.federalreserve.gov/feeds/press_monetary.xml'),
    ('us', 'CNBC', 'https://www.cnbc.com/id/20910258/device/rss/rss.html'),
    ('us', '纽约时报', 'https://rss.nytimes.com/services/xml/rss/nyt/Economy.xml'),
    ('us', '', g('美国 (经济 OR 美联储 OR 通胀 OR 非农 OR 关税)')),
]
BAD_URL = re.compile(r'/(entertainment|lifestyle|showbiz|celebrit\w*|movies?|music|sports?|football|style|life|ent|yule|tiyu|fashion|travel|food|dining)(/|-|$)', re.I)
BAD_TXT = re.compile(r'娱乐|副刊|明星|艺人|影星|歌手|演唱会|综艺|电影|电视剧|韩剧|偶像|网红|票房|八卦|选美|足球|羽球|羽毛球|世界杯|'
                     r'\b(celebrit\w+|actor|actress|singer|concert|k-?pop|drama series|box office|movie|film|netflix|idol|influencer|'
                     r'pageant|football|badminton|fifa|premier league|grand prix|sea games|olympics?|horoscope)\b', re.I)
# Google 新闻混有大量转载站，只收这些媒体
TRUST = re.compile(r'联合早报|zaobao|8world|星洲|Sin ?Chew|南洋|中国报|China Press|东方日报|Oriental|财新|财联社|第一财经|华尔街见闻|金十|彭博|Bloomberg|路透|Reuters|BBC|FT中文|日经|德国之声|'
                   r'中国新闻网|央广|香港電台|RTHK|经济日报|經濟日報|中央社|美国之音|法广|RFI|AP|纽约时报|華爾街日報|华尔街日报', re.I)
US_OK = re.compile(r'美国|美联储|联储|美元|美债|美股|特朗普|白宫|华尔街|非农|美方|对美|U\.?S', re.I)

def text(e, *names):
    for c in e:
        if c.tag.split('}')[-1] in names:
            return html.unescape(re.sub(r'<[^>]+>', '', (c.text or '') or c.get('href', ''))).strip()
    return ''

def when(s):
    try: d = email.utils.parsedate_to_datetime(s)
    except Exception:
        try: d = dt.datetime.fromisoformat(s.replace('Z', '+00:00'))
        except Exception: return None
    return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)

def pull(feed):
    region, name, url = feed
    out = []
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; RSS reader)', 'Accept': 'application/rss+xml, application/xml, */*'})
        root = ET.fromstring(urllib.request.urlopen(req, timeout=25).read(4_000_000))
        for e in root.iter():
            if e.tag.split('}')[-1] not in ('item', 'entry'): continue
            t, l, d = text(e, 'title'), text(e, 'link'), when(text(e, 'pubDate', 'published', 'updated', 'date'))
            src = name or text(e, 'source') or 'Google 新闻'
            if not name and t.endswith(' - ' + src): t = t[:-len(src) - 3]
            if t and d and l.startswith('https://'): out.append(dict(r=region, t=t[:200], l=l, s=src, d=int(d.timestamp() * 1000), **({} if name else {'g': 1})))
        return feed, out, None
    except Exception as x:
        return feed, [], f'{type(x).__name__}: {x}'[:160]

def keep(i): return (not i.pop('g', 0) or bool(TRUST.search(i['s']))) and not BAD_URL.search(urllib.parse.urlparse(i['l']).path) and not BAD_TXT.search(i['t'])

def pick(items, now, n=25, days=3):
    seen, per, out = set(), {}, []
    for i in sorted(items, key=lambda i: -i['d']):
        k = re.sub(r'\W+', '', i['t']).lower()[:28]
        lim = 14 if i['s'] == '美联储' else days
        if k in seen or i['d'] > now + 36e5 or i['d'] < now - lim * 864e5 or per.get(i['s'], 0) >= 8 or not keep(i): continue
        if i['r'] == 'us' and re.search(r'[\u4e00-\u9fff]', i['t']) and not US_OK.search(i['t']): continue
        seen.add(k); per[i['s']] = per.get(i['s'], 0) + 1; out.append(i)
        if len(out) == n: break
    return out

def main(path):
    now = dt.datetime.now(dt.timezone.utc).timestamp() * 1000
    with cf.ThreadPoolExecutor(8) as ex: res = list(ex.map(pull, FEEDS))
    status = [dict(r=f[0], s=f[1] or 'Google 新闻', n=len(o), err=e) for f, o, e in res]
    items = [i for r in ('sg', 'my', 'us') for i in pick([x for _, o, _ in res for x in o if x['r'] == r], now)]
    for s in status: print(s)
    if not items: sys.exit('没有抓到任何新闻，保留旧数据')
    json.dump(dict(at=int(now), items=items, status=status), open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)

if __name__ == '__main__': main(sys.argv[1])
