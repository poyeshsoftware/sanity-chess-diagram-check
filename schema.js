// Plain Sanity Studio schema object. Append to your existing schema.types.
const fields = [
  {name:'fen', type:'string', description:'All six FEN fields'},
  {name:'orientation', type:'string', options:{list:['white','black']}},
  {name:'highlights', type:'array', of:[{type:'string'}]},
  {name:'alt', type:'text', rows:3}
]
export const positionCard={
  name:'positionCard', type:'document', title:'Position card',
  fields:[
    ...fields,
    {name:'reviewed', title:'Last human review', type:'object', fields:structuredClone(fields),
     description:'Copy the accepted values after reading the diagram. Sort highlighted squares alphabetically.'}
  ]
}
