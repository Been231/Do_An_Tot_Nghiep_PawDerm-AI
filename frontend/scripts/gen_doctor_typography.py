"""Sinh frontend/src/styles/doctorTypography.css (thang cỡ chữ cổng bác sĩ). Chạy: python frontend/scripts/gen_doctor_typography.py .
   Chạy lại sau khi sửa cỡ chữ trong App.css / adminPortal.css / doctorPortal.css / doctorExam.css."""
import re, sys, glob, os
ROOT = sys.argv[1]
SRC = os.path.join(ROOT, "frontend", "src")
jsx = [os.path.join(SRC, "pages", "DoctorPage.jsx")] + glob.glob(os.path.join(SRC, "components", "doctor", "*.jsx"))
tokens = set()
for f in jsx:
    tokens |= set(re.findall(r"[A-Za-z][A-Za-z0-9_-]*", open(f, encoding="utf-8").read()))
css_files = ["App.css", "styles/adminPortal.css", "styles/doctorPortal.css", "styles/doctorExam.css"]

def mapped(px):
    if px >= 24: return px
    if px <= 11: return 12
    table = {11.5: 12.5, 17.25: 18, 17.5: 18, 19: 21, 20: 21, 22: 23}
    return table.get(px, px + 1)

def parse(text):
    """Trả về list (media_prelude|None, selector, decls) cho các rule thường."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    out = []
    def walk(s, media):
        i = 0
        while i < len(s):
            j = s.find("{", i)
            if j < 0: break
            prelude = s[i:j].strip()
            depth, k = 1, j + 1
            while k < len(s) and depth:
                if s[k] == "{": depth += 1
                elif s[k] == "}": depth -= 1
                k += 1
            body = s[j + 1:k - 1]
            if prelude.startswith("@media"):
                walk(body, prelude)
            elif not prelude.startswith("@"):
                out.append((media, prelude, body))
            i = k
    walk(text, None)
    return out

def used(sel):
    classes = re.findall(r"\.([A-Za-z][A-Za-z0-9_-]*)", sel)
    return bool(classes) and all(c in tokens for c in classes)

blocks = {}
order = []
for cf in css_files:
    for media, prelude, body in parse(open(os.path.join(SRC, cf), encoding="utf-8").read()):
        m = re.search(r"font-size\s*:\s*([0-9.]+)px\s*(!important)?", body)
        if not m: continue
        sels = [s.strip() for s in prelude.split(",") if s.strip()]
        keep = []
        for s in sels:
            core = re.sub(r"^(:root\s+)?(html\s+)?(body\s+)?", "", s).strip()
            if not core or not used(core): continue
            # ":root body" + ".doctor-portal" luôn mạnh hơn selector gốc (kể cả dạng ":root body .x")
            keep.append(f":root body {core}" if "doctor-portal" in core else f":root body .doctor-portal {core}")
        if not keep: continue
        px = float(m.group(1)); new = mapped(px)
        imp = " !important" if m.group(2) else ""
        rule = f"{', '.join(keep)} {{ font-size: {new:g}px{imp}; }}"
        if media not in blocks: blocks[media] = []; order.append(media)
        blocks[media].append(rule)

lines = ["/* =====================================================================",
         " * THANG CỠ CHỮ THỐNG NHẤT CHO CỔNG BÁC SĨ (sinh tự động, chỉ áp dụng trong .doctor-portal)",
         " * - Chữ thường 14px, chữ phụ 13px, nhỏ nhất 12px; tiêu đề 16-19px; tiêu đề trang 23px.",
         " * ===================================================================== */",
         ".doctor-portal { font-size: 14px; }", ""]
for media in order:
    if media is None:
        lines += blocks[media]
    else:
        lines.append(media + " {"); lines += ["  " + r for r in blocks[media]]; lines.append("}")
    lines.append("")
out = os.path.join(SRC, "styles", "doctorTypography.css")
open(out, "w", encoding="utf-8").write("\n".join(lines))
print("rules:", sum(len(v) for v in blocks.values()), "->", out)
