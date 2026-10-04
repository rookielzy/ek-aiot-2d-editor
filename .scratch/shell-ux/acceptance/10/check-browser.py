"""Public shell topology workflows against packaged shells and real Konva stages."""
import argparse
import json
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--vue', default='http://127.0.0.1:5191')
parser.add_argument('--react', default='http://127.0.0.1:5192')
parser.add_argument('--chrome', default='/home/slimj/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome')
args = parser.parse_args()
output = Path(__file__).parent
results = []

def doc(page):
    return page.evaluate('window.shellAcceptance.documents()[0]')

def edit(shell, label, value):
    field = shell.get_by_label(label, exact=True).last
    field.fill(value)
    field.press('Enter')

def properties(shell, visible=True):
    button = shell.get_by_role('button', name='属性面板', exact=True)
    if (button.get_attribute('aria-expanded') == 'true') != visible:
        button.click()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, headless=True, args=['--no-sandbox'])
    for framework, base in [('vue', args.vue), ('react', args.react)]:
        for width in [375, 768, 1024, 1440]:
            print(framework, width, flush=True)
            page = browser.new_page(viewport={'width': width, 'height': 900})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(base + '/shell-acceptance.html' + ('?dark' if width in [768,1440] else ''))
            page.wait_for_function('window.shellAcceptance?.stages().length === 1')
            page.evaluate("""() => {
              const d = structuredClone(window.shellAcceptance.documents()[0]);
              const visual = {x:100,y:150,width:120,height:80,rotation:0,zIndex:0,scaleX:1,scaleY:1,opacity:1,visible:true,fill:'#ffffff',stroke:'#0f172a',strokeWidth:2};
              const businessData = {deviceInfo:{isBound:false},dataBindings:[]};
              d.topologicalConnections=[];
              d.nodes=[{id:'source',name:'Source',type:'rect',visual,businessData,connectionPorts:[{id:'out',name:'Outlet',role:'outlet',category:'process-piping',position:{x:1,y:0.5},outward:{x:1,y:0}}]},
              {id:'target',name:'Target',type:'rect',visual:{...visual,x:450},businessData,connectionPorts:[{id:'in',name:'Inlet',role:'inlet',category:'process-piping',position:{x:0,y:0.5},outward:{x:-1,y:0}}]},
              {id:'pipe',name:'Visual pipe',type:'pipe_path',visual:{...visual,x:220,y:186,width:230,height:8,strokeWidth:4},businessData,geometryData:{kind:'pipe_path',points:[{x:0,y:4},{x:230,y:4}],cornerRadius:8,dashed:false,arrowStart:false,arrowEnd:false}}];
              window.shellAcceptance.replaceDocument(d);window.shellAcceptance.select(['source']);
            }""")
            shell = page.get_by_role('region', name='2D Editor', exact=True)
            properties(shell)
            shell.get_by_role('button', name='编辑端口', exact=True).click()
            shell.get_by_role('button', name='新增端口', exact=True).click()
            expect(shell.get_by_text('在对象范围内单击以放置端口', exact=True)).to_be_visible()
            before = doc(page)
            properties(shell, False)
            resource = shell.get_by_role('button', name='资源面板', exact=True)
            if resource.get_attribute('aria-expanded') == 'true': resource.click()
            page.wait_for_timeout(300)
            point = page.evaluate("""() => {
              const stage=window.shellAcceptance.stages()[0];
              const point=stage.findOne('#source').getAbsoluteTransform().point({x:60,y:40});
              const rect=stage.container().getBoundingClientRect();return {x:rect.x+point.x,y:rect.y+point.y};
            }""")
            page.mouse.click(point['x'],point['y'])
            properties(shell)
            expect(shell.get_by_label('角色',exact=True).last).to_be_visible()
            assert doc(page) == before, 'placement must stay a draft'
            edit(shell,'名称','Service port')
            shell.get_by_label('角色',exact=True).last.select_option('bidirectional')
            shell.get_by_label('介质',exact=True).last.select_option('water')
            shell.get_by_role('button',name='确认',exact=True).click()
            ports = doc(page)['nodes'][0]['connectionPorts']
            added = next(port for port in ports if port['name']=='Service port')
            assert abs(added['position']['x']-0.5)<0.02 and abs(added['position']['y']-0.5)<0.02
            assert added['medium']=='water' and added['role']=='bidirectional'
            port_id = added['id']
            edit(shell,'名称','Service renamed')
            edit(shell,'X (%)','25');edit(shell,'方向 (°)','90')
            added = next(port for port in doc(page)['nodes'][0]['connectionPorts'] if port['id']==port_id)
            assert added['name']=='Service renamed' and added['position']['x']==0.25 and added['outward']=={'x':0,'y':1}
            shell.get_by_role('button',name='删除端口',exact=True).click()
            assert len(doc(page)['nodes'][0]['connectionPorts'])==1
            shell.get_by_role('button',name='撤销',exact=True).click()
            assert any(port['id']==port_id for port in doc(page)['nodes'][0]['connectionPorts'])
            shell.get_by_role('button',name='完成',exact=True).click()
            page.evaluate("window.shellAcceptance.select(['pipe'])")
            color = shell.get_by_label('颜色',exact=True)
            color.focus()
            color.evaluate("e=>{e.value='#225588';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}")
            edit(shell,'线宽','7')
            for name in ['虚线','圆角','起点箭头','终点箭头','流向动画']: shell.get_by_label(name,exact=True).check()
            edit(shell,'绑定键','probe:flow');edit(shell,'正向值','1');edit(shell,'反向值','-1')
            shell.get_by_label('速度模式',exact=True).select_option('value')
            edit(shell,'最大速度（px/s）','240');edit(shell,'速度绑定键','probe:speed')
            pipe = next(n for n in doc(page)['nodes'] if n['id']=='pipe')
            assert pipe['visual']['stroke']=='#225588' and pipe['visual']['strokeWidth']==7
            assert all(pipe['geometryData'][key] for key in ['dashed','arrowStart','arrowEnd','flowEnabled'])
            assert pipe['geometryData']['flowBindingKey']=='probe:flow' and pipe['geometryData']['flowSpeed']==240
            page.wait_for_function("""() => { const shape=window.shellAcceptance.stages()[0].findOne('#pipe').findOne('Arrow');return shape?.stroke()==='#225588'&&shape.strokeWidth()===7&&shape.pointerAtBeginning()&&shape.pointerAtEnding()&&shape.dash().length>0&&shape.lineJoin()==='round'; }""")
            # Runtime direction and speed are driven by values, independently of geometry.
            page.evaluate("window.shellAcceptance.setMode('display');window.shellAcceptance.setBindingValues({'probe:flow':1,'probe:speed':10})")
            page.wait_for_function("window.shellAcceptance.stages()[0].findOne('#pipe').findOne('Line')?.visible()")
            sample = """async () => {
              const line=window.shellAcceptance.stages()[0].findOne('#pipe').findOne('Line');
              const total=line.dash().reduce((a,b)=>a+b,0);const before=line.dashOffset();
              await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
              return {step:(line.dashOffset()-before+total)%total,total};
            }"""
            forward=page.evaluate(sample)
            assert forward['step']>forward['total']/2
            page.evaluate("window.shellAcceptance.setBindingValues({'probe:flow':-1,'probe:speed':10})")
            page.wait_for_timeout(100)
            reverse=page.evaluate(sample)
            assert 0<reverse['step']<reverse['total']/2
            page.evaluate("window.shellAcceptance.setBindingValues({'probe:flow':-1,'probe:speed':0})")
            page.wait_for_timeout(100)
            assert page.evaluate(sample)['step']==0
            page.evaluate("window.shellAcceptance.setMode('preview');window.shellAcceptance.select(['pipe'])")
            properties(shell)
            expect(shell.get_by_role('button',name='升级连接',exact=True)).to_be_disabled()
            expect(shell.get_by_label('线宽',exact=True)).to_be_disabled()
            page.evaluate("window.shellAcceptance.setMode('edit');window.shellAcceptance.select(['pipe'])")
            original = doc(page)
            promote = shell.get_by_role('button',name='升级连接',exact=True)
            expect(promote).to_be_disabled()
            for label, value in [('源节点','source'),('源端口','out'),('目标节点','target')]: shell.get_by_label(label,exact=True).select_option(value)
            expect(promote).to_be_disabled()
            shell.get_by_label('目标端口',exact=True).select_option('in')
            # Focused endpoint input does not delete objects.
            shell.get_by_label('目标端口',exact=True).press('Delete')
            assert doc(page)==original
            if width == 1440: page.screenshot(path=str(output/f'{framework}-promotion.png'))
            promote.click()
            promoted = doc(page)
            assert len(promoted['topologicalConnections'])==1 and all(n['id']!='pipe' for n in promoted['nodes'])
            connection=promoted['topologicalConnections'][0]
            assert connection['source']=={'nodeId':'source','portId':'out'} and connection['target']=={'nodeId':'target','portId':'in'}
            expect(shell.get_by_label('透明度',exact=True)).to_have_count(0)
            shell.get_by_role('button',name='自由',exact=True).click()
            route=next(n for n in doc(page)['nodes'] if n['id']==connection['routeNodeId'])
            assert route['geometryData']['mode']=='free'
            shell.get_by_role('button',name='重新布线',exact=True).click()
            page.wait_for_function("""id=>!!window.shellAcceptance.stages()[0].findOne('#'+id)""",arg=connection['routeNodeId'])
            shell.get_by_role('button',name='撤销',exact=True).click()
            assert doc(page)==promoted
            shell.get_by_role('button',name='撤销',exact=True).click()
            assert doc(page)==original
            shell.get_by_role('button',name='重做',exact=True).click()
            page.screenshot(path=str(output/f'{framework}-{width}.png'))
            # Occupied endpoint semantics remain locked; names and IDs remain facts.
            page.evaluate("window.shellAcceptance.select(['source'])")
            shell.get_by_role('button',name='编辑端口',exact=True).click()
            shell.get_by_role('button',name=re.compile('^Outlet')).click()
            for name in ['角色','连接类别','介质']: expect(shell.get_by_label(name,exact=True)).to_be_disabled()
            expect(shell.get_by_role('button',name='删除端口',exact=True)).to_be_disabled()
            # Blocked waypoint produces a visible diagnostic and does not alter route or history.
            page.evaluate("""() => {const d=structuredClone(window.shellAcceptance.documents()[0]);const r=d.nodes.find(n=>n.type==='connection_route');r.geometryData.waypoints=[{id:'blocked',position:{x:160,y:190}}];window.shellAcceptance.replaceDocument(d);window.shellAcceptance.select([r.id]);}""")
            before=doc(page)
            shell.get_by_role('button',name='重新布线',exact=True).click()
            expect(shell.get_by_role('alert')).to_be_visible()
            assert doc(page)==before
            expect(shell.get_by_role('button',name='撤销',exact=True)).to_be_disabled()
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            assert not errors, errors
            results.append({'framework':framework,'width':width,'port_placement':True,'stable_id':True,'pipe_canvas':True,'promotion_history':True,'reroute_diagnostic':True,'errors':errors})
            page.close()
    browser.close()
(output/'browser-results.json').write_text(json.dumps(results,indent=2)+'\n')
