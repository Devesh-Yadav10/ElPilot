import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'

const source=fileURLToPath(new URL('../web/signs/',import.meta.url))
test('the packed gesture module installs offline and exposes its documented public files',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'elpilot package '))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const env={...process.env,npm_config_cache:join(dir,'cache'),npm_config_pack_destination:dir,npm_config_update_notifier:'false'}
 const npm=(args,cwd)=>execFileSync(process.platform==='win32'?'npm.cmd':'npm',args,{
  cwd,env,encoding:'utf8',shell:process.platform==='win32'
 })
 const [packed]=JSON.parse(npm(['pack','--json','--offline','--ignore-scripts'],source))
 const manifest=JSON.parse(await readFile(join(source,'package.json'),'utf8'))
 assert.equal(packed.name,manifest.name)
 const files=packed.files.map(({path})=>path).sort()
 const readme=await readFile(join(source,'README.md'),'utf8')
 const illustrations=[...readme.matchAll(/!\[[^\]]*\]\(([^)]+\.svg)\)/g)].map(match=>match[1])
 assert.ok(illustrations.length>0)
 assert.deepEqual(files,['LICENSE','README.md','example.mjs','index.mjs','package.json',...new Set(illustrations)].sort())

 await writeFile(join(dir,'package.json'),JSON.stringify({name:'offline-consumer',version:'1.0.0',private:true,type:'module'}))
 npm(['install','--offline','--ignore-scripts','--no-audit','--no-fund','./'+packed.filename],dir)
 const installed=join(dir,'node_modules',...manifest.name.split('/'))
 assert.deepEqual((await readdir(installed)).sort(),files)
 for(const file of files)assert.ok((await readFile(join(installed,file))).length>0,file)
 await writeFile(join(dir,'check.mjs'),`import {SignController} from ${JSON.stringify(manifest.name)};\nconst controller=new SignController();\nif(typeof controller.update!=='function') throw new Error('Missing public API');\n`)
 execFileSync(process.execPath,['check.mjs'],{cwd:dir})

 // The README names this command for a project that uses the package.
 const example='node_modules/'+manifest.name+'/example.mjs'
 assert.ok(readme.includes('node '+example))
 const lines=execFileSync(process.execPath,[example],{cwd:dir,encoding:'utf8'}).trim().split('\n')
 assert.deepEqual(lines.slice(-2),['actions: next, next, next','counter: 3'])
})
