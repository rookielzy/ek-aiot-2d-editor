"""Built public shells: host callbacks, history, focus, resize and instance isolation."""
import argparse
import json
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
        page = browser.new_page(viewport={'width': 2880, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base + '/shell-acceptance.html?extensions&multiple')
        page.wait_for_function('window.shellAcceptance?.stages().length === 2')
        shell = page.locator('.instance').first
        second = page.locator('.instance').nth(1)
        expect(shell.get_by_role('button', name='宿主发布', exact=True)).to_be_disabled()
        expect(second.get_by_role('button', name='Host publish', exact=True)).to_be_disabled()
        original = page.evaluate('window.shellAcceptance.documents()[0]')
        other = page.evaluate('window.shellAcceptance.documents()[1]')
        node = original['nodes'][0]['id']
        page.evaluate('(id) => window.shellAcceptance.select([id])', node)
        shell.get_by_role('button', name='宿主发布', exact=True).click()
        assert page.evaluate('window.shellAcceptance.hostCalls') == [1, 0]
        rename = shell.get_by_role('button', name='宿主重命名', exact=True)
        rename.focus()
        page.keyboard.press('Delete')
        assert page.evaluate('window.shellAcceptance.documents()[0]') == original
        rename.click()
        assert page.evaluate('window.shellAcceptance.documents()[0].nodes[0].name') == 'Host name'
        shell.get_by_role('button', name='撤销', exact=True).click()
        assert page.evaluate('window.shellAcceptance.documents()[0].nodes[0].name') == original['nodes'][0]['name']
        rename.focus()
        # Visible controls inherit the owning root; do not inspect implementation class names.
        colors = [button.evaluate('(el) => ({ color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor })')
                  for button in [rename, second.get_by_role('button', name='Host rename', exact=True)]]
        assert colors[0]['background'] != colors[1]['background'], colors
        before = page.evaluate('window.shellAcceptance.stages()[0].width()')
        view_before = page.evaluate('(() => { const s = window.shellAcceptance.stages()[0]; return {position: s.position(), scale: s.scale()}; })()')
        page.evaluate('window.shellAcceptance.setPanels({resources: false, properties: false})')
        expect(shell.get_by_role('button', name='属性面板', exact=True)).to_be_focused()
        page.wait_for_function('(before) => window.shellAcceptance.stages()[0].width() > before', arg=before)
        expanded = page.evaluate('window.shellAcceptance.stages()[0].width()')
        # Host reopens, then a user request flows back through the controlled callback.
        page.evaluate('window.shellAcceptance.setPanels({resources: true, properties: true})')
        page.wait_for_function('(before) => window.shellAcceptance.stages()[0].width() === before', arg=before)
        shell.get_by_role('button', name='资源面板', exact=True).click()
        expect(shell.get_by_role('button', name='资源面板', exact=True)).to_have_attribute('aria-expanded', 'false')
        shell.get_by_role('button', name='资源面板', exact=True).click()
        page.wait_for_function('(before) => window.shellAcceptance.stages()[0].width() === before', arg=before)
        assert page.evaluate('(() => { const s = window.shellAcceptance.stages()[0]; return {position: s.position(), scale: s.scale()}; })()') == view_before
        assert page.evaluate('window.shellAcceptance.documents()[1]') == other
        page.evaluate('window.shellAcceptance.setMode("preview")')
        expect(shell.get_by_role('button', name='宿主发布', exact=True)).to_have_count(0)
        expect(rename).to_be_disabled()
        rename.evaluate('(el) => el.click()')
        assert page.evaluate('window.shellAcceptance.documents()[0].nodes[0].name') == original['nodes'][0]['name']
        page.evaluate('window.shellAcceptance.setMode("edit")')
        expect(shell.get_by_role('button', name='宿主发布', exact=True)).to_be_enabled()
        page.screenshot(path=str(output / f'{framework}-extensions.png'), full_page=True)
        for width in [375, 768, 1024, 1440]:
            page.set_viewport_size({'width': width, 'height': 1000})
            page.evaluate('window.shellAcceptance.setPanels({resources: false, properties: true})')
            expect(rename).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.wait_for_function('window.shellAcceptance.stages().every(s => Math.abs(s.width() - s.container().clientWidth) < 2)')
        # Defaults remain complete without extension configuration.
        page.goto(base + '/shell-acceptance.html')
        page.wait_for_function('window.shellAcceptance?.stages().length === 1')
        expect(page.get_by_role('button', name='资源面板', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='属性面板', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='数据源', exact=True).first).to_be_visible()
        assert not errors, errors
        results.append({'framework': framework, 'collapsedWidth': expanded, 'restoredWidth': before,
                        'extensionColors': colors, 'widths': [375, 768, 1024, 1440], 'pageErrors': errors})
        page.close()
    browser.close()
(output / 'results.json').write_text(json.dumps(results, indent=2, ensure_ascii=False) + '\n')
print(json.dumps(results, ensure_ascii=False), flush=True)
