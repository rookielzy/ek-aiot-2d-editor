"""Public shell file chooser, document workflows, menus and real Stage downloads."""
import argparse
import json
import struct
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--vue', default='http://127.0.0.1:5187')
parser.add_argument('--react', default='http://127.0.0.1:5188')
parser.add_argument('--chrome', default='/home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome')
args = parser.parse_args()
output = Path(__file__).parent
results = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=['--no-sandbox'])
    for framework, base in [('vue', args.vue), ('react', args.react)]:
        print(framework, flush=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())
        page.goto(base + '/shell-acceptance.html?multiple')
        page.wait_for_function('window.shellAcceptance?.stages().length === 2')
        shell = page.locator('.instance').first
        other = page.evaluate('window.shellAcceptance.documents()[1]')
        source = page.evaluate('window.shellAcceptance.documents()[0]')
        source['canvas']['sizeMode'] = 'fixed'
        source['canvas']['fixedSize'] = {'width': 320, 'height': 240}
        source['nodes'] = [{
            'id': 'imported', 'type': 'rect', 'name': 'Imported rectangle',
            'visual': {'x': 30, 'y': 30, 'width': 80, 'height': 60, 'rotation': 0, 'zIndex': 0,
                       'scaleX': 1, 'scaleY': 1, 'opacity': 1, 'visible': True,
                       'fill': '#225588', 'stroke': '#111111', 'strokeWidth': 2},
            'businessData': {'deviceInfo': {'isBound': False}, 'dataBindings': []}}]
        source['topologicalConnections'] = []
        source['runtimeDatasets'] = []
        reason = shell.get_by_role('note', name='请先选择图元').first
        page.keyboard.press('Tab')
        reason.focus()
        expect(reason).to_be_focused()
        expect(shell.get_by_text('请先选择图元', exact=True).first).to_be_visible()
        expect(shell.get_by_role('tooltip', include_hidden=True)).to_contain_text('请先选择图元')
        assert reason.get_attribute('aria-describedby')
        page.keyboard.press('Delete')
        def menu():
            shell.get_by_role('button', name='文档', exact=True).click()
            expect(shell.get_by_role('menu')).to_be_visible()
        for version in [1, 2]:
            doc = {**source, 'schemaVersion': version}
            if version == 1:
                doc.pop('topologicalConnections', None)
                doc.pop('runtimeDatasets', None)
                legacy = {**source['nodes'][0], 'type': 'pipe_path', 'name': 'Legacy visual pipe'}
                legacy['visual'] = {**legacy['visual'], 'height': 8}
                legacy['geometryData'] = {
                    'kind': 'pipe_path', 'points': [{'x': 0, 'y': 4}, {'x': 80, 'y': 4}],
                    'cornerRadius': 0, 'dashed': False, 'arrowStart': False, 'arrowEnd': True,
                    'flowEnabled': True, 'flowSpeed': 1}
                doc['nodes'] = [legacy]
            menu()
            with page.expect_file_chooser() as chooser:
                shell.get_by_role('menuitem', name='导入 JSON', exact=True).click()
            chooser.value.set_files({'name': 'document.json', 'mimeType': 'application/json', 'buffer': json.dumps(doc).encode()})
            expect(shell.get_by_role('status')).to_contain_text('导入成功')
            page.wait_for_function("window.shellAcceptance.documents()[0].nodes[0]?.id === 'imported'")
            imported = page.evaluate('window.shellAcceptance.documents()[0]')
            assert imported['schemaVersion'] == 2 and imported['topologicalConnections'] == []
            if version == 1:
                assert imported['nodes'][0]['geometryData']['kind'] == 'pipe_path'
                assert imported['nodes'][0]['geometryData']['flowEnabled'] is True
            page.evaluate("window.shellAcceptance.select(['imported'])")
            shell.get_by_role('button', name='复制', exact=True).click()
            shell.get_by_role('button', name='粘贴', exact=True).click()
            page.wait_for_function('window.shellAcceptance.documents()[0].nodes.length === 2')
            shell.get_by_role('button', name='撤销', exact=True).click()
            page.wait_for_function('window.shellAcceptance.documents()[0].nodes.length === 1')
            shell.get_by_role('button', name='重做', exact=True).click()
            page.wait_for_function('window.shellAcceptance.documents()[0].nodes.length === 2')
            edited = page.evaluate('window.shellAcceptance.documents()[0]')
            menu()
            before = page.evaluate('window.shellAcceptance.documents()')
            for key in ['Delete', 'Control+z', 'Control+c', 'Control+v']:
                page.keyboard.press(key)
            assert page.evaluate('window.shellAcceptance.documents()') == before
            with page.expect_download() as download:
                shell.get_by_role('menuitem', name='导出 JSON', exact=True).click()
            assert download.value.suggested_filename.startswith('ek-aiot-2d-editor.schema1.')
            assert json.loads(Path(download.value.path()).read_text()) == edited
        menu()
        page.keyboard.press('Escape')
        expect(shell.get_by_role('button', name='文档', exact=True)).to_be_focused()
        menu()
        with page.expect_file_chooser() as chooser:
            shell.get_by_role('menuitem', name='导入 JSON', exact=True).click()
        chooser.value.set_files({'name': 'bad.json', 'mimeType': 'application/json', 'buffer': b'bad json'})
        expect(shell.get_by_role('alert')).to_contain_text('导入失败')
        assert page.evaluate('window.shellAcceptance.documents()[0]') == edited
        assert page.evaluate('window.shellAcceptance.documents()[1]') == other
        # Second instance menu remains inside its own dark theme and accent.
        second = page.locator('.instance').nth(1)
        second.get_by_role('button', name='文档', exact=True).click()
        themed_menu = second.get_by_role('menu')
        expect(themed_menu).to_be_visible()
        assert themed_menu.evaluate("e => e.closest('[data-ek-theme]').dataset.ekTheme") == 'dark'
        assert themed_menu.evaluate("e => getComputedStyle(e).getPropertyValue('--ek-accent').trim()") == '#087e72'
        page.keyboard.press('Escape')
        # Display mode still exports actual Konva Stage images at all supported scales.
        page.evaluate("window.shellAcceptance.setMode('display')")
        expect(shell.get_by_role('button', name='文档', exact=True)).to_have_count(0)
        for ratio in [1, 2, 3]:
            shell.get_by_role('combobox', name='PNG 倍率', exact=True).select_option(str(ratio))
            with page.expect_download() as download:
                shell.get_by_role('button', name='导出 PNG', exact=True).click()
            png = Path(download.value.path()).read_bytes()
            assert png[:8] == b'\x89PNG\r\n\x1a\n'
            assert struct.unpack('>II', png[16:24]) == (320 * ratio, 240 * ratio)
            assert download.value.suggested_filename.startswith('ek-aiot-2d-editor.')
            assert download.value.suggested_filename.endswith('.png')
        page.screenshot(path=str(output / f'{framework}-document-workflows.png'))
        page.evaluate("window.shellAcceptance.setMode('edit')")
        for width in [375, 768, 1024, 1440]:
            page.set_viewport_size({'width': width, 'height': 1000})
            menu()
            box = shell.get_by_role('menu').bounding_box()
            assert box['x'] >= 0 and box['x'] + box['width'] <= width + 1, box
            expect(shell.get_by_role('menuitem', name='导入 JSON', exact=True)).to_be_visible()
            page.keyboard.press('Escape')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        menu()
        page.screenshot(path=str(output / f'{framework}-document-menu.png'))
        page.keyboard.press('Escape')
        assert errors == [], errors
        results.append({'framework': framework, 'versions': [1, 2], 'pngRatios': [1, 2, 3], 'errors': errors})
        page.close()
    browser.close()
(output / 'browser-results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(results, ensure_ascii=False))
