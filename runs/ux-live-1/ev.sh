#!/bin/sh
# usage: ev.sh PORT 'js body returning value'
node -e 'const [p,e]=process.argv.slice(1);fetch(`http://127.0.0.1:${p}/eval`,{method:"POST",body:JSON.stringify({expr:e})}).then(r=>r.json()).then(j=>console.log(JSON.stringify(j.value ?? j,null,1)))' "$1" "$2"
