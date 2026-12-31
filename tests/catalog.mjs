// Run against a disposable local Wrangler instance only.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const base='http://localhost:'+Number(process.env.TEST_PORT||8804)
const password=process.env.TEST_PASSWORD
const sku=randomUUID().slice(0,8).toUpperCase()
let cookie=''
async function post(path,d={},status=200){
 const res=await fetch(base+'/api/'+path,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(d)})
 if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
 const result=await res.json()
 assert.equal(res.status,status,path+' '+(result.error||''))
 return result
}
await post('login',{login:process.env.TEST_OWNER,password})
const dashboard=()=>post('dashboard')
const before=await dashboard()
const product={name:'Test '+sku,version:0,sku,newCategory:'Category '+sku,active:false,images:[],sell_price:2999,
 inventory:before.branches.filter(b=>!b.independent).map(b=>({branch:b.id,qty:3,price:3000}))}
await post('product',product)
const catalog=async()=> (await post('catalog')).products.find(p=>p.sku===sku)
assert(!await catalog())
const item=async()=> (await dashboard()).products.find(p=>p.sku===sku)
const draft=await item()
const published={...draft,inventory:product.inventory.map(s=>({...s,oldQty:s.qty,oldPrice:s.price})),active:true,images:['https://example.org/photo.jpg']}
await post('product',published)
assert.equal((await catalog()).sell_price,3000)
await post('product',published,409)
await post('category',{id:draft.categoryId,name:draft.category,previous:draft.category,remove:true},400)
const current=await item()
await post('stock',{branch:1,sku,previous:3,qty:5,price:3000,oldPrice:3000})
const stale={...published,version:current.version,name:'Stale'}
stale.inventory[0].qty=1
await post('product',stale,409)
assert.equal((await item()).name,product.name)
assert.equal((await catalog()).stock_qty,5)
const order={id:randomUUID(),branch:1,name:'Local',phone:'test',delivery:'Showroom Pickup',payment:'Cash',notes:'-',cart:[{sku,quantity:1,size:'One size',color:'As shown',price:3000}]}
await post('order',order)
await post('product',{...stale,active:false,inventory:published.inventory.map(s=>({...s,qty:s.oldQty}))})
assert(!await catalog())
await post('order',{...order,id:randomUUID()},400)
await post('status',{id:order.id,branch:1,status:'Confirmed'})
await post('status',{id:order.id,branch:1,status:'Cancelled'})
await post('branch',{mode:'shared',name:'Branch '+sku,address:'Local'})
const after=await dashboard()
assert(after.stock.some(s=>s.sku===sku&&s.branch===after.branches.at(-1).id&&s.qty===0&&s.price===2999))
assert.equal(after.stock.find(s=>s.branch===1&&s.sku===sku).qty,5)
const login='staff'+sku.toLowerCase()
await post('admin',{login:' Test '+sku,password,branch:1},400)
await post('admin',{login:' '+login.toUpperCase()+' ',password,branch:1})
await post('admin',{login,password,branch:1},409)
await post('logout')
await post('login',{login:login.toUpperCase(),password})
const local=await dashboard()
const other=after.branches.at(-1).id
assert.equal(local.branches.length,1)
for(const path of ['category','product','customize','stock','dashboard'])await post(path,{branch:other},403)
for(const path of ['admin','branch','access'])await post(path,{},403)
await post('category',{name:'Branch only '+sku})
const categoryId=(await dashboard()).categories.find(c=>c.name==='Branch only '+sku).id
const listing={...local.products.find(p=>p.sku===sku),active:true,categoryId,inventory:[{branch:1,qty:5,oldQty:5,price:2500,oldPrice:3000}]}
await post('product',{...listing,inventory:[{...listing.inventory[0],branch:other}]},400)
await post('product',listing)
await post('customize',{...local.settings,title:'Our shop'})
await post('stock',{sku,qty:4,previous:5,oldPrice:2500,price:2400})
assert.equal((await catalog()).category,'Branch only '+sku)
assert.equal((await catalog()).sell_price,2400)
assert.equal((await post('catalog',{branch:1})).settings.title,'Our shop')
const elsewhere=await post('catalog',{branch:other})
assert(!elsewhere.products.some(p=>p.sku===sku))
assert.equal(elsewhere.settings.title,after.settings.title)
console.log('Catalog, stock, orders and branch isolation passed.')
