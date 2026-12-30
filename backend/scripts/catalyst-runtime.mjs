// AppSail web builds target the managed Node 24 runtime. Check before loading application code.
export function requirePatchedNode(version){
 const match=/^24\.(\d+)\.(\d+)$/.exec(version)
 if(!match||Number(match[1])<22||(Number(match[1])===22&&Number(match[2])<1)){
  throw Error('Use the patched AppSail Node 24 runtime (24.22.1 or later on 24.x).')
 }
}
