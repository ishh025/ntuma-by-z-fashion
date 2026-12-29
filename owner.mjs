import {createHash,createHmac,timingSafeEqual} from 'node:crypto'

const allowed='8b5b0b2f2dee263c60950206d1f0a981e9bfc2417b7f7a8e1cdf370772b5eee8'

const digest=value=>createHash('sha256').update(value).digest()
export const ownerReady=secret=>typeof secret==='string'&&secret.trim().length>=16&&secret.length<=128
export const matchesOwner=(login,password,secret)=>ownerReady(secret)&&
  digest(login).toString('hex')===allowed&&timingSafeEqual(digest(password),digest(secret))

// Bind owner sessions to the current Worker secret so password rotation revokes them.
export const ownerSession=(id,secret)=>'owner:'+createHmac('sha256',secret).update(id).digest('hex')
