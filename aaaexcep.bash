
python3 - <<'EOF'
import re, json, pathlib, collections
c = collections.Counter()
for p in pathlib.Path("_site").rglob("*.html"):
    t = p.read_text(errors="ignore")
    for m in re.findall(r'<script type="application/ld\+json">(.*?)</script>', t, re.S):
        try: s = json.dumps(json.loads(m))
        except Exception: continue
        if '"name": ""' in s: c["empty name"] += 1
        if '"mainEntity": {}' in s: c["empty mainEntity"] += 1
print(c)
EOF
