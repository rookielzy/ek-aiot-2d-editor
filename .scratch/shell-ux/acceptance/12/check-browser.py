"""Both packaged shells: controlled Transport, real canvas writes and modal focus."""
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
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base + '/shell-acceptance.html?agent')
        page.wait_for_function('window.shellAcceptance?.agents[0].state().subscriptions === 1')
        shell = page.locator('.instance').first
        page.evaluate("""() => {
          const doc = structuredClone(window.shellAcceptance.documents()[0]);
          doc.topologicalConnections = [];
          for (let i = 0; i < 2; i++) {
            doc.nodes[i].name = '候选对象';
            doc.nodes[i].connectionPorts = [0, 1].map(j => ({
              id: 'acceptance-' + j, name: '端口 ' + j, role: i ? 'inlet' : 'outlet', category: 'process-piping', medium: 'water',
              position: {x: i ? 0 : 1, y: j ? 0.75 : 0.25}, outward: {x: i ? -1 : 1, y: 0}
            }));
          }
          window.shellAcceptance.replaceDocument(doc);
        }""")
        shell.get_by_role('tab', name='Agent', exact=True).click()
        composer = shell.get_by_role('textbox', name='Agent', exact=True)
        composer.fill('创建管道')
        composer.press('Enter')
        page.wait_for_function("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'turn.start')")
        composer.fill('保持位置')
        composer.press('Enter')
        page.wait_for_function("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'turn.steer')")
        shell.get_by_role('button', name='思考设置', exact=True).click()
        expect(shell.get_by_role('switch', name='思考模式')).to_be_disabled()
        shell.get_by_role('button', name='思考设置', exact=True).click()
        shell.get_by_role('button', name='取得写权限', exact=True).click()
        page.wait_for_function("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'write_lease.acquire')")
        before = page.evaluate('window.shellAcceptance.documents()[0].nodes.length')
        page.evaluate("window.shellAcceptance.agents[0].holdCommits(); window.shellAcceptance.agents[0].requestPipe(window.shellAcceptance.revisions()[0])")
        page.wait_for_function('window.shellAcceptance.agents[0].commits.length === 1')
        assert page.evaluate('window.shellAcceptance.documents()[0].nodes.length') == before + 1
        assert not page.evaluate("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'tool.receipt')")
        page.evaluate('window.shellAcceptance.agents[0].confirmCommit()')
        page.wait_for_function("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'tool.receipt')")
        expect(shell.get_by_text('pipes.create', exact=True).first).to_be_visible()
        snapshot = page.evaluate('window.shellAcceptance.documents()[0]')
        selection = page.evaluate('window.shellAcceptance.selection()[0]')
        # Input owns Delete and Ctrl+Z; switching workspace/collapsing never stops the turn.
        composer.fill('尚未发送的草稿')
        composer.press('Delete')
        composer.press('Control+z')
        assert page.evaluate('window.shellAcceptance.documents()[0]') == snapshot
        composer.fill('保留草稿')
        shell.get_by_role('tab', name='属性', exact=True).click()
        shell.get_by_role('tab', name='Agent', exact=True).click()
        assert composer.input_value() != ''
        shell.get_by_role('button', name='属性面板', exact=True).click()
        shell.get_by_role('button', name='属性面板', exact=True).click()
        assert not page.evaluate("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'turn.stop')")
        # Real read tool followed by a delete: risk policy asks for exact approval before writing.
        target = snapshot['nodes'][-1]['id']
        page.evaluate("id => window.shellAcceptance.agents[0].requestTool({ toolCallId: 'observe', name: 'nodes.get', arguments: {targetIds: [id]} })", target)
        page.wait_for_function("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'tool.result')")
        page.evaluate("id => window.shellAcceptance.agents[0].requestTool({ toolCallId: 'delete-pipe', name: 'nodes.delete', arguments: {targetIds: [id], expectedRevision: window.shellAcceptance.revisions()[0], fencingToken: 1} })", target)
        expect(shell.get_by_role('button', name='批准操作', exact=True)).to_be_visible()
        assert page.evaluate('window.shellAcceptance.documents()[0]') == snapshot
        shell.get_by_role('button', name='批准操作', exact=True).click()
        page.wait_for_function('window.shellAcceptance.agents[0].commits.length === 2')
        assert page.evaluate('window.shellAcceptance.documents()[0].nodes.length') == before
        # Node and port clarification draws onto Konva without becoming selection/document.
        snapshot = page.evaluate('window.shellAcceptance.documents()[0]')
        selection = page.evaluate('window.shellAcceptance.selection()[0]')
        canvas_before = page.evaluate('window.shellAcceptance.stages()[0].toDataURL()')
        page.evaluate("window.shellAcceptance.agents[0].requestTool({toolCallId: 'clarify', name: 'nodes.find', arguments: {query: {name: '候选对象', nameMatch: 'exact'}, resolveTarget: true}})")
        expect(shell.get_by_role('button', name='选择目标: 1. 候选对象')).to_be_visible()
        assert page.evaluate('window.shellAcceptance.documents()[0]') == snapshot
        assert page.evaluate('window.shellAcceptance.selection()[0]') == selection
        page.wait_for_function('window.shellAcceptance.stages()[0].toDataURL() !== ' + json.dumps(canvas_before))
        page.screenshot(path=str(output / f'{framework}-agent-desktop.png'))
        node_highlight = page.evaluate('window.shellAcceptance.stages()[0].toDataURL()')
        page.evaluate("window.shellAcceptance.agents[0].requestTool({toolCallId: 'ports', name: 'connections.find', arguments: {query: {endpointNodeIds: window.shellAcceptance.documents()[0].nodes.slice(0, 2).map(n => n.id)}, resolveTarget: true}})")
        expect(shell.get_by_role('button', name='选择目标: 1. 候选对象 / 端口 0 -> 候选对象 / 端口 0')).to_be_visible()
        page.wait_for_function('window.shellAcceptance.stages()[0].toDataURL() !== ' + json.dumps(node_highlight))
        assert page.evaluate('window.shellAcceptance.documents()[0]') == snapshot
        assert page.evaluate('window.shellAcceptance.selection()[0]') == selection
        page.screenshot(path=str(output / f'{framework}-agent-ports.png'))

        for width in [375, 768, 1024, 1440]:
            page.set_viewport_size({'width': width, 'height': 1000})
            if width < 1024:
                trigger = shell.get_by_role('button', name='Agent', exact=True)
                trigger.click()
                dialog = page.get_by_role('dialog', name='Agent', exact=True)
                expect(dialog).to_be_visible()
                close = dialog.get_by_role('button', name='关闭 Agent', exact=True)
                expect(close).to_be_focused()
                box = dialog.bounding_box()
                assert box['x'] >= 0 and box['x'] + box['width'] <= width + 1, box
                for _ in range(18):
                    page.keyboard.press('Tab')
                    assert dialog.evaluate('e => e.contains(document.activeElement)')
                dialog.get_by_role('textbox', name='Agent').fill('窄屏草稿')
                page.keyboard.press('Delete')
                page.keyboard.press('Control+z')
                assert page.evaluate('window.shellAcceptance.documents()[0]') == snapshot
                dialog.get_by_role('textbox', name='Agent').fill('窄屏草稿')
                page.screenshot(path=str(output / f'{framework}-agent-{width}.png'))
                page.keyboard.press('Escape')
                expect(dialog).to_have_count(0)
                expect(trigger).to_be_focused()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        assert page.evaluate('window.shellAcceptance.agents[0].state().subscriptions') == 1
        assert not page.evaluate("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'turn.stop')")
        # One composer per instance survives responsive presentation changes and pending sends.
        assert composer.input_value() == '窄屏草稿'
        page.evaluate("""() => {
          const transport = window.shellAcceptance.agents[0].config.transport;
          const send = transport.sendCommand.bind(transport);
          transport.sendCommand = async command => {
            if (command.commandType === 'turn.steer') {
              await new Promise(resolve => { window.releaseAgentSend = resolve; });
            }
            return send(command);
          };
        }""")
        composer.press('Enter')
        expect(composer).to_be_disabled()
        page.set_viewport_size({'width': 375, 'height': 1000})
        shell.get_by_role('button', name='Agent', exact=True).click()
        dialog = page.get_by_role('dialog', name='Agent', exact=True)
        expect(dialog.get_by_role('textbox', name='Agent')).to_be_disabled()
        assert dialog.get_by_role('textbox', name='Agent').input_value() == '窄屏草稿'
        page.set_viewport_size({'width': 1440, 'height': 1000})
        expect(dialog).to_have_count(0)
        expect(composer).to_be_disabled()
        page.evaluate('window.releaseAgentSend()')
        expect(composer).to_be_enabled()
        expect(composer).to_have_value('')
        shell.get_by_role('button', name='选择目标: 1. 候选对象 / 端口 0 -> 候选对象 / 端口 0').click()
        page.wait_for_function("window.shellAcceptance.agents[0].commands.some(c => c.commandType === 'tool.resolve_clarification')")
        expect(shell.get_by_role('button', name='选择目标: 1. 候选对象 / 端口 0 -> 候选对象 / 端口 0')).to_have_count(0)
        assert page.evaluate('window.shellAcceptance.documents()[0]') == snapshot
        assert page.evaluate('window.shellAcceptance.selection()[0]') == selection
        shell.get_by_role('button', name='停止当前回合', exact=True).click()
        expect(shell.get_by_role('button', name='停止当前回合', exact=True)).to_have_count(0)
        shell.get_by_role('button', name='思考设置', exact=True).click()
        switch = shell.get_by_role('switch', name='思考模式')
        switch.click()
        expect(switch).to_have_attribute('aria-checked', 'false')
        for name in ['低', '高', '最高']:
            expect(shell.get_by_role('radio', name=name, exact=True)).to_be_disabled()
        # Disconnect/reconnect keeps the event projection and document unchanged.
        page.evaluate('window.shellAcceptance.agents[0].disconnect()')
        expect(shell.get_by_role('button', name='重新连接', exact=True)).to_be_visible()
        shell.get_by_role('button', name='重新连接', exact=True).click()
        expect(composer).to_be_enabled()
        assert page.evaluate('window.shellAcceptance.documents()[0]') == snapshot
        assert errors == [], errors
        assert page.evaluate('window.shellAcceptance.agents[0].diagnostics.map(d => d.code)') == ['transport_error']
        page.close()
        # Two independent themes/documents, modal focus and explicit stop-before-switch.
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        page.goto(base + '/shell-acceptance.html?agent&multiple')
        page.wait_for_function('window.shellAcceptance?.agents[1].state().subscriptions === 1')
        other_document = page.evaluate('window.shellAcceptance.documents()[0]')
        second = page.locator('.instance').nth(1)
        second.get_by_role('button', name='Agent', exact=True).click()
        dialog = page.get_by_role('dialog', name='Agent', exact=True)
        assert dialog.evaluate("e => e.closest('[data-ek-theme]').dataset.ekTheme") == 'dark'
        assert dialog.evaluate("e => getComputedStyle(e).getPropertyValue('--ek-accent').trim()") == '#087e72'
        dialog.get_by_role('textbox', name='Agent').fill('长回合')
        dialog.get_by_role('textbox', name='Agent').press('Enter')
        dialog.get_by_role('button', name='新会话', exact=True).click()
        dialog.get_by_role('button', name='新建会话', exact=True).click()
        confirmation = page.get_by_role('alertdialog')
        expect(confirmation).to_be_visible()
        for key in ['Delete', 'Control+z', 'Tab', 'Shift+Tab']:
            page.keyboard.press(key)
            assert confirmation.evaluate('e => e.contains(document.activeElement)')
        assert not page.evaluate("window.shellAcceptance.agents[1].commands.some(c => c.commandType === 'turn.stop')")
        confirmation.get_by_role('button', name='留在当前会话').click()
        page.screenshot(path=str(output / f'{framework}-agent-dark.png'))
        page.keyboard.press('Escape')
        assert page.evaluate('window.shellAcceptance.documents()[0]') == other_document
        assert page.evaluate('window.shellAcceptance.agents[0].commands.filter(c => c.commandType.startsWith("turn.")).length') == 0
        results.append({'framework': framework, 'widths': [375, 768, 1024, 1440], 'realCommits': 2, 'errors': errors})
        page.close()
    browser.close()
(output / 'browser-results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(results, ensure_ascii=False))
