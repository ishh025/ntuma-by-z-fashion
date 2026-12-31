import {matchesOwner,ownerReady,ownerSession} from './owner.mjs'
import {DurableObject} from 'cloudflare:workers'
import {randomBytes,pbkdf2Sync,timingSafeEqual} from 'node:crypto'
import {inventory} from './catalog.mjs'

export default {
 fetch(request,env){
  const url=new URL(request.url)
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request)
  if(request.method==='GET'&&/^\/api\/photo\/[a-f0-9-]{36}$/.test(url.pathname))return env.STORE.getByName('ntuma').fetch(request)
  if(request.method!=='POST'||request.headers.get('content-type')!=='application/json'||
     (request.headers.has('origin')&&request.headers.get('origin')!==url.origin))
    return Response.json({error:'Invalid request'},{status:403})
  return env.STORE.getByName('ntuma').fetch(request)
 }
}
export class Store extends DurableObject {
 constructor(ctx,env){
  super(ctx,env)
  const sql=ctx.storage.sql
  const rows=(q,...a)=>sql.exec(q,...a).toArray()
  const one=(q,...a)=>rows(q,...a)[0]
  function run(q,...a){
   const cursor=sql.exec(q,...a)
   return {changes:cursor.rowsWritten,lastInsertRowid:q.startsWith('INSERT INTO branches')?one('SELECT last_insert_rowid() id').id:null}
  }
  const transaction=fn=>ctx.storage.transactionSync(fn)
  const hash=(password,salt)=>pbkdf2Sync(password,salt,100000,32,'sha256')
const token=()=>randomBytes(24).toString('hex')
sql.exec(`CREATE TABLE IF NOT EXISTS branches(id INTEGER PRIMARY KEY,name TEXT UNIQUE,address TEXT);
CREATE TABLE IF NOT EXISTS users(login TEXT PRIMARY KEY,branch INTEGER,salt TEXT,hash BLOB,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,login TEXT,expiry INTEGER);
CREATE TABLE IF NOT EXISTS stock(branch INTEGER,sku TEXT,qty INTEGER,price INTEGER,PRIMARY KEY(branch,sku));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,branch INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,details TEXT,total INTEGER,status TEXT);
CREATE TABLE IF NOT EXISTS activity(branch INTEGER,actor TEXT,action TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);`)
const products=inventory({sql,rows,one,run,transaction,check,str})
this.photo=products.photo
function addBranch(name,address,first=false){
 const id=run('INSERT INTO branches(name,address) VALUES(?,?)',name,address).lastInsertRowid
 for(const p of products.list())run('INSERT INTO stock VALUES(?,?,?,?)',id,p.sku,first?products.initialStock(p.sku):0,p.sell_price)
 return id
}
if(!one('SELECT id FROM branches'))transaction(()=>addBranch('Nyanza','Town Center, near Main Market & UNILAK Route',true))
function check(ok,message='Invalid request',code=400){if(!ok)throw Object.assign(new Error(message),{status:code})}
function str(value,max=100){check(typeof value==='string'&&value.trim()&&value.length<=max);return value.trim()}
function account(login,password,branch){
 check(/^[a-z0-9._-]{3,32}$/.test(login),'Choose 3–32 characters. Use letters, numbers, dots, underscores or hyphens without spaces.')
 check(typeof password==='string'&&password.trim().length>0&&password.length>=12&&password.length<=128,'Use a password of 12–128 characters.')
 check(!one('SELECT 1 FROM users WHERE login=?',login),'That username is taken. Try another or check the Team list.',409)
 const salt=token()
 run('INSERT INTO users(login,branch,salt,hash) VALUES(?,?,?,?)',login,branch,salt,hash(password,salt))
}
const {catalog}=products
const attempts=new Map()
function api(path,d,sid,cookie){
 const secret=env.OWNER_PASSWORD
 const ready=ownerReady(secret)
 const lookup=ready&&sid?ownerSession(sid,secret):''
 function signIn(login,isOwner=false){
  const now=Date.now(),id=token()
  run('DELETE FROM sessions WHERE expiry<=? OR id IN (?,?)',now,sid,lookup)
  run('INSERT INTO sessions VALUES(?,?,?)',isOwner?ownerSession(id,secret):id,login,now+28800000)
  cookie(id)
  return {}
 }
 const user=one(`SELECT u.login,u.branch FROM users u JOIN sessions s USING(login)
  WHERE u.active AND expiry>? AND ((u.branch IS NOT NULL AND s.id=?) OR
  (u.branch IS NULL AND s.id=? AND s.id<>''))`,Date.now(),sid,lookup)
 if(path==='session')return {user,ownerReady:ready}
 if(path==='setup'||path==='google')check(false,'Use staff sign in.',403)
 if(path==='logout'){run('DELETE FROM sessions WHERE id IN (?,?)',sid,lookup);cookie('');return {}}
 if(path==='login'){
 const login=str(d.login,254).toLowerCase()
 check(typeof d.password==='string'&&d.password.length<=128)
 const now=Date.now(),tries=(attempts.get(login)||[]).filter(t=>t>now-60000)
 check(tries.length<8,'Please wait one minute before trying again.',429)
 attempts.set(login,[...tries,now])
 if(login.includes('@')){
  check(matchesOwner(login,d.password,secret),'Check your email and password.',401)
  const previous=one('SELECT login FROM users WHERE branch IS NULL')
  check(!previous||previous.login===login,'An owner is already registered.',409)
  if(!previous)run('INSERT INTO users(login,branch) VALUES(?,NULL)',login)
  attempts.delete(login)
  return signIn(login,true)
 }
 const u=one('SELECT * FROM users WHERE login=? AND active=1 AND branch IS NOT NULL',login)
 check(u&&timingSafeEqual(hash(d.password,u.salt),u.hash),'Check your login and password.',401)
 attempts.delete(login)
 return signIn(login)
 }
 const owner=user?.branch===null
 const branches=rows('SELECT * FROM branches ORDER BY id')
 const branch=Number(d.branch||user?.branch||1)
 check(branches.some(b=>b.id===branch),'Branch not found')
 if(path==='catalog')return {branches,products:catalog(branch),settings:products.settings(branch)}
 if(path==='order'){
 check(Array.isArray(d.cart)&&d.cart.length>0&&d.cart.length<=100)
 const products=catalog(branch)
 let subtotal=0
 const counts={}
 const items=d.cart.map(i=>{
 const p=products.find(x=>x.sku===i.sku)
 check(p&&i.price===p.sell_price&&i.quantity===1,'Refresh your bag to see current prices.')
 counts[p.sku]=(counts[p.sku]||0)+1
 check(counts[p.sku]<=p.stock_qty,'Insufficient stock for '+p.name)
 check(p.sizes.split(',').map(x=>x.trim()).includes(i.size)&&p.colors.split(',').map(x=>x.trim()).includes(i.color),'Check size and colour.')
 subtotal+=p.sell_price
 return {sku:p.sku,name:p.name,size:i.size,color:i.color,price:p.sell_price}
 })
 check(['Showroom Pickup','Moto Delivery'].includes(d.delivery)&&['Cash','MTN MoMo','Airtel Money'].includes(d.payment))
 const total=subtotal+(d.delivery==='Moto Delivery'&&subtotal<35000?1000:0)
 const id=str(d.id,64)
 check(/^[a-f0-9-]{36}$/.test(id))
 const details=JSON.stringify({name:str(d.name),phone:str(d.phone,32),notes:str(d.notes,300),delivery:d.delivery,payment:d.payment,items})
 run("INSERT OR IGNORE INTO orders(id,branch,details,total,status) VALUES(?,?,?,?,'Pending')",id,branch,details,total)
 const prior=one('SELECT * FROM orders WHERE id=?',id)
 check(prior.details===details&&prior.branch===branch,'Order reference already used.')
 return {id,total}
 }
 check(user,'Sign in again.',401)
 check(owner||branch===user.branch,'Access denied',403)
 const log=(msg,location=branch)=>run('INSERT INTO activity(branch,actor,action) VALUES(?,?,?)',location,user.login,msg)
 const target=owner&&!d.branch?0:branch
 if(path==='dashboard'){
 const scope=owner?0:branch
 const items=products.list(target),bySku=new Map(branches.flatMap(b=>products.list(b.id).map(p=>[b.id+":"+p.sku,p])))
 return {user,products:items,categories:products.categories(target),settings:products.settings(target),branches:owner?branches:branches.filter(b=>b.id===branch),
 users:owner?rows('SELECT login,branch,active FROM users WHERE branch IS NOT NULL'):[],
 stock:rows('SELECT * FROM stock WHERE ?=0 OR branch=?',scope,scope).map(r=>({...r,name:bySku.get(r.branch+":"+r.sku)?.name||r.sku,active:bySku.get(r.branch+":"+r.sku)?.active})),
 orders:rows('SELECT * FROM orders WHERE ?=0 OR branch=? ORDER BY rowid DESC',scope,scope).map(o=>({...o,details:JSON.parse(o.details)})),
 activity:rows('SELECT * FROM activity WHERE ?=0 OR branch=? ORDER BY rowid DESC LIMIT 200',scope,scope)}
 }
 if(path==='stock'){
 const old=one('SELECT * FROM stock WHERE branch=? AND sku=?',branch,str(d.sku))
 check(old&&old.qty===d.previous&&old.price===d.oldPrice,'Stock changed. Refresh and try again.',409)
 check(Number.isInteger(d.qty)&&d.qty>=0&&d.qty<=1000000&&Number.isInteger(d.price)&&d.price>0&&d.price<=1e9)

 run('UPDATE stock SET qty=?,price=? WHERE branch=? AND sku=?',d.qty,d.price,branch,d.sku)
 log(d.sku+' • '+old.qty+' → '+d.qty+' units • '+old.price+' → '+d.price+' RWF')
 }else if(path==='status'){
 const o=one('SELECT * FROM orders WHERE id=? AND branch=?',str(d.id),branch)
 check(o&&({Pending:['Confirmed','Cancelled'],Confirmed:['Completed','Cancelled'],Completed:['Returned']})[o.status]?.includes(d.status),'Order changed. Refresh the page.',409)
 const delta=d.status==='Confirmed'?-1:d.status==='Returned'||(o.status==='Confirmed'&&d.status==='Cancelled')?1:0
 if(delta)for(const i of JSON.parse(o.details).items){
 check(run('UPDATE stock SET qty=qty+? WHERE branch=? AND sku=? AND qty+?>=0',delta,branch,i.sku,delta).changes,'Not enough stock for '+i.name,409)
 }
 run('UPDATE orders SET status=? WHERE id=?',d.status,d.id);log('#'+d.id.slice(0,8)+' • '+d.status)
 }else{
 if(!['product','category','customize'].includes(path))check(owner,'Owner only',403)
 if(path==='product')products.editProduct(d,target?branches.filter(b=>b.id===target):branches,log,target)
 else if(path==='category')products.editCategory(d,log,target)
 else if(path==='customize')products.customize(d,log,target)
 else if(path==='branch'){
 const id=addBranch(str(d.name,40),str(d.address,160))
 run('INSERT INTO activity(branch,actor,action) VALUES(?,?,?)',id,user.login,'Branch created')
 }else if(path==='admin'){const login=str(d.login,254).toLowerCase();account(login,d.password,branch);log('Added manager '+login)}
 else if(path==='access'){
 check(run('UPDATE users SET active=1-active WHERE login=? AND branch=?',str(d.login),branch).changes)
 run('DELETE FROM sessions WHERE login=?',d.login);log('Changed access for '+d.login)
 }else check(false)
 }
 return {}
}
 this.handle=(...args)=>transaction(()=>api(...args))
 }
 async fetch(req){
  const headers=new Headers({'Cache-Control':'no-store'})
  try{
   const sid=req.headers.get('cookie')?.match(/(?:^|; )ntuma=([a-f0-9]+)/)?.[1]||''
   if(req.method==='GET'){
    const image=this.photo(new URL(req.url).pathname.split('/').pop(),sid?this.handle('session',{},sid).user:null)
    if(!image)return new Response(null,{status:404})
    return new Response(image.bytes,{headers:{'Content-Type':'image/webp','X-Content-Type-Options':'nosniff','Cache-Control':image.active?'public, max-age=3600':'private, no-store'}})
   }
   const body=await req.text()
   checkSize(body,new URL(req.url).pathname)
   const path=new URL(req.url).pathname.slice(5),input=JSON.parse(body)
   const result=this.handle(path,input,sid,id=>{
    headers.set('Set-Cookie','ntuma='+id+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+(id?28800:0))
   })
   return Response.json(result,{headers})
  }catch(e){
   if(!e.status)console.error(e.name)
   return Response.json({error:e.status?e.message:e.message.includes('UNIQUE')?'That name is already in use.':'Check supplied details.'},{status:e.status||400,headers})
  }
 }
}
function checkSize(body,path){if(body.length>(path==='/api/product'?2800000:65536))throw Error('Oversized body')}
