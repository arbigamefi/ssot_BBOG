"""Extend the accepted B/C release runner with the D and integration suites."""
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

path = Path(__file__).resolve().parents[1] / "funds-tree/release_tests.py"
if sha256(path.read_bytes()).hexdigest() != "81952680122e2688dc939511f98c0cd02a2b2980d5939b909b0217e87d7f6d79":
    raise ValueError("B/C replay helper identity")
spec = spec_from_file_location("release_tests", path)
release_tests = module_from_spec(spec)
spec.loader.exec_module(release_tests)
release_tests.SUITES["unit"] += """
    CallbackDomainM4 GameHubE2E LaunchAuthority
    VRFFee VRFFeeCreditClaim VRFHubDirect VoidBet RouletteParams
""".split()
release_tests.SUITES["diff"] += """
    AuditModuleCensus DiffBaccarat DiffCoinToss DiffPlinko DiffRoulette
    DiffSicBo DiffSlots StatefulSystemDiff
""".split()
if __name__ == "__main__":
    release_tests.main()
