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
    const supabase={from:()=>stub,rpc:async(name)=>({data:name==='list_visualcorp_team_members'?members:[]})};`)
  }
}]})
await server.listen()
const browser=await chromium.launch(existsSync(chromium.executablePath()) ? {} : {channel:'chrome'})
try{
 const page=await browser.newPage()
 page.setDefaultTimeout(5000)
 page.on('pageerror',error=>console.log(error.message))
 await page.goto(server.resolvedUrls.local[0]+'demo')
 const btn=page.locator('#directory-delegate-2')
 await btn.waitFor()
 for (const width of [375,768,1280,1920]){
   await page.setViewportSize({width,height:900})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0); console.log(width,'OK')
 }
 await page.setViewportSize({width:375,height:900})
 await page.addStyleTag({content:'html{font-size:200%}'})
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
 for (const id of ['delegate','visibility','visibility','delegate']){
   const button=page.locator('#directory-'+id+'-2')
   const before=await button.innerText()
   await button.click()
   const modal=page.locator('[role=dialog],[role=alertdialog],dialog[open]').first()
   await modal.getByRole('button',{name:before,exact:true}).click()
   await page.waitForFunction(([id,before])=>document.getElementById(id).innerText!==before,[await button.getAttribute('id'),before])
   console.log(before,await button.innerText())
 }
 assert.equal(await page.locator('#directory-delegate-1').count(),0)
} catch(e){console.log(e.message.slice(0,360));process.exitCode=1}
finally{await browser.close();await server.close()}
