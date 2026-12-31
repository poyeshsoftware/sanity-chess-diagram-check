import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createServer} from 'node:http'
import {createClient} from '@sanity/client'
import {evaluate,parse} from 'groq-js'
import {inspect,query,published,run,config} from './check.js'
const [good] = JSON.parse(readFileSync('sample.json'))
const problems = c=>inspect({...good,...c}).issues
test('a change in each review field is visible, highlight order is irrelevant',()=>{
  assert.deepEqual(problems({}),[])
  for (const edit of [{orientation:'black'},{fen:good.fen.replace('0 1','3 1')},{alt:'Updated text'},{highlights:['a1']}]) {
    assert.deepEqual(problems(edit),['changed-since-review'])
  }
  assert.deepEqual(problems({highlights:['f6','d5']}),[])
  assert.deepEqual(problems({reviewed:null}),['unreviewed'])
  assert(problems({alt:' '}).includes('missing-alt'))
})
test('unusable boards and marks do not produce review snapshots',()=>{
  for (const fen of ['8/8/8/8/8/8/8/8 w - - 0 1','wrong',null,'8/8/8/8/8/8/k7/K7 w - - 0 1']){
    assert.equal(inspect({...good,fen}).snapshot,undefined)
  }
  for(const highlights of [['a9'],['F6'],['e4','e4'],['e4',null],{},false]) assert.deepEqual(problems({highlights}),['highlight-squares'])
  assert.deepEqual(problems({orientation:'north'}),['orientation'])
  assert(problems({_id:''}).includes('missing-id'))
})
test('flip the board but keep algebraic coordinates',()=>{
  const black=inspect({...good,orientation:'black'})
  assert.equal(black.preview.split('\n')[0],'1 . . . K . . . .')
  assert(black.preview.endsWith('h g f e d c b a'))
  assert.match(black.inventory,/White knight on d5/)
})
test('run the actual GROQ on local data, project only review fields and skip another type',async()=>{
  const dataset=Array.from({length:203},(_,i)=>({...good,_id:'card'+String(i).padStart(3,'0'),privateComment:'omit'})).reverse()
  dataset.push({...good,_type:'other'})
  let calls=0
  const mock={fetch:async(q,params)=>{
    calls++
    const result=await evaluate(parse(q),{dataset,params})
    return result.get()
  }}
  const found=[]
  for await (const card of published(mock)) found.push(card)
  assert.equal(calls,3)
  assert.equal(found.length,203)
  assert.equal(found[0]._id,'card000')
  assert.equal(found.at(-1)._id,'card202')
  assert(!('privateComment' in found[0]))
  assert.deepEqual(await run(found,()=>{}),{count:203,flagged:0})
})
test('exercise the real client against a loopback response without credentials',async t=>{
  const hits=[]
  const server=createServer((req,res)=>{
    hits.push({url:req.url,method:req.method,auth:req.headers.authorization})
    res.setHeader('content-type','application/json')
    res.end(JSON.stringify({result:[good],ms:0}))
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const client=createClient({...config('sample','demo'),useProjectHostname:false,
    apiHost:'http://127.0.0.1:'+server.address().port,maxRetries:0})
  assert.deepEqual(await run(published(client),()=>{}),{count:1,flagged:0})
  assert.equal(hits[0].method,'GET')
  assert.equal(hits[0].auth,undefined)
  const url=new URL(hits[0].url,'http://localhost')
  assert.equal(url.searchParams.get('query'),query)
  assert.equal(url.searchParams.get('perspective'),'published')
  assert(!url.pathname.includes('mutate'))
})
test('pagination stops on duplicates, exhausted budget and missing data',async()=>{
  await assert.rejects(run(published({fetch:()=>[good,good]}),()=>{}),/Cursor/)
  await assert.rejects(run(published({fetch:()=>Array.from({length:100},(_,i)=>({_id:String(i+100)}))},1),()=>{}),/budget/)
  await assert.rejects(run([],()=>{}),/No positionCard/)
})
test('exit codes are different for findings and incomplete runs',()=>{
  for(const [fixture,expected] of [['sample.json',0],['changed.json',1],['unknown.json',2]]){
    assert.equal(spawnSync(process.execPath,['check.js',fixture]).status,expected)
  }
})
test('absent and empty highlights both mean no marks, adding one still matters',()=>{
  const {highlights:ignored,...card}=good
  const {highlights:ignored2,...reviewed}=card.reviewed
  assert.deepEqual(inspect({...card,reviewed}).issues,[])
  assert.deepEqual(inspect({...card,highlights:[],reviewed}).issues,[])
  assert.deepEqual(inspect({...card,reviewed:{...reviewed,highlights:[]}}).issues,[])
  assert.deepEqual(inspect({...card,highlights:['d5'],reviewed}).issues,['changed-since-review'])
  assert.equal(config('sample','demo').maxRetries,0)
})
test('example checks and flipped board agree with the printed guide',async()=>{
  const {Chess}=await import('chess.js')
  const [altered]=JSON.parse(readFileSync('changed.json'))
  const fromD5=new Chess(good.fen), fromC3=new Chess(altered.fen)
  assert(!fromD5.isGameOver())
  assert.equal(fromD5.move('Nf6').san,'Nf6+')
  assert(!fromC3.moves().includes('Nf6+'))
  assert.equal(fromC3.move('Nd5').san,'Nd5')
  assert(readFileSync('README.md','utf8').includes(inspect(altered).preview))
})
