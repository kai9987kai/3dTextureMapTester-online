"""Run the compiled app from disk, offline, using Playwright Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from io import BytesIO
import json, os, struct, zipfile, zlib

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / 'TextureMapTesterPro.html').as_uri()
SAVED = 'texture-map-tester-v3-settings'
passed = []
def verify(condition, name):
    assert condition, name
    passed.append(name)
    print('PASS', name, flush=True)

def solid(r,g,b):
    def chunk(tag, data):
        return struct.pack('>I', len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',12,8,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+bytes([r,g,b])*12)*8))+chunk(b'IEND',b'')

def blob(name,data,mime='image/png'):
    return dict(name=name,buffer=data,mimeType=mime)

OBJ = b'v 100 100 300\nv 103 100 300\nv 103 103 300\nv 100 103 300\nf 1 2 3 4\n'
def run(browser):
    context=browser.new_context(viewport={'width':1240,'height':810},offline=True,accept_downloads=True)
    page=context.new_page()
    page.set_default_timeout(16000)
    errors=[];external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:1000]) if m.type=='error' else None)
    page.on('request',lambda req:external.append(req.url) if req.url.startswith('http') else None)
    def start():
        page.goto(URL)
        page.wait_for_selector('html[data-ready=true]')
    def ready():
        page.wait_for_function("!document.getElementById('status').textContent.endsWith('…')")
    def select(key,value):
        page.select_option('#'+key,value)
    def settings():
        return page.evaluate('key=>JSON.parse(localStorage.getItem(key)).values', SAVED)
    def menu(id,text):
        click('#'+id)
        page.locator('#menu button').filter(has_text=text).first.click()
    def numeric(key,value):
        page.fill('#'+key,str(value));page.press('#'+key,'Enter')
    def upload(selector,items):
        page.set_input_files(selector,items);ready()
    def color(key,value):
        page.eval_on_selector('#'+key,"(e,v)=>{e.value=v;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}",value)
    def shot():
        with page.expect_download() as d: click('#screenshotBtn')
        return d.value.path().read_bytes()
    def visible(id): return page.is_visible('#'+id)
    click=page.click
    start()
    verify(page.inner_text('#rendererName').startswith('WebGL') and page.inner_text('#count')=='4','offline initial scene with four active maps')
    verify(page.locator('.slot').count()==10 and page.locator('.sample').count()==6,'ten channels and six material presets')
    verify(page.evaluate("new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size===document.querySelectorAll('[id]').length"),'unique DOM ids')
    first=shot()
    verify(first.startswith(b'\x89PNG') and len(first)>14000,'viewport PNG with rendered content')
    for name in ['Cube','Cylinder','Torus','Plane','Cone','Knot','Sphere']:
        menu('shapeBtn',name)
        verify(page.inner_text('#shapeName')==name and settings()['objectType']==name.lower(),name+' preview')
    click('#wireframeBtn');verify(settings()['wireframe'],'wireframe')
    click('#undo');verify(not settings()['wireframe'],'undo')
    click('#redo');verify(settings()['wireframe'],'redo')
    click('#wireframeBtn')
    for button,key in [('gridBtn','showGrid'),('axesBtn','showAxes'),('autoRotateBtn','autoRotate')]:
        old=settings()[key];click('#'+button)
        verify(settings()[key]!=old,key+' control');click('#'+button)
    click('#fitBtn');click('#resetCameraBtn');click('#togglePanelBtn')
    verify(not visible('mapPanel') and not visible('controlPanel'),'focus mode hides sidebars')
    page.keyboard.press('Escape');verify(visible('mapPanel'),'Esc restores controls')
    click('#sceneTab')
    for env in ['cool','dark','warm','studio']:
        select('environmentPreset',env);verify(settings()['environmentPreset']==env,env+' environment')
    click('#showFloor');click('#showShadow')
    color('backgroundColor','#442211');color('lightColor','#ddffee')
    numeric('lightIntensityValue',2.35);numeric('ambientIntensityValue',.9)
    click('#materialTab');select('materialModel','phong');numeric('roughnessValue',.43)
    color('baseColor','#efcb97');numeric('textureRepeat',4)
    verify(settings()['repeatY']==2,'linked repeats preserve ratio')
    click('#linked');numeric('repeatY',1.25);numeric('rotationValue',-60);numeric('offsetX',.2)
    start()
    s=settings()
    verify(s['showFloor'] and not s['showShadow'] and s['backgroundColor']=='#442211' and s['lightColor']=='#ddffee' and s['lightIntensity']==2.35 and s['ambientIntensity']==.9,'custom lighting, checker and background survive reload')
    verify(s['materialModel']=='phong' and s['roughness']==.43 and s['baseColor']=='#efcb97' and s['rotation']==-60 and s['repeatY']==1.25 and s['offsetX']==.2,'saved shader, colour and UV transform')
    click('#resetAllBtn');verify(settings()['materialModel']=='standard' and settings()['preset']==0,'reset returns to Kiln Clay')
    click('#pinBtn')
    for i in [1,2,3,4,5]:
        page.locator('.sample').nth(i).click();ready()
        verify(settings()['preset']==i,'preset '+str(i))
    click('#compareBtn');page.focus('#dragCompare');page.keyboard.press('ArrowRight')
    verify(visible('split') and page.get_attribute('#dragCompare','aria-valuenow')=='52','split comparison moves with arrow keys')
    ab=shot();click('#compareBtn')
    verify(shot()!=ab,'comparison changes exported pixels')
    for v in ['UV checker','Clay','Surface normals','Base colour','Shaded']:
        menu('viewBtn',v);verify(page.inner_text('#viewName')==v,'preview mode '+v)
    click('[data-property=map] .eye')
    verify(page.inner_text('#hint-map')=='Disabled','slot visibility toggle')
    click('[data-property=map] .more');page.locator('#menu button').filter(has_text='Clear map').click()
    verify(page.inner_text('#count')=='3','remove individual map')
    click('#undo');click('#undo')
    click('[data-property=map] .map-main');click('[data-tile="3"]');select('inspector-operation','normal')
    click('.inspector-apply');page.wait_for_selector('dialog.inspector-modal',state='detached')
    verify(page.get_attribute('[data-property=normalMap] .map-main','title').endswith('normal.png'),'derived normal map assigned in viewer')
    click('#clearMaps');verify(page.inner_text('#count')=='0','all maps clear')
    img=solid(32,97,223)
    with page.expect_file_chooser() as chooser: click('#dropZone')
    chooser.value.set_files([blob('wall_'+s+'.png',img) for s in ['diffuse','roughness','metallic','ao','normalDX','disp','opacity','emissive','bump','specular']])
    ready()
    verify(page.inner_text('#count')=='10' and settings()['flipNormal'],'batch detection of all 10 map types and DirectX normals')
    click('#packBtn')
    with page.expect_download() as d: click('#doPack')
    orm=d.value.path().read_bytes()
    verify(struct.unpack('>II',orm[16:24])==(12,8),'ORM packing preserves input dimensions')
    click('#clearMaps');upload('#files',blob('test_ORM.png',orm))
    verify(page.inner_text('#count')=='3' and settings()['metalness']==1,'ORM unpacking')
    values=page.evaluate("""()=>['aoMap','roughnessMap','metalnessMap'].map(k=>document.querySelector('#preview-'+k+' canvas').getContext('2d').getImageData(1,1,1,1).data[0])""")
    verify(values==[32,97,223],'ORM byte-level RGB round trip')
    upload('#textureInput',blob('ink.png',img))
    upload('#specularInput',blob('test.png',img));verify(settings()['materialModel']=='phong','specular switches to Phong')
    select('materialModel','standard')
    with page.expect_file_chooser(): menu('shapeBtn','Load OBJ')
    verify(settings()['objectType']=='sphere','cancelling file dialog preserves scene')
    upload('#objInput',blob('quad.obj',OBJ,'text/plain'))
    verify(page.inner_text('#shapeName')=='Custom' and visible('warning') and '2 tris' in page.inner_text('#triangles'),'translated OBJ and missing UV warning')
    select('projection','box')
    verify(not visible('warning') and page.inner_text('#uv')=='Projected UVs','UV repair')
    upload('#objInput',blob('bad.obj',b'invalid','text/plain'))
    verify(page.inner_text('#shapeName')=='Custom' and '2 tris' in page.inner_text('#triangles') and 'no mesh' in page.inner_text('#status'),'failed import keeps the previous mesh')
    with page.expect_download() as d: menu('exportBtn','Save project ZIP')
    data=d.value.path().read_bytes()
    with zipfile.ZipFile(BytesIO(data)) as z:
        info=json.loads(z.read('project.json'))
        verify(z.testzip() is None and len(info['maps'])==5 and z.read(info['mesh']['path'])==OBJ,'project ZIP contains five PNGs and original OBJ')
    click('#resetAllBtn');upload('#files',blob('roundtrip.zip',data,'application/zip'))
    verify(page.inner_text('#shapeName')=='Custom' and page.inner_text('#count')=='5' and page.input_value('#projection')=='box','project ZIP reload restores mesh, channels and projection')
    upload('#files',blob('bad.zip',b'invalid','application/zip'))
    verify(page.inner_text('#shapeName')=='Custom' and page.inner_text('#count')=='5','malformed ZIP leaves workspace intact')
    menu('exportBtn','Export PNG');select('resolution','1024');click('#transparent')
    with page.expect_download() as d:click('#savePNG')
    png=d.value.path().read_bytes()
    verify(max(struct.unpack('>II',png[16:24]))==1024 and png[25]==6,'sized RGBA PNG export')
    menu('exportBtn','Textured GLB')
    with page.expect_download() as d:click('#glbOut')
    glb=d.value.path().read_bytes()
    glbjson=json.loads(glb[20:20+struct.unpack('<I',glb[12:16])[0]])
    verify(glb[:4]==b'glTF' and len(glbjson['images'])>=2,'GLB export embeds PBR images')
    upload('#objInput',blob('reopened.glb',glb,'model/gltf-binary'))
    verify('reopened.glb' in page.inner_text('#status') and not visible('warning'),'exported GLB loads with baked UVs')
    click('#resetAllBtn')
    for w,h in [(1440,900),(1024,768),(768,1024),(390,844),(320,640),(844,390)]:
        page.set_viewport_size({'width':w,'height':h})
        page.wait_for_timeout(150)
        verify(page.evaluate("document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#exportBtn').getBoundingClientRect().right<=innerWidth && document.querySelector('#viewport').getBoundingClientRect().right<=innerWidth"),f'{w} × {h} layout fits viewport')
    page.set_viewport_size({'width':390,'height':844})
    for key,id in [('material','materialPanel'),('scene','scenePanel'),('maps','mapPanel'),('preview','samples')]:
        click(f'#mobile [data-page={key}]');verify(visible(id),key+' mobile tab')
    page.evaluate("""()=>{localStorage.clear();localStorage.setItem('texture-map-tester-pro-state',JSON.stringify({objectType:'cube',materialModel:'phong',textureRepeat:3,backgroundColor:'#2288bb'}))}""")
    start()
    verify(settings()['objectType']=='cube' and settings()['backgroundColor']=='#2288bb' and settings()['repeatY']==3,'v2 preferences migrate without a background reset')
    page.evaluate('''()=>{const file=new File(['v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3\\n'],'dropped.obj',{type:'text/plain'});
        const transfer=new DataTransfer();transfer.items.add(file);
        document.querySelector('#container canvas').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));}''')
    ready()
    verify(page.inner_text('#shapeName')=='Custom' and 'dropped.obj' in page.inner_text('#status'),'drop OBJ directly onto viewport')
    verify(not external,'no external web requests')
    verify(not errors,'no page or console errors '+str(errors))
    context.close()
    fallback=browser.new_page(offline=True,viewport={'width':992,'height':740})
    fallback.add_init_script('''const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(kind,...options){
        if(kind.includes("webgl"))return null;
        return original.call(this,kind,...options);
      };
      Object.defineProperty(window,'localStorage',{get(){throw Error('storage unavailable')}});''')
    fallback.goto(URL)
    fallback.wait_for_selector('html[data-ready=true]')
    verify(fallback.is_visible('#noGL') and fallback.is_disabled('#screenshotBtn') and 'Session only' in fallback.inner_text('#local'),'WebGL and local storage unavailable')
    fallback.click('[data-property=map] .map-main')
    verify(fallback.is_visible('dialog.inspector-modal'),'2D inspector works without WebGL')
    fallback.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM"),args=['--enable-unsafe-swiftshader','--no-sandbox'])
        print('Chromium',browser.version)
        run(browser)
        browser.close()
    print(len(passed),'acceptance checks passed')
