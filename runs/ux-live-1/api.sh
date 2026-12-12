#!/bin/sh
# usage: api.sh PORT PATH [JSON-BODY]  -> GET/POST /api/app/PATH with x-mira-app, prints JSON (trimmed)
node -e '
const [p,path,body]=process.argv.slice(1);
const expr=`const r=await fetch("/api/app/"+${JSON.stringify(path)},{method:${body?"\"POST\"":"\"GET\""},cache:"no-store",headers:{"x-mira-app":"1","content-type":"application/json"},${body?`body:${JSON.stringify(body)}`:""}});const t=await r.text();let j;try{j=JSON.parse(t)}catch{j=t.slice(0,500)};return {status:r.status,body:j}`;
fetch(`http://127.0.0.1:${p}/eval`,{method:"POST",body:JSON.stringify({expr})}).then(r=>r.json()).then(j=>console.log(JSON.stringify(j.value ?? j,null,1)))' "$1" "$2" "$3"
