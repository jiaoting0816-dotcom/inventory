"""Read only the approved public catalog. Never use spreadsheet numeric coercion."""
import csv, hashlib, io, json, pathlib, sys
root = pathlib.Path(sys.argv[1])
def read(file, digest):
    data = (root/file).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("冻结文件变化，停止预演 " + file)
    return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
series = read("series-126.csv", "881b288477341cd3456a9482789e091df7987cc66e065b2885fdbdaf9aac01b6")
pools = read("pools-152.csv", "1d6182ab0c3c76ca1c57b234ae1dad6281b917d5c39c43fca2f8588b026769cf")
rows = read("scope-8066.csv", "0aa259a10c75d8bcb76e635eb0c53d1133fc1d3eb26c44a5aaeaaafe681a0c4b")
by_series = {s['系列号']: s for s in series}
by_pool = {p['来源池ID']: p for p in pools}
for r in rows:
    s, p = by_series[r['系列号']], by_pool[r['来源池ID']]
    if any(r[k] != s[k] or r[k] != p[k] for k in ('系列号','系列名称','收藏分类')) or r['来源号'] != p['来源号']:
        raise ValueError("来源与清单不一致")
json.dump(dict(series=series,pools=pools,rows=rows),sys.stdout,ensure_ascii=False)
