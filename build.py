"""Bundle the project into one HTML file: python3 build.py"""
import base64, pathlib, re
root = pathlib.Path(__file__).parent
read = lambda p: (root / p).read_text()
html = read('index.html')
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<style>\n' + read('css/style.css') + '</style>')
html = re.sub(r'<script src="(js/[\w.]+)"></script>', lambda m: '<script>\n' + read(m[1]) + '</script>', html)
for photo in sorted((root / 'assets/cars').glob('*.jpg')):     # car pictures go inside the single file
    uri = 'data:image/jpeg;base64,' + base64.b64encode(photo.read_bytes()).decode()
    html = html.replace('assets/cars/' + photo.name, uri)
(root / 'trionce-racing-full.html').write_text(html)
