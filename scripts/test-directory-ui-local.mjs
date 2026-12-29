import {createServer} from 'vite'
import {chromium} from 'playwright'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'

const server=await createServer({configFile:false,resolve:{alias:{'@':process.cwd()+'/src'}},optimizeDeps:{noDiscovery:true,include:['react','react-dom/client','react-router-dom','lucide-react','motion/react','react-dom','react/jsx-runtime','react/jsx-dev-runtime','@supabase/supabase-js']},server:{host:'127.0.0.1',port:52146},plugins:[{
  name:'mock-directory', enforce:'pre',
  configureServer(server){
    server.middlewares.use((req,res,next)=>{
      if(req.url!=='/demo')return next()
      res.setHeader('content-type','text/html; charset=utf-8')
      res.end('<!doctype html><meta name="viewport" content="width=device-width"><div id="app"></div><script type="module" src="/entry.jsx"></script>')
    })
  },
  resolveId(id){if(id==='/entry.jsx')return id},
  load(id){if(id==='/entry.jsx')return `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {MemoryRouter} from 'react-router-dom'
    import {TeamAccess} from '/src/components/TeamAccess.tsx'
    import {DialogProvider} from '/src/components/ui/OperationalKit'
    import '/src/styles.css'
    createRoot(document.getElementById('app')).render(<MemoryRouter initialEntries={['/operaciones/equipo/usuarios']}><DialogProvider><TeamAccess/></DialogProvider></MemoryRouter>)`},
  transform(code,id){
    if (!id.endsWith('/TeamAccess.tsx')) return
    return code.replace("import { useAuth } from '../auth/AuthProvider';",`
    const auth={user:{id:'1',email:'owner@example.com'},organizationId:'org',roles:['owner'],branchScopes:[],hasPermission:()=>true}
    const useAuth=()=>auth;`).replace("import { supabase } from '../lib/supabaseClient';",`
    const members=['Esteban Nicola','Karen'].map((full_name,i)=>({id:String(i+1),user_id:String(i+1),full_name,email:i?'karen@example.com':'owner@example.com',active:true,role:i?'advisor':'owner',created_at:'2026-12-01'}))
    const stub={select:()=>stub,eq:()=>stub,order:()=>stub,data:[]}
    const supabase={from:()=>stub,rpc:async(name,params)=>{
      if(name==='list_visualcorp_team_members') return {data:members};
      if(name==='set_directory_delegate_target') return {data:params.p_advisor_email?{advisor_id:'1',advisor_email:'owner@example.com',advisor_name:'Esteban Nicola'}:null};
      return {data:[]};
    }};`)
  }
}]})
await server.listen()
const browser=await chromium.launch(existsSync(chromium.executablePath()) ? {} : {channel:'chrome'})
try {
  for (const device of [{width:1280,height:900,hasTouch:false},{width:375,height:812,hasTouch:true}]) {
    const page=await browser.newPage({viewport:{width:device.width,height:device.height},hasTouch:device.hasTouch,isMobile:device.hasTouch})
    page.setDefaultTimeout(8000)
    await page.goto(server.resolvedUrls.local[0]+'demo')
    const delegate=page.locator('#directory-delegate-2')
    const visibility=page.locator('#directory-visibility-2')
    const tap=locator=>device.hasTouch?locator.tap():locator.click()
    await delegate.waitFor()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    assert.ok((await delegate.boundingBox()).height>=44)
    assert.ok((await visibility.boundingBox()).height>=44)
    await tap(visibility)
    await visibility.getByText('Mostrar',{exact:true}).waitFor()
    await tap(page.getByRole('button',{name:'Ver como equipo',exact:true}))
    await visibility.waitFor({state:'hidden'})
    await tap(page.getByRole('button',{name:'Volver a mi vista',exact:true}))
    await visibility.waitFor()
    await tap(page.getByRole('button',{name:'Deshacer',exact:true}))
    await visibility.getByText('Ocultar',{exact:true}).waitFor()
    await tap(delegate)
    await page.locator('#delegate-target-email').fill('owner@example.com')
    await tap(page.getByRole('button',{name:'Guardar vínculo',exact:true}))
    await delegate.getByText('Editar vínculo',{exact:true}).waitFor()
    await tap(delegate)
    await tap(page.getByRole('button',{name:'Desvincular',exact:true}))
    await delegate.getByText('Vincular correo',{exact:true}).waitFor()
    await page.screenshot({path:process.env.TEMP+'/vc-team-polish-'+device.width+'.png',fullPage:true})
    console.log(device.width+'px: visibilidad, vista equipo, deshacer, vincular y desvincular OK')
    for (const width of [375,768,950,1280,1920]) {
      await page.setViewportSize({width,height:900})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    }
    await page.close()
  }
} catch(e){console.error(e);process.exitCode=1}
finally{await browser.close();await server.close()}
