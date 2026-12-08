# Base 主网资金性质增量复核件

目标是 Base 8453、池 1、部署提交 `579058d3fa8e615d71a6b6444996ed564ed4e5b1`。网页基准为 `88155f76445aef31a6bd6f9c2557068a245da5e0` 加本包的九份文件（含真实滑杆和提交参数测试，以及 Baccarat 文档）。本轮比较 17 份补入部署不可变量后的运行时代码与历史主网部署证据。单轮游戏计算、终态资金变动和 NFT 权益分别有独立的判定标准。

## 第五轮送审范围（2026-12-03）

本轮处理固定 Registry 对 Hub 的重新登记，以及 GameHub 对玩家限价的检查。R4 对已受理头寸的终态付款、退款及 void，以及 LP 通过实际 PF/XP 核销后的正常退出已给出限定签收。以下两项均从一条包含合法状态变化的轨迹核实。

| 公开入口 | 见证与通用性质 |
| --- | --- |
| Registry.setHubRegistered | 开启登记时，Hub 的现任治理必须与 Registry 相同，且 Hub 的待任治理须为零。下架不要求这两项。测试先下架并成功重登，再下架并让 Hub 发起治理交接；同一治理此时重登被拒。Hub 已交接而 Registry 尚未交接时也被拒。两侧最终由同一治理接任后重登成功。模型定理 pendingHubCannotRegister 覆盖任意非零待任治理。 |
| GameHub.placeBet | 报价上限从 uint16 玩家输入取得，零采用房间当前费率，大于 500 bps 按 500 处理，再与当前费率比较。成功受理同时快照实际费率和归一化的玩家上限。费率 300 bps 时 299 被拒，300 和 0 均成功；另核 501 归一为 500。admittedPrice 和 overPriceRefused 分别验证边界规则及真实模型开仓入口的拒绝。实际 Coin 合约测试覆盖费率变更、两个有效仓和一次拒绝后 Router 游标不动。 |

模型单独检查 params 编码长度上限 64 字节；游戏模块参数解释与任意种子结算仍由已签收的 F03 确定。上述两项的负对照各删除一个入口守卫，要求对应内核证明失败。

## 第四轮送审范围（2026-12-03）

第三轮的独立裁决已签收 F07 的 40 层实际槽位写入、更新序号和逐 NFT 权益。Dice、Baccarat 和八款游戏的 F03 分别沿用第一、二轮裁决。下文保留前轮依据；本次重送 F04、F06、F09。

| 新增的可观察行为 | 固定合约与模型的对照 |
| --- | --- |
| 同一 Hub 开两笔仓 | 修改退款期限只影响其后开仓。授权开作废窗口改变已有持仓的处置时钟；按 Hub 和 Bank 隔离，须有未记账结果。固定 GameHub 测试覆盖同一时刻的两个不同期限，以及窗前、窗中、窗后的请求。另核对排队和执行费率变更后旧注单仍用原快照。 |
| 原生找零回调 | 回调期间 Router 的持仓和 VRFHub 的请求已建立，GameHub 公开读数为 Held、请求号零、空随机数组。回调返回后公开 PendingVRF 及绑定号。Frames.seeBet/seeRequest、beforeRequestBinding 和真实接款合约按这两个时点读取。同一调用若拒收找零则留下可领余额。 |
| 协议费与推荐款核销 | Bank 的 PF、XP 和玩家债权各有自己的余额。Outflow.committed、postedFee 从成功的公开调用推出精确的代币账和负债变化，证明这次领取不写 LP 标题、树或持仓。核对准入、治理权限、领零、拒付、Bank 自收及普通收款。XP 按 payee 和 sourcePlayer 记入可领、锁定和留存份额，提前解锁受流水约束，留存按固定到期时间释放。 |
| 领取后提款 | 实码 Coin Toss 结算后 Bank 现金与协议费各为 100,000 个 USDC 最小单位。治理权两步交接后，旧治理被拒、新治理全额领取，现金和协议费一起归零。LP 同一张凭证随后成熟，全提 499,990.300000 USDC 并烧毁。Lean 使用同一组金额，并另核对欠款拒付回滚、XP 解锁与实际支付、Bank 自收产生的盈余。 |
| 运行期间角色与准入 | Bank、Hub 和 Registry 分地址保存现任、待接受治理及 sentinel，Bank 另存 guardian。按当时权限判断暂停与恢复、开窗及领费。当前门槛还包括 Bank 风险缓冲、最小下注、池及 Hub 授权、游戏禁用；已接投注保留自己的价格、期限及结算资格。 |

复跑以包内 verify.py 的新输出目录和 runtime_case.py 的独立离线 checkout 为准。公开轨迹采用固定八个已部署游戏与已知 Bank/Router/consumer 绑定，使用 USDC 的真实成功或拒付结果、外部模块的实际返回、同一调用的区块时钟与 gas 观察。模型的自然数对应 Solidity 类型内可表示、checked 算术成功的数值。证明粒度为本表列出的资金与控制流观察，依赖固定编译器、EVM 栈帧回滚和人工核对 Solidity 到模型的对应；新增合约、换码、全局时间上界和未来服务可用性另行验证。

## 玩家能够复算的下注

Dice 每轮点数为 1 至 100。目标为 t 时，小方覆盖 1 至 t，大方覆盖 t+1 至 100。赢的一轮毛返为本金乘 100 再除以该方的点数个数，向下取整。平台费从本单累计毛返中扣一次。五种语言的选择按钮和说明表均包括小方的等号。Baccarat 的四张初始牌按闲、庄、闲、庄取得。零起算的第 4 槽归闲，第 5 槽归庄。闲家停牌时庄仍取第 5 槽。和局只付押和。网页实测包含有费率和费率尚未读到的情况。封存包中保留源文件及相对于网页基准的补丁。

对任意 betId、种子 s 和轮号 i，取实际模块规定的每个哈希字。即使所有字彼此相关，每个字的余数仍属于下面的有限集合。验证对这个**更大的笛卡尔积**成立，代入真实 keccak 即得逐种子结论。无须假设哈希均匀、独立或无碰撞。计算的是合法下注成功返回的 `(payoutGross, refundAmount)`，以及 Hub 的净额公式。

| 模块 | 从完整哈希字到独立规则的对应 |
| --- | --- |
| Coin Toss | 一位 × 正反两方。实际相等分支付两倍本金。 |
| Dice | 所有 100 个点、99 个阈值及两方向，共 19,800 项。实际回报保留为有理系数，任何准入整数本金共用同一向下取整。 |
| Roulette | 位测试经 SMT 对全部 37 位掩码和所有落点验证。乘法掩码 popcount 由无进位列分解证明。比较实际解码函数和独立布点规则，包括 split 两种顺序。Bitmask 的 payload 直接返回；六种外围投注的 payload 不参加计算。ABI 为 kind 和 uint40 payload 两字。 |
| Keno | 核对所有 360,360 种有序余数，恰有 3,003 个不同五球集合。任意一至五球选择由两个已证的 popcount 得到 picked、matched。对全部 20 个合法表格位置与独立组合公式比较。 |
| Plinko | 三档风险及八层路径的全部 768 种组合。 |
| Slots | 三轴各八种符号，共 512 种。 |
| Sic Bo | 35 种有效投注与六面三骰的 216 种有序结果逐项比对。 |
| Baccarat | 每个位置验证全部 13 种秩到 10 种点数的等价类，再比较全部 1,000,000 个六点数组。按零点的四种秩加权覆盖 4,826,809 种六秩组合。三种胜方与三种投注对应到逐轮毛返。 |

`game_lift.py` 从固定 Git 对象读取真实 resolve 的前序、循环体、所有有界助手和尾部。余数之后的小整数在原生 C++ 中求值。本金保留为符号量，每轮返回毛返的分子、分母；不会把 uint256 本金缩短为机器字。逐轮的条件、下注方向及毛返走实际提取分支。编译器和独立计算器是这个有限决策过程的信任基。`preambles.py` 和 `residues.py` 核对合法 ABI 绑定、归约前的表达式以及停止条件的原文。随机字的位宽不需要枚举。对毛返执行一次整数除法即与 Solidity 的 Math.mulDiv 同义。正本金的准入和合约金额上界承接上一包。

取第 j 轮毛返 xj，k 为第一次触发止盈或止损的轮数，否则取全部轮数。Lean 的 `earlier` 排除每个更早正前缀，`thresholdOrEnd` 验证到 k 时达阈值或轮次用尽，`allSeeds` 给出前 k 轮各自取整后的总和及未用本金。结果对任何长度成立，包含部署的 1–25 轮。Hub 另从这个毛返扣除 floor(gross × 下注时的 houseEdgeBps / 10000)，退回未用本金。

## 跨合约调用怎样组成一段历史

归纳对象是成功提交的入口及嵌套帧撤回后的状态。在单个调用栈中间可以先写 Hub 终态，再由 Router、Bank、Vault 完成记账，最后 VRFHub 确认。中间观察和入口返回时的不变量须分开。完整外部环境包括真实部署版本的已登记 Hub/Bank/Router/Vault、按协议工作的已认证 wrapper，以及既有证据约定的 USDC 转账行为。治理新增任意代码后的行为需按新代码重新判定。

1. Router 签发单调不复用的 positionId。Hub 用该 ID 记录 player、Bank、参数和额度。VRFHub 验证 Router 返回的 ownerHub、Held、payer、bank 和该 Bank 的 consumer，拒绝已占用的 position 或 requestId；两张映射在同一交易写入。开仓余款、底层转账或后续外部调用回滚会撤销整笔新头寸。固定一段有限历史，可以先给其中将被创建的头寸命名；尚未出现者的经济状态为空。消费器和请求号组成复合键，不同消费器可以有相同的整型请求号。
2. 首次单字交付只从 Awaiting 进入 Received，保存完整 256 位种子并增加该 Bank 的未记账数。重复交付走早退。未交付至 Hub、已记录随机但记账子帧失败、整条回调失败三种结果分别投影成不同的已提交状态。手动 finalize 从 Received 读取同一请求和种子。retry 重走交付。缺失超时退款只从 Awaiting；void 先核时间、绑定与可供 gas，再实际尝试正常终结。该子帧成功时以正常结算结束。
3. `effects.py` 根据 solc AST 中的调用和源码位置生成三份写入序列。Hub 状态、Router 状态、Vault 释放锁、Bank 清 hold、VRF 状态以及相应的计数减一按实际顺序进入 Lean。`TerminalCalls.committed` 对任意入口金额、锁、计数及绑定检查提交投影；失败帧保留整个入口值。唯一记账次数是证明用计数，它在 Bank 已承认的 hold 关闭时增加。部署 Bank 的可领取金额由阶段 A 的三个终结分支接上。
4. `Bindings.mapsRefine` 连接 (Hub,id)、(Bank,id)、Router id 与 (consumer,requestId) 四张不同的表。`arbitraryTransactions` 对任意多次入口组合与嵌套提交/撤销归纳。初始所有行合法，目标以外的行保持；目标至多记账一次，首个种子保留，持仓终态、释放锁、公开计数随同一提交变化。VRF 计数的判据是该 Bank 的所有 Received 请求之和；`counterDelta` 给出逐步等式。普通其他入口只能对这些字段保持不动，或通过枚举出的入口变动。`writer-inventory.json` 留有六份项目合约的全部 AST 写入、局部存储别名、边界检查、修饰符及调用，供独立核对。
5. 这项证明的可信对应还包括 EVM CALL 帧回滚、部署库中的调用者校验、重入守卫和编译正确性。公开 getter 在嵌套帧内可能看到暂态。字节码上的历史身份来自封存运行时代码，任意长度归纳在已列出的源语义上完成。

## 40 层树及 NFT 损益

树用堆索引。路径从 1 起，左右步为 2i 和 2i+1，深度固定 40。物理节点含金额及更新序号，经济观察者按父有效金额与两子权重逐级计算权益。左右舍入规则是左取 floor，右得余数；右权重为零时其有效金额也为零。叶上原始数值未必等于持有人此刻可提款的金额。

1. 从零根起，追加到 nextNode，在该叶到根的路径逐个加本金；已烧毁编号也不会分给下一张 NFT。先前结算的边界在新叶左侧。每次准备和增减历史保留未用前沿，`Frontier.subsequentMint` 验证结算对后一叶路径的准备状态；`HeapTree.otherLeaf` 验证准备后向一个叶加减不会改变任何其他叶的可见现金。`flatUpExact` 对含序号的单槽写入得到相同树。
2. 提款只付给当前 NFT 所有人。按 24 小时期限及可用资本检查后，先 push，再向下取整计算比例。物理分支的资金充分性由同步路径和比例上限推出。`prepare` 在权重非零且金额发生变化时才更新该子序号；`pushNeutral` 对任意查询叶验证其前后权益相同。全额烧毁，部分提款更新期限。转让只变更 title，资金权重及期限承接原位。若接收合约在安全铸造期间转移 NFT，其经济效果是开仓完成后的一次 title 变更。
3. 正锁结算依据**开仓时的 cutoff 和最大损失 k**先选前缀或全体已用叶。前缀可承受 k 时两种符号都用该前缀，否则都选最后已用叶。亏损 ≤ k ≤ L；从根到所有已用叶的守恒及未用后缀为零由上批 `VaultTree.ownershipHistory`、`unusedSuffixHistory`、`prefixSelectsFundedCut` 和本批不变量共同支持。零锁只可能有利润或零差额。正根下旧预览对空前缀改选全域，并先后 materialize 两条路径；日志的 prepareFallback 加上结算保留这两次写入。零根利润单独进协议资本，零差额只释放锁。
4. 每个部分覆盖的右孩子，供应商用右孩子存储额减排除后缀的原始区间和。先 push 的边界保证该差恰好是独立计算的纳入资本。`partition`、`rawEqualsEconomic` 在所有节点给出等式，包含右余数、空分母及不充分扣减守卫。`Frontier.outside` 对任意在截止叶之后的已存叶证明执行前后有效权益完全相同。达到最后已用叶时，供应商跳过后缀查询；这一步的依据是未用后缀存储额均为零。
5. `Stamped.committedAmounts` 把含更新序号的真实写入规则投影到每个节点金额。`Ledger.fromEmpty` 对从空的 40 层树开始的存入、转移、部分/全额提款、锁定、结算和回滚列表归纳。物理端及经济端分别折叠，后一次使用前一次留下的树。所有人、期限、下一个 NFT 序号、锁额、零根协议利润及每叶可观察权益相符。`domainFunded` 从选域规则、最后已用叶持有根资本和锁额推导每笔分配所需的资金前提。成功记录的 epoch 是各实际 checked uint64 增量；溢出按整帧撤回处理。该经济结论涉及资产归属；经济投影以外的槽值、事件 gas、交易必达和第三方资产合约的未来升级不在此结论内。

## 复跑和复核

归档中 `overlay/` 是网页与玩家文档，`verification/` 是本批和引用的前批代码，`results/` 保留内核报告、提取的轮逻辑、编译器写入清单、四项负对照及网页报告。通过两套测试故意改错 Dice 边界、庄家的槽、终结时释放锁和 LP 排除后缀的取数。复跑直接执行如下命令，参数分别使用固定部署代码及库的 checkout、封存上一包、相同版本的编译产物、锁定 solc、Lean 4.19.0 和尚未存在的输出目录。

```sh
PYTHONDONTWRITEBYTECODE=1 python3 verification/refinement/verify.py \
  --release "$RELEASE" --predecessor "$PREVIOUS_PACKET" --artifacts "$COMPILED_OUT" \
  --solc "$SOLC" --lean "$LEAN" --work "$FRESH_RESULTS"
python3 verification/refinement/ui.py "$WEB_BASE_CHECKOUT" "$PACKET/overlay" "$FRESH_UI"
```

运行依赖 Python 3.11 以上、eth-hash、Z3、clang++ 和网页已有的 Node 依赖。结果中明确区分内核证明、对生产源码的抽取与人工审查、真实部署身份核对和网页专项回归。独立评审给出各项接受范围及两个主网开关的意见。


## 第二轮送审的变化

第一轮独立裁决保留 Baccarat 五语规则及 F03 八款游戏的源码层任意种子结算结论。第一轮报告的 SHA256SUMS 摘要为 `1387c3960858c56cd4a2d6fd1f5c466b07a83ad56569de778c30e5d6edeea457`。四项返工和 Dice 房间均以本包为新对象。

| 复核项 | 可复查的入口和区分用例 |
| --- | --- |
| Dice | 五语房间显示骰面 1–100、滑杆 2–98。对真实滑杆输入 1、99，验证得到的 2、98 经游戏提交编码再解码后两方向均正确。合约仍支持目标 1–99。 |
| F04 与 F09 | `EntryHistory.fullHistory` 从空仓、首个 Router id 和空的 consumer 请求表起步。下注从 pool 查 Bank，从 Hub 和 Bank 查 consumer，随机回执由存储的 (consumer, request) 反查 id。回调与子结算分别提交或撤回。公布的每 Bank 锁、未记账数和已建立的完整无重复键集随嵌套历史更新。`payeeAndAmount` 核对同一持仓应付的金额、收款人及现金或债务的单次增量。`StorageHistory.publicSlotsAndCash` 将四套实际键的投影同付款历史关联。`partialFrame` 另核对中间写入顺序。 |
| F06 与 F07 | `PositionTree.fromDeployment` 开仓保存当时最后叶、stake 和预留。终结只收 id、成本和内部时钟，由持仓重新选域。`Selectors.choosesSavedDomain` 将正锁提前返回和零锁预览接到同一前缀判据。`Unissued` 保持所有未发行子树为零。`VaultEntry.fromConstructor/currentEntitlement` 从全局序号 1、零根、零 NFT 开始，按数值 id 解 40 层路径，处理标准授权转让、铸造及接收帧撤回、提款、锁定和损益。`PoolHistory.paidAfterHistory` 将该历史的经济权益直接接到实际提款的净收与烧毁。`PoolHistory.readyUsesEveryHold/linkedLocks` 核对公开计数、Bank/Vault 两端的同一笔锁，以及读取、暂停与结算的边界。 |
| 独立判别输入 | 两叶结算前均为 10，旧持仓利润 8，正确为 18/10。若改用后存入叶的截止范围则为 14/14。`CutoffReceipt.t.sol` 使用发布源码 Bank/Vault、模拟支付代币及 Router 测具实跑 40 层。开仓时 A 先存 20 以满足 60% 风险缓冲，再追加 B 的 10，成熟后 A 取回 10。结算、转让两张给 B、实际提款后同时核对 B 增加 28、Vault 根与锁均归零。其余四个真实 Hub/Router 入口样本覆盖正常回调、退款、void 先试结算及暂停下 void/领取。 |

本包增加四项负对照，分别改错结算截止叶、存储顺序、首叶更新序号、公开未记账数。完整的 solc 存储布局在 `results/storage-layout.json`，入口参数、回滚分支及字段写入依据在 `source-bindings.json` 和 `writer-inventory.json`。内核检查对象为固定源码所抽取并逐项对应的状态和经济语义。CALL 的实际成功、失败、代币余额读数及时间、gas、算术检查是环境或源代码返回分支。关于开放的意见由原复核会话独立签发，主网开关由 Owner 决定。

单独复跑真实合约样本使用以下命令。目录必须是一个新目录，脚本只提取所需的公开合约和测试依赖。各日志保存在这个目录。

```sh
python3 verification/refinement/runtime_case.py "$RELEASE" "$SOLC" "$FORGE" "$FRESH_FOUNDRY"
```

## 第三轮复跑与裁决范围

固定部署源码、17 份运行时身份及网页覆盖文件沿用第二轮。Dice 五语的房间目标为 2–98，骰面为 1–100。Baccarat 的庄家补牌始终取索引 5。两项玩家说明及 F03 已获原会话独立接受。八款游戏的适用域为通过固定模块校验的参数和 1–25 轮，任意 256 位种子，包括提前停止及剩余本金退款。源码的轮金额解释、Keccak 输入坐标和个位取整继续由 game_lift.py、preambles.py 与 GameRounds.lean 核对。

| 复核项 | 从源码入口到内核结论 |
| --- | --- |
| F04 | Machine.place 从同一配置、Router 游标、wrapper 返回的请求号和资金准入建立持仓及三份地址记录。SourceSlots.bound 从 Router、Hub 与 consumer 各自记录重新读取并核对身份。SourceSlots.creation、validatedReceive、validatedLog、validatedTerminal 将独立槽写入接到公开状态。Settlement.closeChecked 根据开仓快照和保存的种子算出 gross、净赔付与本金退款，检查 Hub 预留、Router 的分配上限、Bank 成本和实际转账两端。Machine.exactReturn 给出成功终结的唯一新增付款记录、Bank、玩家及金额。正常、缺失退款和 void 均走同一结算账本。Claims.claimCloses、repeatZero 覆盖由第三人发起、款项归原玩家的债务核销。 |
| F09 | PublicExecution 将每次入金、提款与终结放入同一个逐 Bank 状态。Network.reads 从所有当前 Hold 计算 P、R，CashEntry.gate 读取同一 Bank 的锁、未记账计数、负债和外部代币余额。暂停可由三种角色发起，恢复只接受治理；暂停时仍可提款。Frames.run 包括接收 NFT 时的回调、开仓多付费用的退回与申领、按调用栈地址持锁、捕获子调用失败和祖先整帧撤回。 |
| F06 | 全局代币账本以币种及地址为键，允许任意初始余额及外部正常转账。CashEntry.exitReturns 从实有标题、合法比例、到期、可用权益和两端精确余额变化推出提款成功。surplusNotAClaim 核对提款人和 Vault 的净额。ERC721 转移、单项授权、全局授权和整张烧毁均在同一历史。 |
| F07 | HoldIdentity.sourceLock 由同一开户历史恢复 stake、cutoff 及最大亏损。HeapWrites 对应数值堆键、左右分支、守卫和递归返回后的父写。RangeScan.actualSuffix 对应实际右移和端点奇偶的后缀读取。PhysicalHistory.one、many、realize 将每步原始槽的金额及 epoch 接到 40 层经济观察；Owners.entireRootOwned 排除空叶及已烧毁 NFT 的权益。Frames.allHistories 将这条原始写入历史与相同执行中的锁、计数及至多一次付款连在一起。 |

证据解释采用固定 Solidity 源码和可信编译器。外部代币按核定的精确支付或原子拒付，外部模块、wrapper、交易时间与 gas 作为对应的返回或读数。Config.rule 和 maxPayout 在整段历史固定；用于部署的解释是前述 F03 验证过的模块。见证中的常数函数用于区分模型分支。源级核对包括 55 个方法的嵌套 AST、操作数及原文视图，逐字摘要和可读树均保留。源码到高层语义的对应含逐入口人工复核。时间、gas 的具体执行成本、外部服务可用性以及未来换码另行判断。

在全新目录运行前述 verify.py 可得到核验过的运行时代码、Lean 内核报告、model-witnesses.log、source-branches.json 及负对照。Witness.lean 直接调用送审的公共入口。实码另用 runtime_case.py 从固定提交提取并编译，覆盖正常、退款、void、跨 Bank 未记账栅栏、真实余额 100→73、旧截止叶 18/10，以及两张烧毁后新叶再结算。两次历史候选和两份历史裁决分别封存。
