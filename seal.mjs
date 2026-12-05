const encode = new TextEncoder();
const passwordIterations = 600000;
export const envelopeVersion = 1;
// Public, built-in access code: the book is protected by the password alone.
export const OPEN_ACCESS = 'LrIDgU31undNNBwOyA_DLKnawhpjuLVXz5QKZU2uPKo';
export const freshBytes = length => crypto.getRandomValues(new Uint8Array(length));

export function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function fromBase64url(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error('Invalid private link.');
  return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), x=>x.charCodeAt(0));
}
export async function deriveEditionKey(access, password, salt) {
  if (typeof access !== 'string' || access.length !== 43 || fromBase64url(access).length !== 32) throw new Error('Invalid private link.');
  if (fromBase64url(salt).length !== 16) throw new Error('Invalid edition salt.');
  const material = await crypto.subtle.importKey('raw',encode.encode(access+'\n'+password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:fromBase64url(salt),iterations:passwordIterations},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const settings = (iv, name) => ({name:'AES-GCM',iv,additionalData:encode.encode('ascolta/edition/1/'+name)});
export async function seal(key, name, plaintext) {
  const iv=freshBytes(12);
  const ciphertext=new Uint8Array(await crypto.subtle.encrypt(settings(iv,name),key,plaintext));
  const packageBytes=new Uint8Array(12+ciphertext.length);
  packageBytes.set(iv);packageBytes.set(ciphertext,12);
  return packageBytes;
}
export async function unseal(key, name, bytes) {
  if (bytes.byteLength<29) throw new Error('Invalid encrypted file.');
  return crypto.subtle.decrypt(settings(bytes.slice(0,12),name),key,bytes.slice(12));
}
