import {createRemoteJWKSet, jwtVerify} from 'jose'
import {createHash} from 'node:crypto'

const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
// Keep the allowlisted address out of the public repository. This digest is not a secret.
const allowed='8b5b0b2f2dee263c60950206d1f0a981e9bfc2417b7f7a8e1cdf370772b5eee8'
export function ownerAddress(payload,nonce,clientId){
 const email=payload.email?.toLowerCase()
 if(!email || payload.email_verified!==true || !nonce || payload.nonce!==nonce ||
    (payload.azp && payload.azp!==clientId) ||
    createHash('sha256').update(email).digest('hex')!==allowed)throw Error('Denied')
 return email
}
export async function verifyOwner(credential,nonce,clientId){
 if(!clientId||!nonce||typeof credential!=='string')throw Error('Missing credentials')
 const {payload}=await jwtVerify(credential,googleKeys,{
  algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],
  audience:clientId,requiredClaims:['exp','sub','iat','nonce'],maxTokenAge:'10m'
 })
 return ownerAddress(payload,nonce,clientId)
}
