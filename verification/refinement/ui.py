"""Run the changed player-facing components in a disposable web tree with only public source/config."""
import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path
LOCALES={"en":"At or below target","zh-Hans":"小于或等于目标","ru":"Меньше или равно цели","tr":"Hedef veya altı","pt-BR":"Menor ou igual ao alvo"}
def run(repo,overlay,work):
    frontend=repo/"frontend";web=frontend/"apps/web"; out=work/"frontend/apps/web"
    work.mkdir()
    out.mkdir(parents=True)
    shutil.copytree(web/"src",out/"src")
    for f in ("vitest.config.ts","vitest.setup.ts","package.json","tsconfig.json","next-env.d.ts"):
        shutil.copyfile(web/f,out/f)
    shutil.copyfile(frontend/"tsconfig.base.json",work/"frontend/tsconfig.base.json")
    for a,b in [(out/"node_modules",web/"node_modules"),(work/"frontend/node_modules",frontend/"node_modules"),(work/"frontend/packages",frontend/"packages")]:
        a.symlink_to(b,target_is_directory=True)
    for path in (overlay/"frontend/apps/web/src").rglob("*"):
        if path.is_file():shutil.copyfile(path,out/"src"/path.relative_to(overlay/"frontend/apps/web/src"))
    slider=(out/"src/features/casino/modules/dice/dice-bar.tsx").read_text()
    bounds=[int(re.search(attr+r"=\{(\d+)\}",slider)[1]) for attr in ("min","max")]
    for lang,label in LOCALES.items():
        room=json.loads((out/"src/i18n/locales"/lang/"common.json").read_text())["casino"]["room"]
        assert room["selection"]["dice"]["rollUnder"]==label
        info=room["gameInfo"];d=info["dice"]
        assert [int(x) for x in re.findall(r"\d+",d["tagline"])]==[1,100,*bounds]
        assert len(d["bets"])==2
        assert all(b["multiplier"].startswith("100 / ") for b in d["bets"])
        assert d["bets"][0]["coverage"].startswith("1 ") and d["bets"][1]["coverage"].endswith(" 100")
        assert d["payoutNote"] and info["baccarat"]["tagline"]
    for name,cmd in [("typecheck",[web/"node_modules/.bin/tsc","--noEmit","--incremental","false"]),
                     ("rooms",[web/"node_modules/.bin/vitest","run","src/features/casino/room/audit-ledger.test.tsx","src/features/casino/modules/stages.test.tsx","src/features/casino/room/right-pane.test.tsx","src/app/(product)/casino/[slug]/pageClient.test.tsx"])]:
        with (work/(name+".log")).open("w") as log:
            subprocess.run(cmd,cwd=out,stdout=log,stderr=subprocess.STDOUT,check=True)
    print("PASS five locale catalogs, web typecheck and room suites")
if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    for n in ("repo","overlay","work"):ap.add_argument(n,type=Path)
    a=ap.parse_args();run(a.repo.resolve(),a.overlay.resolve(),a.work.resolve())
