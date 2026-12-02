const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { isBuiltin } = require('node:module');
const { execFileSync } = require('node:child_process');

// 可指定解压后的 VSIX 入口，复用相同激活断言验证实际交付包
const PACKAGED_ENTRY = process.env.SIDEBAR_PREVIEWER_BUNDLE_ENTRY;

test('发布 bundle 无需 node_modules 即可加载并注册预览视图和命令', () => {
    const tempPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sidebar-previewer-bundle-'));
    try {
        const entry = PACKAGED_ENTRY || path.join(tempPath, 'extension.js');
        if (!PACKAGED_ENTRY) {
            execFileSync('npm', ['run', 'bundle', '--', `--outfile=${entry}`], {
                cwd: path.resolve(__dirname, '../..'), stdio: 'pipe',
            });
        }
        const views = [];
        const commands = [];
        const disposable = { dispose() {} };
        const vscode = {
            env: { language: 'en' },
            Uri: { parse: value => value },
            window: { registerWebviewViewProvider: (id, provider) => {
                views.push({ id, provider });
                return disposable;
            } },
            commands: { registerCommand: id => { commands.push(id); return disposable; } },
        };
        const exports = {};
        const extensionPath = PACKAGED_ENTRY ? path.resolve(path.dirname(entry), '..') : path.resolve(__dirname, '../..');
        const context = {
            exports, module: { exports }, __dirname: path.join(extensionPath, 'out'),
            require: name => {
                if (name === 'vscode') return vscode;
                assert.ok(isBuiltin(name), `发布入口不能依赖未打包模块 ${name}`);
                return require(name);
            },
            console, Buffer, setTimeout, clearTimeout,
        };
        vm.runInNewContext(fs.readFileSync(entry, 'utf8'), context, { filename: entry });
        const subscriptions = [];
        context.module.exports.activate({ extensionPath, subscriptions, globalState: { get: (_key, fallback) => fallback } });
        assert.equal(views.length, 1);
        assert.equal(views[0].id, 'sidebar-previewer');
        assert.equal(typeof views[0].provider.resolveWebviewView, 'function');
        assert.equal(commands.length, 11);
        assert.ok(commands.includes('sidebarPreviewer.locatePreview'));
        assert.equal(subscriptions.length, 13);
    } finally {
        fs.rmSync(tempPath, { recursive: true, force: true });
    }
});
