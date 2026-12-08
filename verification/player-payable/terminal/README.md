# 阶段 A · 玩家应付款从头寸终结到领取

目标是 Base 8453 的部署提交 `579058d3fa8e615d71a6b6444996ed564ed4e5b1`。本轮沿 Router 的公开入口实际开仓、终结，再调用 Bank 的 `claimPlayerPayable`。Bank、SettlementRouter 和 LiquidityVault 均执行主网部署的运行时代码。Bank 复用前一包在 finalized 区块 65,102,557 的双提供商读数，Router、Vault 从发布构件填回不可变量，与部署回执清单的完整 Keccak-256 核对。每次测试启动还检查三个地址的 `codehash`。[领取证明与身份记录](../README.md)

| 终结方式 | 玩家本次应收 | 玩家收款时的账务 |
| --- | --- | --- |
| 正常结算 | 净赔付加本次退款 | 精确到账时新增债权为零。代币返回 false 或回滚且余额未动时，个人欠款和总欠款各增加应收额。 |
| 退款 | 传入的实际退款额，范围从零到本金 | 即付和拒付沿用相同的入账规则。部分退款按部分金额入账。 |
| void | 原头寸本金 | 玩家现金即时增量为零，个人欠款和总欠款各增加一份本金，原锁释放。 |

每条主路径从零欠款开始，通过两个真实头寸的 void 分别建立玩家和另一人的旧债。再对第三个头寸检查 Router 状态、Bank 持仓、锁、Bank 与 Vault 的现金、Vault 树根、协议费和 XP。第一次终结后及领取后，分别重试结算、退款和 void，须收到标识原头寸与终态的 `BadPositionState`。随后验证领取遭拒时的回滚，解除拒付后由第三方代领，款只到玩家，再次领取返回零。另一条序列先清旧债，再形成新债并领取，最后由第三方触发另一玩家领取，总账归零。

以 USDC 举例，实际见证中一笔本金 1、毛赔付 0.55、净赔付 0.50、退款 0.30 的头寸，玩家立即收到 0.80，已有欠款维持原额。另一笔净赔付 2.20、退款 0.30、协议费 0.0007、XP 0.0009 的结算遭拒付，个人及总欠款各增加 2.50。具体见证还核对了 `PlayerPayableCreated` 的次数、头寸号、收款人和金额，以及恢复领取的 `PlayerPayablePaid`。直接付款和拒付零额均没有创建债权事件。

## 验证结果

10 项正向 Halmos 命题通过，每项都有正常执行路径，阻塞路径和循环截断均为零。20 个 Foundry 具体见证通过。另从部署版本运行 9 个既有回归见证，涵盖 230 USDC 拒付后领取、暂停时兑付、终态确认失败、托管交割失败，以及代币返回失败却更改余额时的回滚。三个故意错误的命题分别获得有效反例：按毛额记债、部分退款按整笔本金记债、void 重放多记一份本金。以上计数仅属于本轮。

| 符号验证入口 | 已验证命题 |
| --- | --- |
| 真实 Router → Bank → Vault → Bank 领取 | 退款即付、返回 false、代币回滚三项。void 一项，代币是否接受付款分别探索。先清旧债再建新债并交错领取一项。结算含协议费及单项 XP 的受限场景一项。 |
| 真实 Router → Bank 调用记录器 | 一项。先实际开仓，再于 Bank 地址记录调用。对成功受理的结算，Router 恰好调用一次目标 Bank，并原样传递头寸号、毛额、净额、退款、协议费及 XP。后续三种重放均被拒绝。 |
| 授权 Router 身份 → 真实 Bank → Vault → Bank 领取 | 三项。以真实开仓为前提，分别对直接支付、返回 false、代币回滚验证一般结算的付现与债权金额、三种重复终结及领取。Bank 关闭持仓，重复调用返回带原头寸号的 `BetNotOpen`。 |

一般结算的金额结论由后两行组合给出。Router 的调用记录器与 Bank 的授权调用在相同的目标地址、发送者、头寸号和参数上相接。债权成立前若上游回滚，整个子交易的写入一并回滚。要求同一个 Halmos 调用覆盖一般结算的整条路径时，三种支付模式均出现求解超时。另一轮给 Router 的两次费用乘法加入可独立验算的整数余数引理，原始报告仍有未决查询。在引理版本留下的 12 个超时查询上，又单独排除了 6 个，另 6 个仍未决。两轮报告、超时查询以及引理输入均在 `attempts/` 或 `project/`，通过数只含上表所列命题。独立复核待办。

## 适用条件

- 开仓须实际获准。资金、Router 编号、Vault 树初值、治理及授权按测试初态建立，首笔 LP 入金走真实的 40 层 Vault。构造器用到的存储字段在测试启动时初始化。债权、头寸和树节点都经合约公开入口生成。
- 一棵树有一笔 LP 入金，起始资本为 `2**104` 个最小单位。受测一般头寸的本金为不小于 10,000 的 `uint96`，预留为三倍本金，风险准备金参数为 6000，头寸 edge 为 200 bps。普通结算的净额不超过毛额，退款不超过本金，毛额与退款之和不超过预留。退款含零额、部分和全额。一般结算组将协议费和 XP 设为零。另在本金 1 USDC、退款 0.1 USDC 的头寸上对净额、协议费、单项应计 XP 及代币是否拒付作符号验证，总分配受真实 Router 的上限约束。
- 玩家、另一债权人、触发领取者和授权 Hub 使用互异固定地址。前一个领取包另对任意合规玩家、调用者、个别债务、总债务和余额进行了独立的符号化。两包通过相同 Bank 代码和公开领取入口衔接，测试数分别列示。
- 代币模型维护独立的余额和 allowance，支持精确转账、按收款人返回 false 或回滚。注册表与 VRF consumer 的准入查询使用固定答复，Hub 以已获权身份调用 Router。真实 USDC 代理全部行为、gas 不足、VRF 通道的终结资格及时间窗、各游戏计算出的赔率与毛额、多 LP 前缀分摊和全局任意历史仍有各自的证明义务。
- 对总账的局部守恒可逐项复算。一次入账时个人和总额同增，领取成功同减，回滚和重复领取的净变动为零。部署源码中对个人欠款的三处写入均与总额的对应更新位于同一交易。本包提供指定交错下的字节码证据，任意有限历史的机器归纳证明仍待完成。[Bank 账本实现](../../../src/core/Bank.sol)

## 离线复跑

从证据包复制 `project/` 到上级目录均没有 `.env` 的新工作目录。工具版本为 Foundry 1.8.5、Solc 0.8.37、Halmos 0.3.3、Rich 14.0.0。将 `forge`、`halmos`、Z3 4.14.1 和 Yices 2.6.4 的可执行文件加入 PATH，并在 Python 3.12 环境安装 Bitwuzla 0.11.0。组合求解脚本只接受 UNSAT 作为查询已排除的证据，其他情形交给 Z3 判定。Foundry 配置中的绝对 solc 路径可用 `FOUNDRY_SOLC` 替换为同一摘要的本机二进制。运行器要求每条正向命题存在正常终止路径，拒绝空集合、求解超时、阻塞路径和循环截断。三个故意错误的断言各须获得有效反例。

如需从证据重建项目，执行 `prepare.py REPO RELEASE_CHECKOUT NEW_PROJECT`。前一包的清单须通过校验，发布 checkout 须锁定到上述提交并带有构建产物。准备工具使用带 Keccak 后端的 eth-hash。封存结果中的 `project/` 本身可单独复跑。

在隔离工作目录中执行。运行器会新建报告目录。

```sh
python /path/to/inputs/run.py "$PWD/project" "$PWD/new-reports" --z3 /absolute/path/to/z3
```

复核原发布版本的 9 个具体回归时，在仓库外使用部署提交的干净副本和锁定的库，运行以下命令。实际运行的 Foundry 输出在 `reports/release-regressions.log`，103 个发布源码、测试与配置文件的对应摘要在 `reports/release-source-hashes.json`。

```sh
forge test --offline --match-path 'test/unit/{BankNFTAccounting,VoidBet}.t.sol' \
  --match-test '^test_(knownResultPauseAndFailedPlayerTransferStillTerminalizeThenClaimOnce|ackFailureRollsBackRealBankCashCountersAndVaultTree|custodyFundingFailureRollsBackBothProfitAndLossWithoutPlayerDebt|inexactPlayerPaymentAndMutatingFalseReturnMustRollbackNotCreateDebt|fullAndPartialRefundRetireOriginalPrincipalExactlyOnce|voidAccountingIdentities|voidAndClaimWhilePaused|exactCountAndExclusivePaths|voidEvents)' -vv
```
