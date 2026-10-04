"""Configure public Vue/React shells, then observe real Konva rules via host bindingValues."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--vue', default='http://127.0.0.1:5189')
parser.add_argument('--react', default='http://127.0.0.1:5190')
parser.add_argument('--chrome', default='/home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome')
parser.add_argument('--framework', choices=['vue','react','all'], default='all')
args = parser.parse_args()
output = Path(__file__).parent
results = []

def document(page):
    return page.evaluate('window.shellAcceptance.documents()[0]')

def rule(page, target):
    return next(r for r in document(page)['nodes'][0]['runtimeStyle']['visualRules'] if r['target'] == target)

def edit(region, name, value):
    field = region.get_by_label(name, exact=True)
    field.fill(value)
    field.press('Enter')

def wait_visual(page, expected):
    page.wait_for_function("""expected => {
      const group = window.shellAcceptance.stages()[0].findOne('#device');
      const shape = group?.findOne('Rect');
      return group && shape && Object.entries(expected).every(([key, value]) => {
        const actual = key === 'opacity' ? group.opacity() : key === 'visible' ? group.visible() : shape[key]();
        return typeof value === 'number' ? typeof actual === 'number' && Math.abs(actual - value) < 0.001 : actual === value;
      });
    }""", arg=expected)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=['--no-sandbox'])
    for framework, base in [('vue', args.vue), ('react', args.react)]:
        if args.framework not in ['all', framework]: continue
        for width in [375, 768, 1024, 1440]:
            print(framework, width, flush=True)
            page = browser.new_page(viewport={'width': width, 'height': 900})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(base + '/shell-acceptance.html' + ('?dark' if width in [768, 1440] else ''))
            page.wait_for_function('window.shellAcceptance?.stages().length === 1')
            page.evaluate("""() => {
              const document = structuredClone(window.shellAcceptance.documents()[0]);
              document.topologicalConnections = [];
              document.nodes = [{id:'device',type:'rect',name:'Runtime probe',
                visual:{x:50,y:50,width:120,height:80,rotation:0,zIndex:0,scaleX:1,scaleY:1,opacity:0.8,visible:true,fill:'#ffffff',stroke:'#0f172a',strokeWidth:2},
                businessData:{deviceInfo:{isBound:false},dataBindings:[]}}];
              window.shellAcceptance.replaceDocument(document);
              window.shellAcceptance.select(['device']);
            }""")
            shell = page.get_by_role('region', name='2D Editor', exact=True)
            props = shell.get_by_role('button', name='属性面板', exact=True)
            if props.get_attribute('aria-expanded') == 'false': props.click()
            regions = {name: shell.get_by_role('region', name=name, exact=True) for name in ['填充','描边','透明度','显示','闪烁']}
            for name, region in regions.items(): expect(region.get_by_label(name, exact=True)).to_be_disabled()
            edit(shell.get_by_role('region', name='设备绑定', exact=True), '设备 ID', 'probe')
            for name, region in regions.items():
                region.get_by_label(name, exact=True).check()
                expect(region).to_contain_text('暂无条件')
                property_id = {'透明度':'temperature','描边':'state','显示':'visible','闪烁':'alarm'}.get(name,'running')
                edit(region, '测点标识', property_id)
                expect(region.get_by_label('测点标识', exact=True)).to_have_value(property_id)
            fill = regions['填充']
            fill.get_by_label('模式', exact=True).select_option('boolean')
            color = fill.get_by_label('真', exact=True)
            color.focus()
            color.evaluate("e => {e.value='#224466';e.dispatchEvent(new Event('input',{bubbles:true}));}")
            assert rule(page,'fill')['cases'][0]['value'] == '#22c55e'
            color.evaluate("e => e.dispatchEvent(new Event('change',{bubbles:true}))")
            page.wait_for_function("window.shellAcceptance.documents()[0].nodes[0].runtimeStyle.visualRules.find(r=>r.target==='fill').cases[0].value === '#224466'")
            stroke = regions['描边']
            stroke.get_by_role('button', name='新增', exact=True).click()
            edit(stroke, '条件 1', 'running')
            opacity = regions['透明度']
            opacity.get_by_label('模式', exact=True).select_option('threshold')
            opacity.get_by_role('button', name='新增', exact=True).click()
            for name, value in [('最小值 1','10'),('最大值 1','20'),('映射值 1','0.4')]: edit(opacity,name,value)
            edit(opacity, '映射值 1', '')
            assert rule(page,'opacity')['cases'][0]['value'] == 1
            shell.get_by_role('button', name='撤销', exact=True).click()
            expect(opacity.get_by_label('映射值 1', exact=True)).to_have_value('0.4')
            opacity.get_by_role('button', name='新增', exact=True).click()
            for name, value in [('最小值 2','12'),('最大值 2','18'),('映射值 2','0.7')]: edit(opacity,name,value)
            # Editing stays a draft; Escape/Delete cannot mutate the document or canvas.
            field = opacity.get_by_label('映射值 1', exact=True)
            field.fill('0.9');field.press('Escape')
            expect(field).to_have_value('0.4')
            field.focus();field.press('Delete');field.press('Escape')
            assert len(document(page)['nodes']) == 1
            regions['显示'].get_by_label('模式', exact=True).select_option('boolean')
            regions['闪烁'].get_by_label('模式', exact=True).select_option('boolean')
            edit(regions['闪烁'],'真值暗相','0.25')
            edit(regions['闪烁'],'假值暗相','')
            assert rule(page,'blink')['cases'] == [{'when':True,'value':0.25},{'when':False,'value':1}]
            minimum = 32 if shell.bounding_box()['width'] >= 1024 else 44
            for region in [stroke, opacity]:
                add_box = region.get_by_role('button', name='新增', exact=True).bounding_box()
                assert add_box['width'] >= 44 and add_box['height'] >= minimum
            before = document(page)
            shell.get_by_role('button',name='属性面板',exact=True).click()
            shell.get_by_role('button',name='属性面板',exact=True).click()
            assert document(page) == before
            opacity.get_by_label('最小值 1', exact=True).scroll_into_view_if_needed()
            for region in regions.values():
                # Every visible field is contained by its rule region, including threshold rows.
                bounds = region.bounding_box()
                for box in region.locator('input,select,button').evaluate_all("els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,right:r.right,tag:e.tagName,name:e.getAttribute('aria-label'),value:e.value,html:e.outerHTML.slice(0,200)}})"):
                    assert box['x'] >= bounds['x'] - 1 and box['right'] <= bounds['x'] + bounds['width'] + 1, (framework,width,box,bounds)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=str(output / f'{framework}-{width}-rules.png'))
            # Mode gates and missing/mismatched values leave canonical styling intact.
            values = {'probe:running':True,'probe:state':'running','probe:temperature':10,'probe:visible':True,'probe:alarm':False}
            page.evaluate('values=>window.shellAcceptance.setBindingValues(values)',values)
            wait_visual(page, {'fill':'#ffffff','stroke':'#0f172a','opacity':0.8,'visible':True})
            page.evaluate("window.shellAcceptance.setMode('display')")
            wait_visual(page, {'fill':'#224466','stroke':'#22c55e','opacity':0.4,'visible':True})
            for temperature, expected in [(20,0.4),(9.9,0.8),(20.1,0.8),(15,0.4)]:
                values['probe:temperature'] = temperature
                page.evaluate('values=>window.shellAcceptance.setBindingValues(values)',values)
                wait_visual(page, {'opacity':expected})
            values.update({'probe:running':False,'probe:visible':False})
            page.evaluate('values=>window.shellAcceptance.setBindingValues(values)',values)
            wait_visual(page, {'fill':'#ef4444','visible':False})
            values.update({'probe:visible':True,'probe:alarm':True})
            page.evaluate('values=>window.shellAcceptance.setBindingValues(values)',values)
            wait_visual(page, {'visible':True})
            # Observe both blink phases, including multiplication by threshold opacity.
            wait_visual(page, {'opacity':0.1})
            wait_visual(page, {'opacity':0.4})
            values.update({'probe:alarm':False,'probe:running':'true','probe:state':1,'probe:temperature':'15'})
            page.evaluate('values=>window.shellAcceptance.setBindingValues(values)',values)
            wait_visual(page, {'fill':'#ffffff','stroke':'#0f172a','opacity':0.8})
            page.evaluate("window.shellAcceptance.setBindingValues({})")
            wait_visual(page, {'fill':'#ffffff','stroke':'#0f172a','opacity':0.8,'visible':True})
            page.evaluate("window.shellAcceptance.setMode('preview');window.shellAcceptance.select(['device'])")
            if props.get_attribute('aria-expanded') == 'false': props.click()
            for name, region in regions.items():
                expect(region.get_by_label(name, exact=True)).to_be_disabled()
                expect(region.get_by_label('测点标识', exact=True)).to_be_disabled()
            assert not errors, errors
            results.append({'framework':framework,'width':width,'theme':'dark' if width in [768,1440] else 'light','all_targets':True,'draft_cancel_undo':True,'inclusive_threshold':True,'first_match_priority':True,'runtime_blink':True,'strict_values_fallback':True,'readonly':True,'errors':errors})
            page.close()
    browser.close()
(output / 'browser-results.json').write_text(json.dumps(results,indent=2)+'\n')
