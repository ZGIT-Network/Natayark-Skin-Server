import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const source = buildSync({
  stdin: {
    contents: "import { AppActions } from './index.js'; AppActions.mount();",
    resolveDir: fileURLToPath(new URL('../src/client/actions/', import.meta.url)),
  },
  bundle: true,
  write: false,
}).outputFiles[0].text;
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
function setup(kind:'sign'|'form-error') {
  const calls:Array<[string,string]>=[], handlers:Record<string,Function>={};
  const button={disabled:false,addEventListener(event:string,fn:Function){handlers[event]=fn;}};
  const score={textContent:'100'}, label={textContent:''};
  const form={addEventListener(event:string,fn:Function){handlers[event]=fn;},querySelector(selector:string){return selector==='[name="name"]'?{value:'duplicate'}:selector==='[type="submit"]'?button:null;}};
  const document={
    getElementById(id:string){return kind==='sign'?(id==='sign-btn'?button:id==='sign-msg'?label:null):null;},
    querySelector(selector:string){return selector==='[data-user-score]'?score:null;},
    querySelectorAll(selector:string){return kind==='form-error'&&selector==='form[data-action="add-player"]'?[form]:[];},
    addEventListener(){},
  };
  vm.runInNewContext(source,{document,window:{__CSRF:'test',UI:{message:(content:string,type:string)=>calls.push([content,type])}},setTimeout,URLSearchParams,AbortController,
    fetch:async()=>({ok:kind==='sign',status:kind==='sign'?200:400,json:async()=>kind==='sign'?{code:0,message:'签到成功',acquired:10}:{code:1,message:'角色名已存在'}})});
  return{calls,handlers,button,score,label};
}
test('sign-in updates the score and shows a message without a callback name collision',async()=>{
  const ui=setup('sign');ui.handlers.click();await flush();
  assert.equal(ui.score.textContent,'110');assert.equal(ui.label.textContent,'今天已签到');
  assert.deepEqual(ui.calls,[['签到成功','success']]);
});
test('JSON form errors without an inline field produce an error message',async()=>{
  const ui=setup('form-error');ui.handlers.submit({preventDefault(){}});await flush();
  assert.equal(ui.button.disabled,false);
  assert.deepEqual(ui.calls,[['角色名已存在','error']]);
});

const dialogBundle = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/client/ui/dialogs.js', import.meta.url))],
  bundle: true,
  format: 'cjs',
  write: false,
}).outputFiles[0].text;

function dialogFixture() {
  const control = () => Object.assign(new EventTarget(), {
    value: '',
    classList: { add() {} },
    focus() {},
    select() {},
    remove() {},
  });
  const input = control();
  const cancel = control();
  const confirm = control();
  const body = Object.assign(control(), {
    querySelector: (selector: string) => selector === 'input' ? input : control(),
  });
  const elements: Record<string, ReturnType<typeof control>> = {
    '.dialog-title': control(),
    '.dialog-description': control(),
    '.dialog-body': body,
    '[data-cancel]': cancel,
    '[data-confirm]': confirm,
  };
  const dialog = Object.assign(control(), {
    open: false,
    removed: false,
    querySelector: (selector: string) => elements[selector] ?? null,
    showModal() { this.open = true; },
    close() { this.open = false; },
    remove() { this.removed = true; },
  });
  const module = { exports: {} };
  vm.runInNewContext(dialogBundle, {
    module,
    document: { body: { appendChild() {} }, createElement: () => dialog },
    window: { matchMedia: () => ({ matches: true }) },
    setTimeout: (callback: () => void) => callback(),
  });
  return {
    dialog, input, cancel, confirm,
    api: module.exports as {
      confirmDialog(options: { title: string }): Promise<boolean>;
      promptDialog(options: { title: string }): Promise<string | null>;
    },
  };
}

test('confirm dialogs bind and resolve both buttons when loaded as a separate module', async () => {
  for (const choice of ['cancel', 'confirm'] as const) {
    const fixture = dialogFixture();
    const result = fixture.api.confirmDialog({ title: 'Review' });
    if (!fixture.dialog.open) await result;
    assert.equal(fixture.dialog.open, true);
    fixture[choice].dispatchEvent(new Event('click'));
    assert.equal(await result, choice === 'confirm');
    assert.equal(fixture.dialog.open, false);
    assert.equal(fixture.dialog.removed, true);
  }
});

test('prompt dialogs accept Enter and cancel without returning the draft', async () => {
  for (const submit of [true, false]) {
    const fixture = dialogFixture();
    const result = fixture.api.promptDialog({ title: 'Rename' });
    if (!fixture.dialog.open) await result;
    assert.equal(fixture.dialog.open, true);
    fixture.input.value = ' NewName ';
    if (submit) {
      const enter = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' });
      fixture.input.dispatchEvent(enter);
      assert.equal(enter.defaultPrevented, true);
    } else {
      fixture.dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    }
    assert.equal(await result, submit ? 'NewName' : null);
    assert.equal(fixture.dialog.open, false);
    assert.equal(fixture.dialog.removed, true);
  }
});
