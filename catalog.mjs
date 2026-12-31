import {Buffer} from 'node:buffer'
import {randomUUID} from 'node:crypto'
import seed from './catalog.json'

const defaults={announcement:'Free branch pickup　 ✦　 Local delivery available',kicker:'NEW SEASON',title:'The Style Edit',subtitle:'Everyday looks, modest wear & accessories.',accent:'#123c34',version:1}
const photoPrefix='/api/photo/'
export function inventory({sql,rows,one,run,transaction,check,str}){
 sql.exec(`
 CREATE TABLE IF NOT EXISTS local_items(branch INTEGER,sku TEXT,category_id INTEGER,details TEXT,version INTEGER,PRIMARY KEY(branch,sku));
 CREATE TABLE IF NOT EXISTS local_categories(branch INTEGER,id INTEGER,name TEXT,PRIMARY KEY(branch,id));
 CREATE TABLE IF NOT EXISTS local_settings(branch INTEGER PRIMARY KEY,details TEXT);
 CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT COLLATE NOCASE UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS products(sku TEXT PRIMARY KEY,category_id INTEGER NOT NULL,details TEXT NOT NULL,version INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY,sku TEXT NOT NULL,bytes BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS storefront(id INTEGER PRIMARY KEY,details TEXT NOT NULL);`)
 // A single transaction protects the import marker and preserves existing inventory.
 if(!one('SELECT id FROM storefront'))transaction(()=>{
  for(const p of [...seed].reverse()){
   run('INSERT OR IGNORE INTO categories(name) VALUES(?)',p.category)
   const {category,stock_qty,image_url,...rest}=p
   const details={...rest,images:[image_url],description:'',featured:false,active:true}
   run('INSERT INTO products VALUES(?,(SELECT id FROM categories WHERE name=?),?,1)',p.sku,category,JSON.stringify(details))
  }
  run('INSERT INTO storefront VALUES(1,?)',JSON.stringify(defaults))
 })
 const settings=(branch=0)=>{
  const s=JSON.parse((one('SELECT details FROM local_settings WHERE branch=?',branch)||one('SELECT details FROM storefront WHERE id=1')).details)
  if(s.version===1&&s.accent==='#69192d')s.accent=defaults.accent
  return s
 }
 const categories=(branch=0)=>rows(`SELECT id,name FROM categories WHERE ? NOT IN (SELECT branch FROM independent) AND id NOT IN (SELECT id FROM local_categories WHERE branch=?)
 UNION ALL SELECT id,name FROM local_categories WHERE branch=? AND name IS NOT NULL ORDER BY name`,branch,branch,branch)
 const list=(branch=0)=>{
  const names=new Map(categories(branch).map(c=>[c.id,c.name]))
  return rows(`SELECT *,rowid AS seq FROM products WHERE ? NOT IN (SELECT branch FROM independent) AND sku NOT IN (SELECT sku FROM local_items WHERE branch=?)
  UNION ALL SELECT sku,category_id,details,version,rowid AS seq FROM local_items WHERE branch=? ORDER BY seq DESC`,branch,branch,branch).map(r=>{
  r.category=names.get(r.category_id)
  const p=JSON.parse(r.details)
  return {...p,sku:r.sku,category:r.category,categoryId:r.category_id,version:r.version,image_url:p.images[0]||''}
 })
 }
 function catalog(branch){
  const stock=new Map(rows('SELECT * FROM stock WHERE branch=?',branch).map(s=>[s.sku,s]))
  return list(branch).filter(p=>p.active&&stock.has(p.sku)).map(p=>{
   const s=stock.get(p.sku)
   return {...p,stock_qty:s.qty,sell_price:s.price}
  }).sort((a,b)=>Number(b.featured)-Number(a.featured))
 }
 function editCategory(d,log,scope=0){
  const name=str(d.name,50)
  check(name.toLowerCase()!=='all','Choose another name. All is reserved.')
  const cats=categories(scope),old=cats.find(c=>c.id===d.id)
  if(d.id)check(old&&old.name===d.previous,'Category changed. Refresh and retry.',409)
  if(d.remove){
   check(old&&!list(scope).some(p=>p.categoryId===d.id),'Move all products out of this category first.')
   if(!scope)check(!one('SELECT 1 FROM local_items WHERE category_id=? AND branch NOT IN (SELECT branch FROM independent)',d.id),'A branch still uses this category.')
  }else{
   const unique=b=>!categories(b).some(c=>c.id!==d.id&&c.name.toLowerCase()===name.toLowerCase())
   check(unique(scope)&&(scope||rows('SELECT DISTINCT branch FROM local_categories WHERE branch NOT IN (SELECT branch FROM independent)').every(b=>unique(b.branch))),'Category name already used.')
  }
  if(scope){
   const id=d.id||one('SELECT min(0,coalesce(min(id),0))-1 id FROM local_categories WHERE branch=?',scope).id
   run('INSERT OR REPLACE INTO local_categories VALUES(?,?,?)',scope,id,d.remove?null:name)
  }else if(d.remove){
   run('DELETE FROM categories WHERE id=?',d.id)
   run('DELETE FROM local_categories WHERE branch NOT IN (SELECT branch FROM independent) AND id=?',d.id)
  }else if(old)run('UPDATE categories SET name=? WHERE id=?',name,d.id)
  else run('INSERT INTO categories(name) VALUES(?)',name)
  log(d.remove?'Removed category '+name:old?'Renamed '+old.name+' to '+name:'Created category '+name)
 }
 function savePhoto(value,sku,existing){
  if(existing.includes(value))return value
  if(value.startsWith('https://')){
   const url=new URL(str(value,1500))
   check(url.hostname&&!url.username&&!url.password,'Use a public HTTPS image link.')
   return url.href
  }
  check(/^data:image\/webp;base64,/.test(value)&&value.length<550000,'Use an HTTPS photo URL or a smaller image.')
  const bytes=Buffer.from(value.split(',')[1],'base64')
  check(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP','Invalid photo.')
  const id=randomUUID()
  run('INSERT INTO photos VALUES(?,?,?)',id,sku,bytes)
  return photoPrefix+id
 }
 const optional=(v,n)=>v?str(v,n):''
 const options=(v,fallback)=>[...new Set((v||fallback).split(',').map(x=>str(x,80)))].join(', ')
 function editProduct(d,branches,log,scope=0){
  const sku=str(d.sku,40).toUpperCase()
  check(/^[A-Z0-9][A-Z0-9._-]*$/.test(sku),'Use letters, numbers, dots, dashes and underscores in the SKU.')
  const row=(scope&&one('SELECT * FROM local_items WHERE branch=? AND sku=?',scope,sku))||one('SELECT * FROM products WHERE sku=? AND ? NOT IN (SELECT branch FROM independent)',sku,scope)
  if(!row&&!scope)check(!one('SELECT 1 FROM local_items WHERE sku=? AND branch NOT IN (SELECT branch FROM independent)',sku),'SKU used by a branch.',409)
  check((row?.version||0)===d.version,row&&!d.version?'This SKU is already in use.':'Product changed. Refresh before editing.',409)
  const previous=row?JSON.parse(row.details).images:[]
  const categoryId=d.newCategory?null:d.categoryId
  if(d.newCategory)editCategory({name:d.newCategory},log,scope)
  const cat=categories(scope).find(c=>d.newCategory?c.name===d.newCategory.trim():c.id===categoryId)
  check(cat,'Select a category.')
  check(Array.isArray(d.images)&&d.images.length<=5,'Choose up to five photos.')
  check(!d.active||d.images.length,'Add a photo before publishing.')
  const images=d.images.map(v=>savePhoto(v,sku,previous))
  const price=d.sell_price
  check(Number.isInteger(price)&&price>=1&&price<=1e9,'Enter a valid base price.')
  const p={name:str(d.name,120),description:optional(d.description,3000),badge:optional(d.badge,24),
   sizes:options(optional(d.sizes,400),'One size'),colors:options(optional(d.colors,400),'As shown'),
   sell_price:price,images,active:d.active===true,featured:d.featured===true}
  if(scope)run('INSERT OR REPLACE INTO local_items VALUES(?,?,?,?,?)',scope,sku,cat.id,JSON.stringify(p),d.version+1)
  else {
   run('DELETE FROM local_categories WHERE branch NOT IN (SELECT branch FROM independent) AND id=? AND name IS NULL',cat.id)
   run('INSERT INTO products VALUES(?,?,?,?) ON CONFLICT(sku) DO UPDATE SET category_id=excluded.category_id,details=excluded.details,version=excluded.version',sku,cat.id,JSON.stringify(p),d.version+1)
  }
  for(const v of previous)if(v.startsWith(photoPrefix)&&!images.includes(v))
   run('DELETE FROM photos WHERE id=? AND sku=? AND NOT EXISTS(SELECT 1 FROM products WHERE instr(details,?) UNION ALL SELECT 1 FROM local_items WHERE instr(details,?))',v.slice(photoPrefix.length),sku,v,v)
  check(Array.isArray(d.inventory)&&d.inventory.length===branches.length,'Branches changed. Refresh and retry.',409)
  for(const b of branches){
   const s=d.inventory.find(i=>i.branch===b.id)
   check(s&&Number.isInteger(s.qty)&&s.qty>=0&&s.qty<=1e6&&Number.isInteger(s.price)&&s.price>0&&s.price<=1e9,'Check stock and prices.')
   if(row){
    if(s.qty===s.oldQty&&s.price===s.oldPrice)continue
    check(run('UPDATE stock SET qty=?,price=? WHERE sku=? AND branch=? AND qty=? AND price=?',s.qty,s.price,sku,b.id,s.oldQty,s.oldPrice).changes,'Stock changed. Refresh before editing.',409)
   }else run('INSERT INTO stock VALUES(?,?,?,?)',b.id,sku,s.qty,s.price)
   log(sku+' • '+s.qty+' units • '+s.price+' RWF',b.id)
  }
  log((p.active?'Published ':'Saved hidden product ')+sku+' • '+p.name)
 }
 function customize(d,log,scope=0){
  check(settings(scope).version===d.version,'Storefront changed. Refresh and retry.',409)
  check(/^#[0-9a-f]{6}$/i.test(d.accent),'Choose a valid accent colour.')
  const next={title:str(d.title,35),subtitle:str(d.subtitle,100),kicker:str(d.kicker,30),announcement:str(d.announcement,90),accent:d.accent,version:d.version+1}
  if(scope)run('INSERT OR REPLACE INTO local_settings VALUES(?,?)',scope,JSON.stringify(next))
  else run('UPDATE storefront SET details=? WHERE id=1',JSON.stringify(next))
  log('Updated storefront')
 }
 return {list,catalog,settings,categories,editCategory,editProduct,customize,
  initialStock:sku=>seed.find(p=>p.sku===sku)?.stock_qty||0,
  photo:(id,user)=>{
   const image=one('SELECT bytes,sku FROM photos WHERE id=?',id)
   if(!image)return
   const url=photoPrefix+id
   const refs=rows(`SELECT b.id,coalesce(l.details,p.details) AS details FROM branches b
    LEFT JOIN products p ON p.sku=? AND b.id NOT IN (SELECT branch FROM independent) LEFT JOIN local_items l ON l.branch=b.id AND l.sku=?
    WHERE instr(coalesce(l.details,p.details),?)`,image.sku,image.sku,url)
   const active=refs.some(r=>JSON.parse(r.details).active)
   if(active||user?.branch===null||refs.some(r=>r.id===user?.branch))return {...image,active}
  }}
}
