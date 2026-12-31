// Run against a disposable local Wrangler instance only.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const base='http://localhost:'+Number(process.env.TEST_PORT||8804)
const password=process.env.TEST_PASSWORD
const sku=randomUUID().slice(0,8)
let cookie=''
async function post(path,d={},status=200){
 const res=await fetch(base+'/api/'+path,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(d)})
 if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
 const result=await res.json()
 assert.equal(res.status,status,path+' '+(result.error||''))
 return result
}
await post('login',{login:process.env.TEST_OWNER,password})
const owner=cookie
const login='lead'+sku,staff='staff'+sku
await post('branch',{name:sku,address:'Test'})
const branch=(await post('dashboard')).branches.at(-1).id
const catalog=()=>post('catalog',{branch})
assert.equal((await catalog()).products.length,0)
assert.equal((await catalog()).profile.channel,'Off')
await post('admin',{login,password,branch,role:'super'})
cookie=''
await post('login',{login,password})
const dash=await post('dashboard')
assert.equal(dash.user.role,'super')
assert.equal(dash.users.length,1)
assert.equal(dash.categories.length,0)
await post('admin',{login:staff,password,branch:1},403)
await post('admin',{login:staff,password,branch,role:'super'},403)
await post('admin',{login:staff,password,branch,role:'contacts'})
await post('role',{login:staff,branch,role:'super'},403)
await post('access',{login,branch},403)
await post('profile',{branch:1},403)
await post('branch',{name:'Bad'},403)
await post('product',{branch,name:'Local',sku:'ZF-001',version:0,newCategory:'Local',sell_price:999,active:true,images:['https://example.com/item.jpg'],inventory:[{branch,qty:3,price:999}]})
assert.equal((await catalog()).products.length,1)
cookie=''
await post('login',{login:staff,password})
const profile={branch,name:sku,address:'Shop',version:0,channel:'Custom',custom:'Chat',contact:'https://example.com/chat',switching:'on'}
await post('profile',{...profile,contact:'http://example.com'},400)
await post('profile',profile)
assert.equal((await catalog()).profile.switching,false)
await post('admin',{login:'abc',branch,password},403)
const manager=cookie
cookie=owner
await post('profile',{...profile,version:1,channel:'WhatsApp',contact:'+250 788 000 000'})
assert.equal((await catalog()).profile.switching,true)
await post('role',{branch,login:staff,role:'manager'})
cookie=manager
await post('profile',{...profile,version:2},403)
cookie=owner
const before=(await post('catalog',{branch:1})).products
await post('separate',{branch:1})
const after=(await post('catalog',{branch:1})).products
assert.deepEqual(after.sort((a,b)=>a.sku.localeCompare(b.sku)),before.sort((a,b)=>a.sku.localeCompare(b.sku)))
console.log('Shop permissions, isolation, profile controls and separation passed')
