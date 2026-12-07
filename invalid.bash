
bundle exec jekyll build
python3 - <<'EOF'
import re, json, pathlib
bad = empty = 0
for p in pathlib.Path("_site").rglob("*.html"):
    t = p.read_text(errors="ignore")
    for m in re.findall(r'<script type="application/ld\+json">(.*?)</script>', t, re.S):
        try:
            d = json.loads(m)
        except Exception as e:
            bad += 1; print("INVALID", p, e); continue
        s = json.dumps(d)
        if '"name": ""' in s or '"mainEntity": {}' in s:
            empty += 1; print("EMPTY FIELD", p)
print("invalid:", bad, "empty-field:", empty)
EOF
