import {verifyOwner} from './owner.mjs'
import {DurableObject} from 'cloudflare:workers'
import {randomBytes,pbkdf2Sync,timingSafeEqual} from 'node:crypto'
import seed from './catalog.json'

export default {
 fetch(request,env){
  const url=new URL(request.url)
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request)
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
function addBranch(name,address,first=false){
 const id=run('INSERT INTO branches(name,address) VALUES(?,?)',name,address).lastInsertRowid
 for(const p of seed)run('INSERT INTO stock VALUES(?,?,?,?)',id,p.sku,first?p.stock_qty:0,p.sell_price)
 return id
}
if(!one('SELECT id FROM branches'))transaction(()=>addBranch('Nyanza','Town Center, near Main Market & UNILAK Route',true))
function check(ok,message='Invalid request',code=400){if(!ok)throw Object.assign(new Error(message),{status:code})}
function str(value,max=100){check(typeof value==='string'&&value.trim()&&value.length<=max);return value.trim()}
function account(login,password,branch){
 check(/^[a-z0-9._-]{3,32}$/.test(login),'Use 3–32 lowercase letters, numbers, dots, underscores or hyphens.')
 check(typeof password==='string'&&password.trim().length>0&&password.length>=12&&password.length<=128,'Use a password of 12–128 characters.')
 const salt=token()
 run('INSERT INTO users(login,branch,salt,hash) VALUES(?,?,?,?)',login,branch,salt,hash(password,salt))
}
function catalog(branch){
 return seed.map(p=>{
 const {qty,price}=one('SELECT qty,price FROM stock WHERE branch=? AND sku=?',branch,p.sku)
 return {...p,stock_qty:qty,sell_price:price}
 })
}
const attempts=new Map()
function api(path,d,sid,cookie,verifiedOwner){
 function signIn(login){
  const now=Date.now(),id=token()
  run('DELETE FROM sessions WHERE expiry<=? OR id=?',now,sid)
  run('INSERT INTO sessions VALUES(?,?,?)',id,login,now+28800000)
  cookie(id)
  return {}
 }
 const user=one('SELECT u.login,u.branch FROM users u JOIN sessions s USING(login) WHERE u.active AND s.id=? AND expiry>?',sid,Date.now())
 if(path==='session')return {user,googleClientId:env.GOOGLE_CLIENT_ID||null}
 if(path==='setup')check(false,'Owner setup has been retired.',403)
 if(path==='google'){
  check(verifiedOwner,'Google verification required.',403)
  const previous=one('SELECT login FROM users WHERE branch IS NULL')
  check(!previous||previous.login===verifiedOwner,'An owner is already registered.',409)
  if(!previous)run('INSERT INTO users(login,branch) VALUES(?,NULL)',verifiedOwner)
  return signIn(verifiedOwner)
 }
 if(path==='logout'){run('DELETE FROM sessions WHERE id=?',sid);cookie('');return {}}
 if(path==='login'){
 const login=str(d.login,32)
 const now=Date.now(),tries=(attempts.get(login)||[]).filter(t=>t>now-60000)
 check(tries.length<8,'Please wait one minute before trying again.',429)
 attempts.set(login,[...tries,now])
 const u=one('SELECT * FROM users WHERE login=? AND active=1 AND branch IS NOT NULL',login)
 check(u&&timingSafeEqual(hash(d.password,u.salt),u.hash),'Check your login and password.',401)
 attempts.delete(login)
 return signIn(login)
 }
 const owner=user?.branch===null
 const branches=rows('SELECT * FROM branches ORDER BY id')
 const branch=Number(d.branch||user?.branch||1)
 check(branches.some(b=>b.id===branch),'Branch not found')
 if(path==='catalog')return {branches,products:catalog(branch)}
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
 const log=msg=>run('INSERT INTO activity(branch,actor,action) VALUES(?,?,?)',branch,user.login,msg)
 if(path==='dashboard'){
 const scope=owner?0:branch
 return {user,branches:owner?branches:branches.filter(b=>b.id===branch),
 users:owner?rows('SELECT login,branch,active FROM users WHERE branch IS NOT NULL'):[],
 stock:rows('SELECT * FROM stock WHERE ?=0 OR branch=?',scope,scope).map(r=>({...r,name:seed.find(p=>p.sku===r.sku).name})),
 orders:rows('SELECT * FROM orders WHERE ?=0 OR branch=? ORDER BY rowid DESC',scope,scope).map(o=>({...o,details:JSON.parse(o.details)})),
 activity:rows('SELECT * FROM activity WHERE ?=0 OR branch=? ORDER BY rowid DESC LIMIT 200',scope,scope)}
 }
 if(path==='stock'){
 const old=one('SELECT * FROM stock WHERE branch=? AND sku=?',branch,str(d.sku))
 check(old&&old.qty===d.previous&&old.price===d.oldPrice,'Stock changed. Refresh and try again.',409)
 check(Number.isInteger(d.qty)&&d.qty>=0&&d.qty<=1000000&&Number.isInteger(d.price)&&d.price>0&&d.price<=1e9)
 check(owner||old.price===d.price,'Only the owner can change prices.',403)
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
 check(owner,'Owner only',403)
 if(path==='branch'){
 const id=addBranch(str(d.name,40),str(d.address,160))
 run('INSERT INTO activity(branch,actor,action) VALUES(?,?,?)',id,user.login,'Branch created')
 }else if(path==='admin'){account(str(d.login,32),d.password,branch);log('Added manager '+d.login)}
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
   const body=await req.text()
   checkSize(body)
   const sid=req.headers.get('cookie')?.match(/(?:^|; )ntuma=([a-f0-9]+)/)?.[1]||''
   const path=new URL(req.url).pathname.slice(5),input=JSON.parse(body)
   let verifiedOwner,nonce
   if(path==='session'&&this.env.GOOGLE_CLIENT_ID){
    nonce=randomBytes(32).toString('hex')
    headers.append('Set-Cookie','__Host-ntuma_nonce='+nonce+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=900')
   }
   if(path==='google'){
    const challenge=req.headers.get('cookie')?.match(/(?:^|; )__Host-ntuma_nonce=([a-f0-9]{64})(?:;|$)/)?.[1]
    try{verifiedOwner=await verifyOwner(input.credential,challenge,this.env.GOOGLE_CLIENT_ID)}
    catch{return Response.json({error:'Owner verification failed. Check the Google account or reload and try again.'},{status:403,headers})}
   }
   const result=this.handle(path,input,sid,id=>{
    headers.set('Set-Cookie','ntuma='+id+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+(id?28800:0))
   },verifiedOwner)
   if(nonce)result.nonce=nonce
   if(verifiedOwner)headers.append('Set-Cookie','__Host-ntuma_nonce=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
   return Response.json(result,{headers})
  }catch(e){
   if(!e.status)console.error(e.name)
   return Response.json({error:e.status?e.message:e.message.includes('UNIQUE')?'That name is already in use.':'Check supplied details.'},{status:e.status||400,headers})
  }
 }
}
function checkSize(body){if(body.length>65536)throw Error('Oversized body')}
