# Base 8453 玩家 USDC 应付款领取验证

2026-12-02 · 阶段 A 首项，实施方结果。对象是已部署的 Bank `claimPlayerPayable(address)`。从一笔已经存在且有足额现金支持的债权开始，覆盖成功支付、拒付回滚、恢复支付和无新增欠款时再次领取。[需求](../../docs/audit/mainnet-formal-verification-requirements.zh-CN.md) · [实施方案](../../docs/audit/mainnet-formal-verification-plan.zh-CN.md)

## 对象及结果

Infura 与 Alchemy 对同一 Base 主网 finalized 区块 **65,102,557** 返回相同代码，区块哈希为 `0x693b49577b30d8981117560fa0c69e40fda29422130985ded6084e0952f7716b`。Bank 地址为 `0x53b298116a6a4E73651E4625620D7386C3b01f7C`，完整 16,693 字节的 keccak256 为 `0x3983c8a2e88f9abcb28faae97d70df8418c479ec1ccb659a2e77db8f84a24b22`。两次读取均核对区块哈希和 finality。原部署记录的摘要与封存清单一致。

以部署提交 `579058d3fa8e615d71a6b6444996ed564ed4e5b1` 的 Bank 构建产物为依据，校验 39 个源码输入，以 solc 0.8.37 / Cancun / viaIR / optimizer 500 重新编译并导出存储布局。5 组不可变量共 21 个位置与主网资产、Vault 及精度逐字匹配。将这些位置归零后的产物与重新编译结果、受证 runtime 一致。测试装入原始主网完整字节，Foundry 和 Halmos 在 setUp 中重新断言其完整代码哈希。领取路径使用编译器导出的个人债权映射槽 34、总债权槽 33。

| Halmos 命题 | 观察到的结论 | 探索路径 / 正常完成 / 阻塞 |
| --- | --- | --- |
| `check_success` | 返回全部欠款。玩家 USDC 增加同额，Bank 现金与总债权分别减少同额，个人债权清零。 | 3 / 1 / 0 |
| `check_refusal` | 模拟代币返回 false 或主动 revert，分别观察到预期的 Bank 转账异常或代币异常。两者均完整保留现金和债权；解除拒付后可由另一指定地址触发原额领取。 | 5 / 2 / 0 |
| `check_repeat` | 第一次成功后无新增欠款，另一调用者再领返回零，现金及债权无第二次变化，即使代币此时拒绝转账。 | 4 / 1 / 0 |

三条检查均无反例或循环截断。另有 8 条路径在验证函数入口因非规范 ABI 地址或布尔编码返回空 revert，发生在业务调用前；它们计入探索路径。四个故意错误的后置条件（总额不减、款未到玩家、拒付清债、重复付款）各得到一个有效反例。另以 Foundry 从同一份主网代码运行 5 个具体见证，覆盖本人／第三方触发、两种拒付和重复领取。符号结果、具体见证、负对照分别记录。

## 前提与结论边界

- Halmos 对玩家地址、调用者、债权、总额、Bank 现金、玩家原余额作符号化。起始个人欠款大于零，总欠款覆盖该笔、Bank 现金覆盖总欠款，玩家原余额可容纳到账额。玩家与零地址、Bank、Vault 及固定的另一债权人不同。另一债权人持有剩余欠款；每步检查其欠款、Vault 的模型 USDC 余额及 Bank 重入锁。按 Halmos 的 EVM、存储映射哈希与求解器语义解释结果。
- 真实执行代码是 Bank。USDC 由独立的精确转账／拒付余额模型提供；前态直接按核对过的存储布局建立。这里验证单次外部领取及指定调用序列的转移关系。债权形成的完整可达性、全部玩家账本的归纳守恒、真实 USDC 代理全部行为、Vault 的树或锁、重入式代币、gas 不足及永久冻结后的最终付款，各有独立的验证义务。
- 结果由实施方产出，独立复核待办。首轮 Halmos 在进入符号执行前因宿主 Rich 14.3.4 与 Halmos 声明的依赖冲突退出。隔离安装 Rich 14.0.0 后重跑，保留首次失败日志。最终使用 Halmos 0.3.3、Python 3.12.4、Python z3-solver 4.12.6.0、外部 Z3 4.14.1 和 Foundry 1.8.5。

## 复跑

使用[证据索引](../../docs/release/evidence.md)中 2026-12-02 的封存包。解包后的 `project/` 已含核对过的公开运行时代码和测试。新建仓库外的工作目录，确保上级目录没有 `.env`，将 `project/` 复制到工作目录。将 `forge`、`halmos` 加入 PATH，提供上述版本的 Z3、solc 和相容的 Rich。若 solc 路径不同，可设置 `FOUNDRY_SOLC` 指向摘要相同的本地二进制。在工作目录中使用新的报告目录：

```sh
python3 /path/to/verification/player-payable/run.py "$PWD/project" "$PWD/reports" --solver /absolute/path/to/z3
```

要从头复核身份，可使用包中的两份 RPC 原始读数离线重建；也可用仓库的 `with-ops-rpc.sh`、`read_runtime.py` 依次经 Infura、Alchemy 读取新的 finalized 区块，第二次传入 `--peer` 指向第一次的结果。所有输入路径使用绝对路径。`prepare.py` 使用带 eth-hash Keccak 后端的 Python，并拒绝复用已有输出目录。

```sh
python /path/to/verification/player-payable/prepare.py \
  "$REPO" "$RELEASE_CHECKOUT" "$SOLC" "$INFURA_READING" "$ALCHEMY_READING" "$NEW_PROJECT"
```
