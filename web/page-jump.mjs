export function parsePage(value,total){
 if(!Number.isSafeInteger(total)||total<1||!/^\d+$/.test(value.trim()))return null
 const n=Number(value)
 return Number.isSafeInteger(n)&&n>=1&&n<=total?n:null
}

// Keep the draft independent of dynamic changes to the current reading position.
export function pageJump({button,form,input,cancel,error,invalid,go}){
 let page=1,total=0,available=false
 function clearError(){error.hidden=true;error.textContent='';input.removeAttribute('aria-invalid')}
 function showError(){
  const text=invalid(total)
  input.setAttribute('aria-invalid','true');error.hidden=false
  if(error.textContent!==text)error.textContent=text
 }
 // An error that is on the screen follows the page count and the language.
 function refresh(){
  if(error.hidden)return
  if(parsePage(input.value,total)===null)showError();else clearError()
 }
 function dismiss(restore=false){
  form.hidden=true;button.hidden=false;input.value='';clearError()
  if(restore&&!button.disabled)button.focus()
 }
 button.onclick=()=>{
  if(!available)return
  button.hidden=true;form.hidden=false;input.value=String(page)
  clearError();input.focus();input.select()
 }
 cancel.onclick=()=>dismiss(true)
 form.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismiss(true)}
  else if(e.key!=='F8')e.stopPropagation()
 }
 input.oninput=clearError
 form.onsubmit=e=>{
  e.preventDefault()
  if(!available)return
  const n=parsePage(input.value,total)
  if(n===null){
   showError();input.focus()
   return
  }
  dismiss(true);void go(n)
 }
 return {
  update(p,n,enabled=true){
   page=p;total=n;available=enabled&&Number.isSafeInteger(n)&&n>0
   button.disabled=!available
   if(!available)dismiss()
   else refresh()
  },
  refresh,
  reset(){dismiss()}
 }
}
