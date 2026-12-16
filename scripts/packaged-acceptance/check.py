"""One installed-host session: real import, material, properties, v4 IoT data sources, and PNG."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import struct
import threading
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--vue', required=True)
parser.add_argument('--react', required=True)
parser.add_argument('--chrome', required=True)
args = parser.parse_args()
output = Path(__file__).parent
requests = []

DEVICE_LIST_PAYLOAD = [
    {'deviceId': 'probe', 'deviceName': 'Probe Sensor'},
]

DEVICE_REALTIME_PAYLOAD = [
    {
        'deviceId': 'probe',
        'runningStatus': 1,
        'runningStatusEnum': [{'value': 1, 'desc': '运行中'}],
        'observedAt': '2026-12-15T00:00:00Z',
        'data': [
            {
                'key': 'value',
                'desc': '温度',
                'valueType': 'number',
                'value': 24,
                'unit': '°C',
            }
        ],
    }
]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def _send_cors_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key')

    def _send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self._send_cors_headers()
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        pathname = urlsplit(self.path).path
        requests.append({'method': 'GET', 'path': pathname})
        if pathname == '/api/devices':
            self._send_json(200, DEVICE_LIST_PAYLOAD)
            return
        if pathname == '/api/devices/realtime':
            self._send_json(200, DEVICE_REALTIME_PAYLOAD)
            return
        self._send_json(404, {'error': 'not-found'})


def assert_dialog_controls_keep_editor_skin(dialog, framework):
    controls = dialog.locator('button, input, select, textarea').evaluate_all(
        '''els => els.filter(e => e.getClientRects().length).map(e => {
            const s = getComputedStyle(e);
            return {
                name: e.textContent,
                background: s.backgroundColor,
                border: s.borderTopColor,
                width: parseFloat(s.borderTopWidth),
            };
        })'''
    )
    assert all(c['background'] != 'rgb(252, 231, 243)' for c in controls), (framework, controls)
    assert all(c['width'] == 0 or c['border'] != 'rgb(190, 24, 93)' for c in controls), (framework, controls)


server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
results = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=['--no-sandbox'])
        for framework, base in [('vue', args.vue), ('react', args.react)]:
            requests.clear()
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
            probe_id = source['nodes'][0]['id']
            shell.get_by_role('button', name='文档', exact=True).click()
            with page.expect_file_chooser() as chooser:
                shell.get_by_role('menuitem', name='导入 JSON', exact=True).click()
            chooser.value.set_files({'name': 'existing-project.json', 'mimeType': 'application/json', 'buffer': json.dumps(source).encode()})
            expect(shell.get_by_role('status')).to_contain_text('导入成功')
            assert page.evaluate('window.shellAcceptance.documents()[0]') == source

            # Real native material drag, with both panels visible at desktop width.
            shell.get_by_role('searchbox', name='搜索物料', exact=True).fill('矩形')
            card = shell.locator('[draggable="true"][aria-label="矩形"]')
            box = card.bounding_box()
            target = page.evaluate('''() => { const b=window.shellAcceptance.stages()[0].container().getBoundingClientRect(); return {x:b.right-30,y:b.y+b.height*.7}; }''')
            page.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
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

            # v4 Data Sources: open left-rail panel -> create connection -> configure & test endpoints -> bind device.
            data_toggle = shell.locator('[data-shell-toggle="data"]')
            data_toggle.click()
            ds_panel = shell.locator('[data-panel-view="data"]')
            expect(ds_panel).to_be_visible()

            ds_panel.get_by_role('button', name='新建连接', exact=True).click()
            conn_dialog = shell.get_by_role('dialog', name='新建连接', exact=True)
            expect(conn_dialog).to_be_visible()
            conn_dialog.get_by_label('连接名称', exact=True).fill('Acceptance IoT')
            conn_dialog.get_by_label('服务地址', exact=True).fill(f'http://127.0.0.1:{server.server_port}')
            assert_dialog_controls_keep_editor_skin(conn_dialog, framework)
            conn_dialog.get_by_role('button', name='保存连接', exact=True).click()
            expect(conn_dialog).to_have_count(0)
            expect(ds_panel.get_by_text('Acceptance IoT', exact=True)).to_be_visible()

            # Configure and test deviceList endpoint.
            ds_panel.get_by_role('button', name='配置 Acceptance IoT 的设备列表接口', exact=True).click()
            list_dialog = shell.get_by_role('dialog', name='设备列表', exact=True)
            expect(list_dialog).to_be_visible()
            list_dialog.get_by_label('请求路径', exact=True).fill('/api/devices')
            list_dialog.get_by_role('button', name='运行请求', exact=True).click()
            expect(list_dialog.get_by_text('1 条记录', exact=True)).to_be_visible()
            assert any(r['path'] == '/api/devices' for r in requests), (framework, requests)
            list_dialog.get_by_role('button', name='保存接口', exact=True).click()
            expect(list_dialog.get_by_text('接口已保存。', exact=True)).to_be_visible()
            list_dialog.get_by_role('button', name='关闭请求', exact=True).click()
            expect(list_dialog).to_have_count(0)

            # Configure and test deviceRealtime endpoint.
            ds_panel.get_by_role('button', name='配置 Acceptance IoT 的设备实时数据接口', exact=True).click()
            rt_dialog = shell.get_by_role('dialog', name='设备实时数据', exact=True)
            expect(rt_dialog).to_be_visible()
            rt_dialog.get_by_label('请求路径', exact=True).fill('/api/devices/realtime')
            rt_dialog.get_by_role('button', name='运行请求', exact=True).click()
            expect(rt_dialog.get_by_text('1 条记录', exact=True)).to_be_visible()
            expect(rt_dialog.locator('pre[aria-label="解析后的 JSON 正文"]')).to_contain_text('"value": 24')
            assert any(r['path'] == '/api/devices/realtime' for r in requests), (framework, requests)
            assert_dialog_controls_keep_editor_skin(rt_dialog, framework)
            rt_dialog.get_by_role('button', name='保存接口', exact=True).click()
            expect(rt_dialog.get_by_text('接口已保存。', exact=True)).to_be_visible()
            page.screenshot(path=str(output / f'{framework}-dataset.png'))
            rt_dialog.get_by_role('button', name='关闭请求', exact=True).click()
            expect(rt_dialog).to_have_count(0)

            # Select probe node and bind it to Acceptance IoT -> Probe Sensor via DeviceSelect.
            page.evaluate('(id) => window.shellAcceptance.select([id])', arg=probe_id)
            properties.get_by_role('combobox', name='数据源', exact=True).select_option(label='Acceptance IoT')
            device_picker = properties.locator('[aria-label="按设备名称或设备 ID 搜索"]').first
            expect(device_picker).to_be_visible()
            device_picker.click()
            device_option = (
                properties.get_by_role('listbox', name='按设备名称或设备 ID 搜索', exact=True)
                .get_by_role('option')
                .filter(has_text='Probe Sensor')
            )
            expect(device_option).to_be_visible()
            device_option.click()
            binding_summary = properties.get_by_role('region', name='当前设备绑定', exact=True)
            expect(binding_summary).to_contain_text('Acceptance IoT')
            expect(binding_summary).to_contain_text('probe')

            # Dark theme, display mode live telemetry + host overlay, PNG export, return to edit mode.
            page.get_by_role('combobox', name='主题', exact=True).select_option('dark')
            page.screenshot(path=str(output / f'{framework}-dark.png'))
            assert host.evaluate(style) == expected
            page.evaluate('window.shellAcceptance.setMode("display")')
            page.wait_for_function('window.shellAcceptance.stages()[0].find("Text").some(t => t.text().includes("24 °C"))')
            page.wait_for_function('window.shellAcceptance.stages()[0].find("Text").some(t => t.text().includes("7 °C"))')
            shell.get_by_role('combobox', name='PNG 倍率', exact=True).select_option('1')
            with page.expect_download() as download:
                shell.get_by_role('button', name='导出 PNG', exact=True).click()
            png = Path(download.value.path()).read_bytes()
            assert png[:8] == b'\x89PNG\r\n\x1a\n'
            assert struct.unpack('>II', png[16:24]) == (1280, 720)
            page.evaluate('window.shellAcceptance.setMode("edit")')
            expect(shell.locator('[data-shell-toggle="data"]')).to_be_visible()

            final = page.evaluate('window.shellAcceptance.documents()[0]')
            assert final['schemaVersion'] == 4
            assert final['nodes'][0]['businessData']['dataBindings'] == source['nodes'][0]['businessData']['dataBindings']
            assert final['nodes'][0]['businessData']['deviceInfo']['isBound'] is True
            assert final['nodes'][0]['businessData']['deviceInfo']['deviceId'] == 'probe'
            binding = final['dataSources']['bindings'][probe_id]
            assert binding['deviceId'] == 'probe'
            conn = final['dataSources']['connections'][binding['connectionId']]
            assert conn['name'] == 'Acceptance IoT'
            assert conn['deviceEndpoints']['deviceList']['path'] == '/api/devices'
            assert conn['deviceEndpoints']['deviceRealtime']['path'] == '/api/devices/realtime'
            assert final['topologicalConnections'] == source['topologicalConnections']

            # Canvas-only is an explicit host layout, independently of display mode.
            for mode in ['edit', 'preview', 'display']:
                page.goto(base + '/shell-acceptance.html?canvas-only&empty&mode=' + mode)
                page.wait_for_function('window.shellAcceptance?.stages().length === 1')
                assert page.evaluate('window.shellAcceptance.documents()[0].nodes.length') == 0
                expect(page.get_by_role('button', name='资源面板', exact=True)).to_have_count(0)
                expect(page.get_by_role('button', name='属性面板', exact=True)).to_have_count(0)
            assert not errors, errors
            results.append({'framework': framework, 'importMaterialPropertyHistoryLayerDataSourcesRuntimePng': True, 'hostStyle': expected, 'canvasOnlyModes': ['edit', 'preview', 'display'], 'errors': errors})
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
(output / 'results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(results, ensure_ascii=False))
