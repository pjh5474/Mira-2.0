import re
p="scripts/test-utility-shim.mjs"; t=open(p,encoding="utf8",newline="").read().replace("\r\n","\n")
bs=chr(92)
i=t.index("const Q = ")
j=t.index("const QBAD")
k=t.index(";", t.index("broken line", j))+1
new='const Q = "protocol | SIM-ALPHA | 2032-06-14'+bs+'nprotocol | SIM-BETA | 2032-06-25";'+"\n"+'const QBAD = Q + "'+bs+'nbroken line";'
t=t[:i]+new+t[k:]
open(p,"w",encoding="utf8",newline="").write(t)
