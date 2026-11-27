p="scripts/test-e1r.mjs"; t=open(p,encoding="utf8",newline="").read().replace("\r\n","\n")
t=t.replace('  assert.equal(bad({ ok: false }).pass, false);\n','  assert.equal(bad({ ok: false }).pass, true, "9/10 = 90% meets the threshold exactly");\n  assert.equal(acceptance(summarize([...good.slice(2), row({ ok: false }), row({ ok: false })])).pass, false, "8/10 = 80%");\n')
open(p,"w",encoding="utf8",newline="").write(t)
