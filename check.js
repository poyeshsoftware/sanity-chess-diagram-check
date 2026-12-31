import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {createClient} from '@sanity/client'
import {Chess, validateFen} from 'chess.js'

export const query = `*[_type == "positionCard" && _id > $after]
  | order(_id asc)[0...100]{_id, fen, orientation, alt, reviewed, highlights}`
export const config = (projectId, dataset) => ({
  projectId, dataset, perspective: 'published', useCdn: false, maxRetries: 0,
  apiVersion: '2025-02-19', requestTagPrefix: 'diagram-review'
})

const names = {p:'pawn', n:'knight', b:'bishop', r:'rook', q:'queen', k:'king'}
const colour = c => c === 'w' ? 'White' : 'Black'
const square = /^[a-h][1-8]$/
const text = s => typeof s === 'string' && !!s.trim()
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)

export function inspect(card) {
  const {fen, orientation, highlights, alt, reviewed} = card || {}
  const issues = []
  const fail = code => issues.push(code)
  const id = text(card?._id) ? card._id : null
  if (!id) fail('missing-id')
  if (!text(alt)) fail('missing-alt')
  if (orientation !== 'white' && orientation !== 'black') fail('orientation')
  const marks = highlights === undefined || highlights === null ? [] : highlights
  if (!Array.isArray(marks) || !marks.every(s => typeof s==='string' && square.test(s)) ||
      new Set(marks).size !== marks.length) fail('highlight-squares')
  let position = null
  if (!text(fen) || fen.trim().length > 160 || !validateFen(fen.trim()).ok) fail('fen')
  else {
    try {
      position = new Chess(fen.trim())
      const kings = position.board().flat().filter(p => p?.type === 'k')
      if (kings.length !== 2 || position.isAttacked(kings.find(p=>p.color!==position.turn()).square, position.turn())) {
        fail('nonmoving-king-attacked')
      }
    } catch { fail('fen') }
  }
  if (issues.some(e=>!['missing-id','missing-alt'].includes(e))) return {id,issues}
  // Keep the original FEN fields. A changed clock can matter in an endgame.
  const snapshot = {fen:fen.trim(), orientation, highlights:[...marks].sort(), alt:text(alt)?alt.trim():''}
  if (!reviewed) fail('unreviewed')
  else if (['fen','orientation','highlights','alt'].some(k=>!same(k==='highlights' ? (reviewed[k] ?? []) : reviewed[k],snapshot[k]))) fail('changed-since-review')
  const ranks = position.board()
  if (orientation === 'black') {
    ranks.reverse()
    for (const rank of ranks) rank.reverse()
  }
  const lines = ranks.map((row,i) => {
    const cells = row.map(p=>p ? (p.color==='w' ? p.type.toUpperCase():p.type) : '.')
    return (orientation==='white'?8-i:i+1)+' '+cells.join(' ')
  })
  lines.push(orientation==='white'?'  a b c d e f g h':'  h g f e d c b a')
  const pieces = ranks.flat().filter(Boolean).map(p=>colour(p.color)+' '+names[p.type]+' on '+p.square)
  const note = colour(position.turn())+' to move. '+pieces.join(', ')+'.'+
    (marks.length?' Marked squares: '+marks.join(', ')+'.':'')
  return {id,issues,preview:lines.join('\n'),inventory:note,snapshot}
}

export async function* published(client, maxPages = 100) {
  let after = ''
  for (let i=0;i<maxPages;i++) {
    const page = await client.fetch(query, {after})
    if (!Array.isArray(page) || page.length>100) throw Error('Unexpected response shape')
    for (const card of page) {
      if (!text(card?._id) || card._id <= after) throw Error('Cursor did not advance')
      after=card._id
      yield card
    }
    if (page.length<100) return
  }
  throw Error('Page budget reached. Narrow the query or increase maxPages after checking usage.')
}

export async function run(rows, emit) {
  let count=0, flagged=0
  for await (const doc of rows) {
    const result=inspect(doc)
    count++
    if (result.issues.length) flagged++
    emit(result)
  }
  if (!count) throw Error('No positionCard documents. Check the dataset and schema.')
  return {count,flagged}
}

async function main(mode) {
  let rows
  if (mode === '--published') {
    const {SANITY_PROJECT_ID:id, SANITY_DATASET:ds}=process.env
    if (!id || !ds) throw Error('Set SANITY_PROJECT_ID and SANITY_DATASET')
    rows=published(createClient(config(id,ds)))
  } else {
    if (!mode) throw Error('Pass a local array file or --published')
    rows=JSON.parse(await readFile(mode,'utf8'))
    if(!Array.isArray(rows)) throw Error('Expected an array')
  }
  const report=await run(rows,row=>console.log(JSON.stringify(row)))
  console.error(JSON.stringify(report))
  if (report.flagged>0) process.exitCode=1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch(e=>{
    console.error('Incomplete audit. '+(process.argv[2]==='--published'?'Check project settings, public access, page budget and connection.':e.message))
    process.exitCode=2
  })
}
