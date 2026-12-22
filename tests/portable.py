"""Run from source root with python3 tests/portable.py after npm ci and Playwright install."""
import os
import subprocess
from playwright.sync_api import sync_playwright

vendor = """
import * as THREE from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
Object.assign(globalThis,{THREE,GLTFExporter,GLTFLoader});
"""
bundle = subprocess.run(['node','-e',"""
  const build=require('esbuild').buildSync;
  const src=require('fs').readFileSync(0,'utf8');
  process.stdout.write(build({stdin:{contents:src,resolveDir:process.cwd()},write:false,bundle:true,minify:true}).outputFiles[0].text);
"""], input=vendor, check=True, text=True, capture_output=True).stdout
with sync_playwright() as pw:
    executable = os.getenv("CHROMIUM") or os.getenv("CHROMIUM_PATH")
    browser = pw.chromium.launch(executable_path=executable)
    page = browser.new_page()
    page.add_script_tag(content=bundle)
    page.add_script_tag(path="src/state.js")
    page.add_script_tag(path="src/portable.js")
    result = page.evaluate("""async () => {
      let checks = 0;
      function check(flag, name) { if (!flag) throw Error(name); checks++; }
      function solid(r,g,b) {
        const image=document.createElement('canvas');
        image.width=image.height=2;
        const c=image.getContext('2d');
        c.fillStyle='rgb('+[r,g,b]+')';
        c.fillRect(0,0,2,2);
        return {image, enabled:true};
      }
      function pixel(image) {
        const c=document.createElement('canvas').getContext('2d');
        c.drawImage(image,0,0);
        return [...c.getImageData(0,0,1,1).data];
      }
      const s={...blank(),title:'Fixture',flipNormal:true,normalScale:.7,roughness:.4,metalness:.75,
        aoMapIntensity:.5,opacity:.6,textureRepeat:2,repeatY:3,offsetX:.1,offsetY:-.2,rotation:90,
        baseColor:'#6699ff',emissiveIntensity:1.5,maps:{
          map:solid(255,0,0),alphaMap:solid(50,128,190),normalMap:solid(50,68,255),
          roughnessMap:solid(57,84,165),metalnessMap:solid(123,68,231),aoMap:solid(64,88,34),
          emissiveMap:solid(45,73,178),displacementMap:solid(128,128,128)
        }};
      const root=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial());
      const spin=new THREE.Group(); spin.add(root); spin.rotation.y=1;
      const uv=root.geometry.attributes.uv.array.slice();
      const {bytes,notes}=await exportPortableGLB(root,s);
      const header=new DataView(bytes);
      check(header.getUint32(0,true)===0x46546c67 && header.getUint32(8,true)===bytes.byteLength,'GLB header');
      const json=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,header.getUint32(12,true))));
      const material=json.materials[0], pbr=material.pbrMetallicRoughness;
      check(notes.some(n=>n.includes('Displacement')), 'Displacement warning');
      check(!json.buffers[0].uri && json.images.every(img=>!img.uri && img.mimeType==='image/png'),'Embedded PNGs');
      check(!('channel' in pbr.metallicRoughnessTexture) && pbr.metallicRoughnessTexture.texCoord===0,'Channel metadata');
      check(material.alphaMode==='BLEND' && pbr.baseColorFactor[3]===.6,'Opacity');
      check(pbr.metallicFactor===.75 && pbr.roughnessFactor===.4,'PBR factors');
      check(material.normalTexture.scale===.7 && material.occlusionTexture.strength===.5,'Normal and AO strengths');
      check(material.extensions.KHR_materials_emissive_strength.emissiveStrength===1.5,'Emission strength');
      const model=(await new GLTFLoader().parseAsync(bytes,'')).scene.children[0];
      const m=model.material;
      check(m.color.getHexString()==='6699ff','Base colour factor');
      check(pixel(m.map.image).join()==='255,0,0,128','Opacity green channel baked into alpha');
      check(pixel(m.roughnessMap.image).join()==='64,84,231,255','AO, roughness and metalness channels');
      check(pixel(m.normalMap.image).join()==='50,187,255,255','Inverted normal Y');
      check(pixel(m.emissiveMap.image).join()==='45,73,178,255','Emission texture');
      check(m.map.wrapS===THREE.RepeatWrapping && m.map.wrapT===THREE.RepeatWrapping,'Repeat wrapping');
      const t=model.geometry.attributes.tangent;
      check(t && t.itemSize===4 && Math.abs(Math.hypot(t.getX(0),t.getY(0),t.getZ(0))-1)<1e-5 && Math.abs(t.getW(0))===1, 'Unit tangent and handedness');
      const mapUV=model.geometry.attributes.uv;
      check(Math.abs(mapUV.getX(0)-1.6)<.00001 && Math.abs(mapUV.getY(0)+.8)<.00001, 'Repeat/offset/rotation and flipped V');
      check(root.parent===spin && root.material.isMeshBasicMaterial && Math.abs(model.rotation.y)<1e-6, 'No preview spin');
      check(uv.every((v,i)=>v===root.geometry.attributes.uv.array[i]),'Original UVs unchanged');
      check(pixel(s.maps.normalMap.image)[1]===68, 'Original image unchanged');
      const second=await exportPortableGLB(root,{...s,maps:{roughnessMap:s.maps.roughnessMap,metalnessMap:{...s.maps.metalnessMap,enabled:false}}});
      const m2=(await new GLTFLoader().parseAsync(second.bytes,'')).scene.children[0].material;
      check(pixel(m2.roughnessMap.image).join()==='255,84,255,255', 'Missing channels default to white');
      let rejected=false;
      try { await exportPortableGLB(root,{...s,materialModel:'phong'}); } catch(e) { rejected=e.message.includes('PBR'); }
      check(rejected,'Reject Phong export');
      return {checks,bytes:bytes.byteLength};
    }""")
    print(result)
    browser.close()
