p="src/studio/api.ts"; t=open(p,encoding="utf8",newline="").read().replace("\r\n","\n")
a="      return json({ cases: items.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt) });"
assert t.count(a)==1
t=t.replace(a,"      // Only real cases are listed: internal ledgers (experiment envelopes, including entries indexed by earlier versions) are never shown or readable here.\n      return json({ cases: items.filter((x) => x && CASE_ID.test(String(x.id))).sort((a, b) => b.createdAt - a.createdAt) });")
open(p,"w",encoding="utf8",newline="").write(t)
