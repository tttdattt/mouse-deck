import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BRAND_LOGOS_TS = REPO_ROOT / 'src' / 'utils' / 'brandLogos.ts'
PUBLIC_DIR = REPO_ROOT / 'public'
OUT_HTML = REPO_ROOT / 'scripts' / 'brand-logos-qa.html'

def parse_brand_logos():
    text = BRAND_LOGOS_TS.read_text(encoding='utf-8')
    brands = []
    block_pattern = re.compile(r'(\w+):\s*\{([^}]+)\}', re.MULTILINE)
    for m in block_pattern.finditer(text):
        brand_id = m.group(1)
        body = m.group(2)
        full_match = re.search(r'full:\s*[\'"]([^\'"]+)[\'"]', body)
        wordmark_match = re.search(r'wordmark:\s*[\'"]([^\'"]+)[\'"]', body)
        ws_match = re.search(r'wordmarkScale:\s*([0-9.]+)', body)
        fs_match = re.search(r'fullScale:\s*([0-9.]+)', body)
        
        if full_match and wordmark_match:
            brands.append({
                'id': brand_id,
                'full': full_match.group(1),
                'wordmark': wordmark_match.group(1),
                'wordmarkScale': float(ws_match.group(1)) if ws_match else 1.0,
                'fullScale': float(fs_match.group(1)) if fs_match else 1.0,
            })
    return brands

def generate_qa_html():
    brands = parse_brand_logos()
    html_lines = [
        '<!DOCTYPE html>',
        '<html lang="ja">',
        '<head>',
        '<meta charset="UTF-8">',
        '<title>MOUSE DECK Brand Logos QA Sheet</title>',
        '<style>',
        '  body { margin: 0; padding: 24px; background: #0B0B0D; color: #F4F4F6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }',
        '  h1 { font-size: 16px; margin: 0 0 16px 0; color: #A1A1AA; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }',
        '  .section { margin-bottom: 28px; background: #111113; border: 1px solid rgba(255,255,255,0.08); padding: 16px 20px; border-radius: 6px; }',
        '  .marquee-bar { display: flex; align-items: center; gap: 8px; overflow-x: auto; padding: 12px 8px; border-top: 1px solid rgba(255,255,255,0.06); border-bottom: 1px solid rgba(255,255,255,0.06); }',
        '  .brand-btn { display: inline-flex; align-items: center; justify-content: center; height: 32px; padding: 0 12px; background: rgba(255,255,255,0.03); border-bottom: 2px solid transparent; flex-shrink: 0; }',
        '  .brand-btn.active { border-color: #FF5500; background: rgba(255,85,0,0.12); }',
        '  .brand-btn img { max-height: 22px; width: auto; object-fit: contain; }',
        '  .grid-full { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; margin-top: 12px; }',
        '  .full-card { background: #161619; border: 1px solid rgba(255,255,255,0.06); padding: 14px 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 80px; }',
        '  .full-card .label { font-size: 11px; color: #71717A; margin-top: 8px; text-transform: uppercase; letter-spacing: 0.08em; }',
        '  .full-card img { max-height: 58px; max-width: 220px; object-fit: contain; }',
        '</style>',
        '</head>',
        '<body>',
        '  <h1>MOUSE DECK Brand Logos Optical QA Sheet</h1>',
        '  <div class="section">',
        '    <h1>1. Wordmarks in Marquee Strip (h-8 button, max-height 22px)</h1>',
        '    <div class="marquee-bar">',
    ]

    for b in brands:
        ws = b['wordmarkScale']
        h_px = min(22, round(14 * ws))
        img_src = (PUBLIC_DIR / b['wordmark'].lstrip('/')).as_uri()
        html_lines.append(
            f'      <div class="brand-btn" title="{b["id"]} (scale: {ws}, h: {h_px}px)">'
            f'<img src="{img_src}" style="height: {h_px}px;" alt="{b["id"]}">'
            f'</div>'
        )

    html_lines.extend([
        '    </div>',
        '  </div>',
        '  <div class="section">',
        '    <h1>2. Selected Brand Full Logos (Right-Edge Overlay, max-height 58px)</h1>',
        '    <div class="grid-full">',
    ])

    for b in brands:
        fs = b['fullScale']
        h_px = min(58, round(54 * fs))
        img_src = (PUBLIC_DIR / b['full'].lstrip('/')).as_uri()
        html_lines.append(
            f'      <div class="full-card">'
            f'        <img src="{img_src}" style="height: {h_px}px;" alt="{b["id"]}">'
            f'        <div class="label">{b["id"]} (scale: {fs}, h: {h_px}px)</div>'
            f'      </div>'
        )

    html_lines.extend([
        '    </div>',
        '  </div>',
        '</body>',
        '</html>'
    ])

    OUT_HTML.write_text('\n'.join(html_lines), encoding='utf-8')
    print(f'Wrote QA HTML for {len(brands)} brands to {OUT_HTML}')

if __name__ == '__main__':
    generate_qa_html()
