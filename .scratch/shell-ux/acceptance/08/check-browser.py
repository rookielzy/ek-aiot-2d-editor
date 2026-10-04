"""Device point configuration through built public shells and real Konva text."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--vue', default='http://127.0.0.1:5189')
parser.add_argument('--react', default='http://127.0.0.1:5190')
parser.add_argument('--chrome', default='/home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome')
args = parser.parse_args()
output = Path(__file__).parent
results = []

def doc(page):
    return page.evaluate('window.shellAcceptance.documents()[0]')

def wait_text(page, text):
    page.wait_for_function("text => window.shellAcceptance.stages()[0].find('Text').some(n => n.text() === text)", arg=text)

def edit(region, name, value):
    field = region.get_by_label(name, exact=True)
    field.fill(value)
    field.press('Enter')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=['--no-sandbox'])
    for framework, base in [('vue', args.vue), ('react', args.react)]:
        for width in [375, 768, 1024, 1440]:
            print(framework, width, flush=True)
            page = browser.new_page(viewport={'width':width,'height':900})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(base + '/shell-acceptance.html' + ('?dark' if width in [768,1440] else ''))
            page.wait_for_function('window.shellAcceptance?.stages().length === 1')
            page.evaluate("""() => {
              const document = structuredClone(window.shellAcceptance.documents()[0]);
              document.nodes[0].businessData = {deviceInfo:{isBound:false},dataBindings:[]};
              window.shellAcceptance.replaceDocument(document);
              window.shellAcceptance.select([document.nodes[0].id]);
            }""")
            shell = page.get_by_role('region', name='2D Editor', exact=True)
            props = shell.get_by_role('button', name='属性面板', exact=True)
            if props.get_attribute('aria-expanded') == 'false': props.click()
            devices = shell.get_by_role('region', name='设备绑定', exact=True)
            points = shell.get_by_role('region', name='动态测点挂载', exact=True)
            add = points.get_by_role('button', name='新增测点', exact=True)
            expect(add).to_be_disabled()
            assert points.get_by_text('动态测点挂载', exact=True).bounding_box()['height'] <= 24
            expect(points).to_contain_text('请先绑定设备')
            edit(devices, '设备 ID', 'probe')
            edit(devices, '设备名称', 'Probe')
            expect(devices).to_contain_text('已绑定')
            add.click()
            edit(points, '测点标识', 'temperature')
            edit(points, '测点名称', 'Temperature')
            for name, value in [('X','12'),('Y','-30'),('字号','18'),('字体','Verdana'),('单位','°C'),('精度','2'),('前缀','T='),('后缀','!')]:
                edit(points, name, value)
            points.get_by_label('对齐', exact=True).select_option('right')
            binding = doc(page)['nodes'][0]['businessData']['dataBindings'][0]
            assert binding['relativeVisual'] == {'x':12,'y':-30,'fontSize':18,'fill':'#0f172a','fontFamily':'Verdana','align':'right','visible':True}, binding
            assert binding['format'] == {'unit':'°C','precision':2,'prefix':'T=','suffix':'!'}, binding
            color = points.get_by_label('颜色', exact=True)
            color.evaluate("e => {e.value='#224466';e.dispatchEvent(new Event('input',{bubbles:true}));}")
            page.wait_for_function("window.shellAcceptance.stages()[0].find('Text').some(n=>n.text()==='T=-- °C!' && n.fill()==='#224466')")
            assert doc(page)['nodes'][0]['businessData']['dataBindings'][0]['relativeVisual']['fill'] == '#0f172a'
            color.evaluate("e => e.dispatchEvent(new Event('change',{bubbles:true}))")
            page.wait_for_function("window.shellAcceptance.documents()[0].nodes[0].businessData.dataBindings[0].relativeVisual.fill === '#224466'")
            color.scroll_into_view_if_needed()
            density = color.bounding_box()['height']
            assert density <= 34 if shell.bounding_box()["width"] >= 1024 else density >= 44
            point_name = points.get_by_label('测点名称', exact=True)
            point_name.fill('Discarded');point_name.press('Escape')
            expect(point_name).to_have_value('Temperature')
            point_name.focus();point_name.press('Delete');point_name.press('Escape')
            assert len(doc(page)['nodes']) > 0
            visible = points.get_by_label('显示', exact=True)
            visible.uncheck()
            assert doc(page)['nodes'][0]['businessData']['dataBindings'][0]['relativeVisual']['visible'] is False
            shell.get_by_role('button', name='撤销', exact=True).click()
            expect(visible).to_be_checked()
            points.get_by_role('button', name='删除', exact=True).click()
            assert len(doc(page)['nodes'][0]['businessData']['dataBindings']) == 0
            shell.get_by_role('button', name='撤销', exact=True).click()
            expect(points.get_by_label('测点标识', exact=True)).to_have_value('temperature')
            points.get_by_label('后缀', exact=True).scroll_into_view_if_needed()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=str(output / f'{framework}-{width}-bindings.png'))
            page.evaluate("window.shellAcceptance.setBindingValues({'probe:temperature':23.456})")
            page.evaluate("window.shellAcceptance.setMode('display')")
            wait_text(page, 'T=23.46 °C!')
            page.evaluate("window.shellAcceptance.setBindingValues({'probe:temperature':7.1})")
            wait_text(page, 'T=7.10 °C!')
            page.evaluate("window.shellAcceptance.setMode('edit')")
            if props.get_attribute('aria-expanded') == 'false': props.click()
            edit(devices, '设备 ID', '')
            expect(add).to_be_disabled()
            expect(points.get_by_label('测点名称', exact=True)).to_be_disabled()
            page.evaluate("window.shellAcceptance.setMode('display')")
            wait_text(page, 'T=-- °C!')
            page.evaluate("window.shellAcceptance.setMode('edit')")
            if props.get_attribute('aria-expanded') == 'false': props.click()
            edit(devices, '设备 ID', 'other')
            page.evaluate("window.shellAcceptance.setMode('display')")
            wait_text(page, 'T=-- °C!')
            page.evaluate("window.shellAcceptance.setBindingValues({'probe:temperature':7.1,'other:temperature':9})")
            wait_text(page, 'T=9.00 °C!')
            page.evaluate("""() => {
              const document = structuredClone(window.shellAcceptance.documents()[0]);
              document.nodes[0].businessData.deviceInfo = {isBound:true,deviceId:'new-document'};
              window.shellAcceptance.replaceDocument(document);
            }""")
            wait_text(page, 'T=-- °C!')
            assert not page.evaluate("window.shellAcceptance.stages()[0].find('Text').some(n=>n.text()==='T=9.00 °C!')")
            page.evaluate("window.shellAcceptance.setBindingValues({'new-document:temperature':11})")
            wait_text(page, 'T=11.00 °C!')
            page.evaluate("window.shellAcceptance.setMode('preview');window.shellAcceptance.select([window.shellAcceptance.documents()[0].nodes[0].id])")
            if props.get_attribute('aria-expanded') == 'false': props.click()
            expect(devices.get_by_label('设备 ID', exact=True)).to_be_disabled()
            expect(add).to_be_disabled()
            assert not errors, errors
            results.append({'framework':framework,'width':width,'theme':'dark' if width in [768,1440] else 'light','all_fields':True,'color_projection_and_commit':True,'undo_delete':True,'runtime_values_and_clear':True,'document_switch':True,'readonly':True,'density':density,'errors':errors})
            page.close()
    browser.close()
(output / 'browser-results.json').write_text(json.dumps(results, indent=2)+'\n')
