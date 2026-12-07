"""Run the fixed production Bank/Vault path in an offline, env-free Foundry checkout."""
import argparse
import os
from pathlib import Path
import shutil
import re
import posixpath
import subprocess
import tarfile
from ast_inputs import REV

def test(release, solc, forge, work):
    work.mkdir()
    base=work.resolve()
    needed=set()
    todo=["test/unit/BankNFTAccounting.t.sol","test/unit/GameHubRouter.t.sol","test/unit/VoidBet.t.sol","test/mocks/BlacklistToken.sol"]
    while todo:
        f=todo.pop()
        if f in needed:continue
        needed.add(f)
        raw=subprocess.check_output(["git","-C",release,"show",REV+":"+f]).decode()
        for imp in re.findall(r'import\s+[^;]*?["\']([^"\']+)["\']\s*;',raw):
            if imp.startswith("."):
                child=posixpath.normpath(posixpath.join(posixpath.dirname(f),imp))
                if not child.startswith("src/"):todo.append(child)
    with subprocess.Popen(["git","-C",release,"archive",REV,"src","foundry.toml",*sorted(needed)],stdout=subprocess.PIPE) as p:
        with tarfile.open(fileobj=p.stdout,mode="r|") as t:
            t.extractall(base,filter="data")
        assert p.wait()==0
    (base/"lib").symlink_to(release.resolve()/"lib",target_is_directory=True)
    shutil.copyfile(Path(__file__).with_name("CutoffReceipt.t.sol"),base/"test/unit/CutoffReceipt.t.sol")
    shutil.copyfile(Path(__file__).with_name("GateReceipt.t.sol"),base/"test/unit/GateReceipt.t.sol")
    shutil.copyfile(Path(__file__).with_name("GovernanceReceipt.t.sol"),base/"test/unit/GovernanceReceipt.t.sol")
    # Restrict compilation to source dependencies of the requested tests.
    env={k:os.environ[k] for k in ("HOME","PATH","TMPDIR","LANG") if k in os.environ}
    for label,path,selector in [
      ("governance","GovernanceReceipt.t.sol","test_(coinClaimAfterGovernanceHandoverAndLPExit|changeHookReadsHeldBeforeRequestBinding|registryChecksPendingGovernorBeforeReadmission|coinPlayerLimitUsesCurrentEdgeAndPreservesSnapshot|standingRegistrationDuringHandoverAndOldBetAfterDelisting)"),
      ("rewards","BankNFTAccounting.t.sol","test_(PFXPClaimsUseOwnBankLiabilitiesAndDoNotDebitTree|pauseStopsNewRiskAndDepositsButNoOutflow)"),
      ("gates","GateReceipt.t.sol","test_"),
      ("funds","CutoffReceipt.t.sol","test_savedCutoffSurvivesMintAndOwnerWithdrawal"),
      ("entries","GameHubRouter.t.sol","test_(placeFinalizeCasinoBetThroughSettlementRouter|refundCasinoBetThroughSettlementRouterAfterTimeout|refundDeadlineIsFixedAtAcceptanceAcrossGovernanceChanges)"),
      ("void","VoidBet.t.sol","test_(bookableResultSettlesInsideVoidBet|voidAndClaimWhilePaused|eligibilityClock|windowAuthorityAndPrecondition)")]:
        with (base/(label+".log")).open("w") as log:
            subprocess.run([forge,"test","--offline","--use",solc,"--match-path","test/unit/"+path,"--match-test",selector,"-vv"],cwd=base,env=env,stdout=log,stderr=subprocess.STDOUT,check=True)
        if "[PASS]" not in (base/(label+".log")).read_text():raise ValueError(label)
if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    for arg in ("release","solc","forge","work"):ap.add_argument(arg,type=Path)
    a=ap.parse_args();test(a.release,a.solc,a.forge,a.work)
