const editor=document.createElement('dialog')
editor.setAttribute('aria-labelledby','editorTitle')
document.body.append(editor)
editor.addEventListener('close',()=>editor.replaceChildren())
const inputField=(label,key,value='',limit=120,attrs='')=>`<label>${label}<input name="${key}" maxlength="${limit}" value="${h(value)}" ${attrs}></label>`
const categoryOptions=selected=>data.categories.map(c=>`<option value="${c.id}" ${c.id===selected?'selected':''}>${h(c.name)}</option>`).join('')
const productThumb=url=>!url||url==='https://unsplash.com'?'<span class="thumb">Photo</span>':`<img class="thumb" alt="" loading="lazy" referrerpolicy="no-referrer" src="${h(url)}">`
function catalogPanel(){
 if(tab==='Products')return `<div class=row><h2 class=grow>Products · ${data.products.length}</h2><button class=primary onclick="editItem()">+ Add product</button></div>
 <article class=row><input type=search id=itemSearch class=grow placeholder="Find by name or SKU" aria-label="Find products" oninput="filterItems()">
 <select id=itemCat aria-label="Filter by category" onchange="filterItems()"><option value="">All categories</option>${categoryOptions()}</select>
 <select id=itemState aria-label="Visibility" onchange="filterItems()"><option value="">Any status</option><option>Published</option><option>Hidden</option></select></article>
 <small>Stock and prices are set per location.</small>
 ${data.products.map((p,i)=>{
 const available=data.stock.filter(r=>r.sku===p.sku&&scoped(r))
 return `<article class="row productRow">${productThumb(p.image_url)}
 <div class=grow><strong>${h(p.name)}</strong><small>${h(p.sku)} · ${h(p.category)}${p.featured?' · Featured':''}</small></div>
 <div>${money(available.length===1?available[0].price:p.sell_price)}<small>${available.reduce((n,r)=>n+r.qty,0)} units · ${available.length===1?'Branch price':'Base price'}</small></div>
 <span class="tag ${p.active?'live':''}">${p.active?'Published':'Hidden'}</span>
 <button onclick="editItem(${i})">Edit</button></article>`
 }).join('')}<p hidden id=noMatches>No matching products.</p>`
 if(tab==='Categories')return `<h2>Categories</h2><p>Renaming a category updates every linked listing. Empty categories stay off the storefront.</p>
 <article><form data-action="category">${inputField('New category','name','',50,'required')}<button class=primary>Add category</button></form></article>
 ${data.categories.map((c,i)=>{
 const n=data.products.filter(p=>p.categoryId===c.id).length
 return `<article><form data-action="category"><b>${n} product${n===1?'':'s'}</b><input type=hidden name=id value="${c.id}"><input type=hidden name=previous value="${h(c.name)}">${inputField('Category name','name',c.name,50,'required')}<button>Rename</button>${n?'':`<button type=button onclick="removeCategory(${i})">Remove</button>`}</form></article>`
 }).join('')}`
 if(tab==='Storefront'){
 const s=data.settings
 return `<h2>Storefront</h2><article><form class=fields data-action=customize oninput="previewTheme(this)">
 <input type=hidden name=version value="${s.version}">
 ${inputField('Announcement','announcement',s.announcement,90,'required')}${inputField('Headline','title',s.title,35,'required')}
 ${inputField('Small heading','kicker',s.kicker,30,'required')}${inputField('Subtitle','subtitle',s.subtitle,100,'required')}
 ${inputField('Accent colour','accent',s.accent,7,'type=color style="height:48px;width:100%"')}
 <div class=row>${[['Evergreen','#123c34'],['Midnight','#19283f'],['Bordeaux','#69192d'],['Espresso','#42312a']].map(([name,color])=>`<button type=button style="background:${color};color:white" onclick="this.form.accent.value='${color}';previewTheme(this.form)">${name}</button>`).join('')}</div>
 <button class=primary>Publish changes</button></form></article>
 <div id=theme><div></div><section><small></small><h2></h2><p></p></section></div>`
 }
 return ''
}
function previewTheme(form){
 const s=Object.fromEntries(new FormData(form)),el=document.querySelector('#theme')
 el.style.color=s.accent
 el.firstChild.style.background=s.accent
 for(const [selector,key] of [['div','announcement'],['small','kicker'],['h2','title'],['p','subtitle']])el.querySelector(selector).textContent=s[key]
}
function removeCategory(i){
 const c=data.categories[i]
 if(confirm('Remove '+c.name+'?'))act('category',{...c,previous:c.name,remove:true})
}
function filterItems(){
 const search=document.querySelector('#itemSearch').value.trim().toLowerCase(),cat=+document.querySelector('#itemCat').value,status=document.querySelector('#itemState').value
 let count=0
 document.querySelectorAll('.productRow').forEach((row,i)=>{
  const p=data.products[i]
  row.hidden=!((!cat||p.categoryId===cat)&&(!status||p.active===(status==='Published'))&&(p.name+' '+p.sku).toLowerCase().includes(search))
  if(!row.hidden)count++
 })
 document.querySelector('#noMatches').hidden=count>0
}
async function compress(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)throw Error('Choose a JPG, PNG or WebP up to 15 MB.')
 const img=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas')
  for(const size of [1350,1050,800,600]){
   const scale=Math.min(1,size/Math.max(img.width,img.height))
   canvas.width=Math.max(1,Math.round(img.width*scale))
   canvas.height=Math.max(1,Math.round(img.height*scale))
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
   const url=canvas.toDataURL('image/webp',.84)
   if(url.startsWith('data:image/webp;')&&url.length<550000)return url
  }
  throw Error('Photo could not be compressed. Try a smaller image.')
 }finally{img.close()}
}
function editItem(index){
 const p=data.products[index]||{images:[],version:0},creating=!p.version
 const images=p.images.slice()
 const stock=data.branches.filter(b=>branch?b.id===branch:!b.independent).map(b=>data.stock.find(r=>r.branch===b.id&&r.sku===p.sku)||{branch:b.id,qty:0,price:''})
 editor.innerHTML=`<form id=itemForm>
 <div class="row editorBar"><h2 id=editorTitle class=grow>${creating?'New product':'Edit product'}</h2><button type=button id=cancel>Cancel</button><button id=saveItem class=primary>Save product</button></div>
 <div id=itemError role=alert></div>
 <div class=editorBody>
 <div class=fields>
 ${inputField('Product name','name',p.name,120,'required')}
 ${inputField('SKU · permanent identifier','sku',p.sku,40,creating?'placeholder="Auto-generated if blank"':'readonly')}
 <label>Category<select name=categoryId required><option value="">Select category</option>${categoryOptions(p.categoryId)}<option value="new">+ Create category</option></select></label>
 <label hidden id=newCat>New category name<input maxlength=50 name=newCategory></label>
 ${inputField('Badge (optional)','badge',p.badge,24,'placeholder="New arrival"')}
 <label class=wide>Description<textarea name=description rows=4 maxlength=3000 placeholder="Fabric, fit, care and styling…">${h(p.description||'')}</textarea></label>
 ${inputField('Sizes · comma separated','sizes',p.sizes,400,'placeholder="S, M, L"')}
 ${inputField('Colours · comma separated','colors',p.colors,400,'placeholder="Ivory, Olive"')}
 </div>
 <h3>Photos</h3><small>Up to five photos. The first is the cover. Use JPG, PNG or WebP up to 15 MB each.</small>
 <div class=row id=photoStrip></div>
 <label>Upload photos<input id=upload type=file multiple accept="image/jpeg,image/png,image/webp"></label>
 <div class=row><input id=photoLink class=grow aria-label="Photo URL" placeholder="https://…"><button type=button id=addLink>Add link</button></div>
 <h3>Pricing &amp; availability</h3>
 <div class=row>${inputField('Base price (RWF)','sell_price',p.sell_price,12,'type=number min=1 max=1000000000 required')}<button type=button id=apply>${branch?'Apply price':'Apply price to all branches'}</button></div>
 <small>Changing the base price updates matching prices. Stock is shared across sizes and colours within each branch.</small>
 ${stock.map((s,i)=>`<div class="row stockLine"><b class=grow>${label(s.branch)}</b>${inputField('Units','qty'+i,s.qty,8,'type=number min=0 max=1000000 required')}${inputField('Price (RWF)','price'+i,s.price,12,'type=number min=1 max=1000000000 placeholder="Base price"')}</div>`).join('')}
 <h3>Visibility</h3>
 <label class=row><input type=checkbox name=active ${p.active?'checked':''}>Published · show on the storefront</label>
 <label class=row><input type=checkbox name=featured ${p.featured?'checked':''}>Featured · show first in the collection</label>
 <small>Leave Published unchecked to save a draft or hide an existing listing. All order records are retained.</small>
 </div></form>`
 const get=id=>editor.querySelector('#'+id),form=get('itemForm'),f=form.elements,err=get('itemError')
 get('cancel').onclick=()=>editor.close()
 f.categoryId.onchange=()=>{get('newCat').hidden=f.categoryId.value!=='new';f.newCategory.required=!get('newCat').hidden}
 f.sell_price.onchange=()=>{
  const last=f.sell_price.defaultValue
  stock.forEach((s,i)=>{
   const price=f['price'+i]
   if(!price.value||price.value===last)price.value=f.sell_price.value
  })
  f.sell_price.defaultValue=f.sell_price.value
 }
 get('apply').onclick=()=>{if(f.sell_price.reportValidity())stock.forEach((r,i)=>f['price'+i].value=f.sell_price.value)}
 function draw(){
  get('photoStrip').innerHTML=images.map((url,i)=>`<div>${productThumb(url)}<button type=button data-cover="${i}" ${i?'':'disabled'}>${i?'Set cover':'Cover'}</button><button type=button data-remove="${i}">Remove</button></div>`).join('')
 }
 draw()
 get('photoStrip').onclick=e=>{
  const {cover,remove}=e.target.dataset
  if(cover)images.unshift(...images.splice(+cover,1))
  else if(remove)images.splice(+remove,1)
  else return
  draw()
 }
 get('addLink').onclick=()=>{
  const url=get('photoLink').value.trim()
  if(!/^https:\/\//i.test(url)||images.length>=5){err.textContent='Enter an HTTPS link and keep up to five photos.';return}
  images.push(url);get('photoLink').value='';err.textContent='';draw()
 }
 get('upload').onchange=async e=>{
  const files=Array.from(e.target.files)
  e.target.value=''
  if(images.length+files.length>5){err.textContent='Choose up to five photos.';return}
  const save=get('saveItem')
  save.disabled=e.target.disabled=true
  err.textContent='Preparing photos…'
  try{
   for(const file of files)images.push(await compress(file))
   err.textContent=''
  }catch(ex){err.textContent=ex.message}
  finally{if(form.isConnected){draw();save.disabled=e.target.disabled=false}}
 }
 form.onsubmit=async e=>{
  e.preventDefault();e.stopPropagation()
  if(get('saveItem').disabled)return
  const d=Object.fromEntries(new FormData(form))
  const inventory=stock.map((s,i)=>({branch:s.branch,qty:+d['qty'+i],price:+(d['price'+i]||d.sell_price),oldQty:s.qty,oldPrice:s.price}))
  const btn=get('saveItem');btn.disabled=true;err.textContent='Saving…'
  try{
   await api('product',{...d,branch,sku:d.sku.trim()||'NT-'+crypto.randomUUID().slice(0,8),version:p.version,images,inventory,
    active:f.active.checked,featured:f.featured.checked,sell_price:+d.sell_price,
    newCategory:d.categoryId==='new'?d.newCategory:'',categoryId:+d.categoryId})
   editor.close();notice.textContent='Product saved';await refresh()
  }catch(ex){err.textContent=ex.message}
  finally{btn.disabled=false}
 }
 editor.showModal();editor.scrollTop=0
}
