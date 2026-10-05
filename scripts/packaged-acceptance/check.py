"""One installed-host session: real import, material, properties, HTTP runtime and PNG."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import struct
import threading
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--vue', required=True)
parser.add_argument('--react', required=True)
parser.add_argument('--chrome', required=True)
args = parser.parse_args()
output = Path(__file__).parent
requests = []

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass
    def do_POST(self):
        requests.append(json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0')))))
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(b'{"values":{"probe:value":24}}')
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
results = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=['--no-sandbox'])
        for framework, base in [('vue', args.vue), ('react', args.react)]:
            page = browser.new_page(viewport={'width': 1440, 'height': 1000})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('dialog', lambda dialog: dialog.accept())
            page.goto(base + '/shell-acceptance.html?runtime')
            page.wait_for_function('window.shellAcceptance?.stages().length === 1')
            shell = page.get_by_role('region', name='2D Editor', exact=True)
            host = page.get_by_role('button', name='Host control', exact=True)
            style = '(e) => { const s=getComputedStyle(e); return {color:s.color,background:s.backgroundColor,border:s.borderTopStyle,font:s.fontFamily}; }'
            expected = {'color': 'rgb(131, 24, 67)', 'background': 'rgb(252, 231, 243)', 'border': 'dashed', 'font': 'monospace'}
            assert host.evaluate(style) == expected
            editor_style = shell.get_by_role('button', name='文档', exact=True).evaluate(style)
            assert editor_style['background'] != expected['background'], (framework, editor_style)
            assert editor_style['border'] != 'dashed', (framework, editor_style)
            assert editor_style['font'] != 'monospace', (framework, editor_style)
            source = page.evaluate('window.shellAcceptance.documents()[0]')
            shell.get_by_role('button', name='文档', exact=True).click()
            with page.expect_file_chooser() as chooser:
                shell.get_by_role('menuitem', name='导入 JSON', exact=True).click()
            chooser.value.set_files({'name':'existing-project.json', 'mimeType':'application/json', 'buffer':json.dumps(source).encode()})
            expect(shell.get_by_role('status')).to_contain_text('导入成功')
            assert page.evaluate('window.shellAcceptance.documents()[0]') == source
            # Real native material drag, with both panels visible at desktop width.
            shell.get_by_role('searchbox', name='搜索物料', exact=True).fill('矩形')
            card = shell.locator('[draggable="true"][aria-label="矩形"]')
            box = card.bounding_box()
            target = page.evaluate('''() => { const b=window.shellAcceptance.stages()[0].container().getBoundingClientRect(); return {x:b.right-30,y:b.y+b.height*.7}; }''')
            page.mouse.move(box['x']+box['width']/2, box['y']+box['height']/2)
            page.mouse.down()
            page.mouse.move(target['x'], target['y'], steps=20)
            page.mouse.up()
            page.wait_for_function('(n) => window.shellAcceptance.documents()[0].nodes.length === n+1', arg=len(source['nodes']))
            properties = shell.get_by_role('tabpanel', name='属性', exact=True)
            name = properties.get_by_label('名称', exact=True)
            name.fill('Packaged rectangle')
            name.press('Enter')
            page.wait_for_function('window.shellAcceptance.documents()[0].nodes.at(-1).name === "Packaged rectangle"')
            shell.get_by_role('button', name='撤销', exact=True).click()
            page.wait_for_function('window.shellAcceptance.documents()[0].nodes.at(-1).name !== "Packaged rectangle"')
            shell.get_by_role('button', name='重做', exact=True).click()
            page.wait_for_function('window.shellAcceptance.documents()[0].nodes.at(-1).name === "Packaged rectangle"')
            shell.get_by_role('tab', name='图层', exact=True).click()
            layer = shell.get_by_role('option').filter(has_text='Packaged rectangle')
            expect(layer).to_be_visible()
            layer.click()
            assert page.evaluate('window.shellAcceptance.selection()[0]') == [page.evaluate('window.shellAcceptance.documents()[0].nodes.at(-1).id')]
            page.screenshot(path=str(output / f'{framework}-A.png'))
            trigger = shell.get_by_role('button', name='数据源', exact=True).first
            trigger.click()
            dialog = page.get_by_role('dialog', name='HTTP 数据源', exact=True)
            dialog.get_by_role('button', name='新增数据源', exact=True).click()
            url = dialog.get_by_label('URL', exact=True)
            url.fill(f'http://127.0.0.1:{server.server_port}/values')
            url.press('Enter')
            dialog.get_by_label('模式', exact=True).select_option('object')
            field = dialog.get_by_label('对象路径', exact=True)
            field.fill('values')
            field.press('Enter')
            dialog.get_by_role('button', name='测试当前', exact=True).click()
            expect(dialog.get_by_text('映射值', exact=True).locator('..').locator('pre')).to_contain_text('"probe:value": 24')
            assert 'probe:value' in requests[-1]['keys']
            # Every visible editor control keeps its skin, including primary buttons without a border utility.
            controls = dialog.locator('button, input, select, textarea').evaluate_all('''els => els.filter(e => e.getClientRects().length).map(e => { const s=getComputedStyle(e); return {name:e.textContent, background:s.backgroundColor, border:s.borderTopColor, width:parseFloat(s.borderTopWidth)}; })''')
            assert all(c['background'] != 'rgb(252, 231, 243)' for c in controls), (framework, controls)
            assert all(c['width'] == 0 or c['border'] != 'rgb(190, 24, 93)' for c in controls), (framework, controls)
            page.screenshot(path=str(output / f'{framework}-dataset.png'))
            dialog.get_by_role('button', name='关闭', exact=True).click()
            expect(trigger).to_be_focused()
            page.get_by_role('combobox', name='主题', exact=True).select_option('dark')
            page.screenshot(path=str(output / f'{framework}-dark.png'))
            assert host.evaluate(style) == expected
            page.evaluate('window.shellAcceptance.setMode("display")')
            page.wait_for_function('window.shellAcceptance.stages()[0].find("Text").some(t => t.text().includes("24 °C"))')
            shell.get_by_role('combobox', name='PNG 倍率', exact=True).select_option('1')
            with page.expect_download() as download:
                shell.get_by_role('button', name='导出 PNG', exact=True).click()
            png = Path(download.value.path()).read_bytes()
            assert png[:8] == b'\x89PNG\r\n\x1a\n'
            assert struct.unpack('>II', png[16:24]) == (1280, 720)
            final = page.evaluate('window.shellAcceptance.documents()[0]')
            assert final['nodes'][0]['businessData'] == source['nodes'][0]['businessData']
            assert final['topologicalConnections'] == source['topologicalConnections']
            # Canvas-only is an explicit host layout, independently of display mode.
            for mode in ['edit', 'preview', 'display']:
                page.goto(base + '/shell-acceptance.html?canvas-only&empty&mode=' + mode)
                page.wait_for_function('window.shellAcceptance?.stages().length === 1')
                assert page.evaluate('window.shellAcceptance.documents()[0].nodes.length') == 0
                expect(page.get_by_role('button', name='资源面板', exact=True)).to_have_count(0)
                expect(page.get_by_role('button', name='属性面板', exact=True)).to_have_count(0)
            assert not errors, errors
            results.append({'framework':framework, 'importMaterialPropertyHistoryLayerHttpRuntimePng':True, 'hostStyle':expected, 'canvasOnlyModes':['edit','preview','display'], 'errors':errors})
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
(output / 'results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2)+'\n')
print(json.dumps(results, ensure_ascii=False))
