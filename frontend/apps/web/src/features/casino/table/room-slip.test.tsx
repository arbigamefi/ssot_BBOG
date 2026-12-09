import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { DomainBet } from "@ssot/ssot";

import type { CasinoAccess } from "../../../config/casino-access";
import en from "../../../i18n/locales/en/common.json";
import type { DiceBet } from "../dice/dice-rules";
import { useDiceSlip } from "../dice/dice-slip";
import type { GameRoom } from "../room/use-game-room";
import { RoomSlip } from "./room-slip";

type DiceRoom = GameRoom<DiceBet>;

/** The slip as the dice room renders it. */
function DiceSlip({
  room,
  ...props
}: Omit<React.ComponentProps<typeof RoomSlip>, "game" | "room"> & { room: DiceRoom }) {
  return <RoomSlip game={useDiceSlip(room)} room={room} {...props} />;
}

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

const requestWalletConnect = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/wallet-connect-events", () => ({ requestWalletConnect }));

function makeRoom(overrides: Partial<DiceRoom> = {}) {
  return {
    chainId: 84532,
    release: { contracts: { gameHub: "0x00000000000000000000000000000000000000aa" } },
    symbol: "USDC",
    decimals: 6,
    account: "0x5Ea1000000000000000000000000000000007C04",
    wrongNetwork: false,
    switchNetwork: vi.fn(),
    bet: { direction: "under", line: 50 },
    stake: "1.00",
    setStake: vi.fn(),
    perRound: 1_000_000n,
    rounds: 1,
    setRounds: vi.fn(),
    maxRounds: 25,
    houseEdgeBps: 200,
    fee: 55_830_000_000_000n,
    minStake: 10_000n,
    poolMaxStake: 4_050_000n,
    balance: 12_400_000n,
    availability: "ready",
    refresh: vi.fn(),
    placing: { status: "idle" },
    placeBet: vi.fn(),
    checkingTransaction: false,
    busy: false,
    phase: "idle",
    outcome: null,
    result: null,
    playAgain: vi.fn(),
    closeResult: vi.fn(),
    unbooked: [],
    ...overrides
  } as unknown as DiceRoom;
}

const placed = (overrides: Partial<DiceRoom> = {}) =>
  makeRoom({
    busy: true,
    placing: { status: "placed", betId: 7n },
    phase: "waiting",
    openBetId: 7n,
    openBet: {
      betId: 7n,
      stake: 1_000_000n,
      amountPerRoll: 1_000_000n,
      betCount: 1,
      houseEdgeBps: 200,
      placedAt: Math.floor(Date.now() / 1000)
    } as DomainBet,
    ...overrides
  });

function renderSlip(room: DiceRoom, access: CasinoAccess = "testnet") {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <DiceSlip
        room={room}
        access={access}
        chainName="Base Sepolia"
        houseEdgeRate="2%"
        holdReceipt={false}
        className=""
      />
    </NextIntlClientProvider>
  );
}

const slip = () => within(screen.getByRole("article"));

describe("DiceSlip", () => {
  afterEach(() => {
    cleanup();
    requestWalletConnect.mockClear();
  });

  it("quotes the bet and places it with the main button", () => {
    const room = makeRoom();
    renderSlip(room);
    expect(slip().getAllByText("Dice, win on 1–50")).toHaveLength(2);
    expect(slip().getAllByText("1.96 USDC").length).toBeGreaterThan(0);
    expect(slip().getByText("up to 0.000056 ETH")).toBeDefined();
    expect(slip().getByText("Balance 12.40 USDC.")).toBeDefined();
    const place = slip().getByRole("button", { name: /Place bet/ });
    expect(place.textContent).toBe("Place bet");
    fireEvent.click(place);
    expect(room.placeBet).toHaveBeenCalledTimes(1);
  });

  it("while Base takes only deposits, sends the player to the same game on the testnet", () => {
    renderSlip(makeRoom({ meta: { slug: "dice" }, poolMaxStake: 0n } as Partial<DiceRoom>), "lp");
    expect(slip().getByRole("link", { name: "Play on testnet" })).toHaveAttribute(
      "href",
      "https://sepolia.arbigamefi.com/casino/dice"
    );
    expect(slip().getByRole("button", { name: "Max" })).toBeDisabled();
  });

  it("quotes each win and the total stake for several rounds", () => {
    renderSlip(makeRoom({ rounds: 5 }));
    expect(slip().getByText("Total stake")).toBeDefined();
    expect(slip().getByText("5.00 USDC")).toBeDefined();
    expect(slip().getByLabelText("Stake per round")).toBeDefined();
    // A closed phone sheet says what the whole bet stakes.
    expect(slip().getByText("Total stake 5.00 USDC")).toBeDefined();
  });

  it("takes as many rounds as the game does", () => {
    const room = makeRoom();
    renderSlip(room);
    fireEvent.change(slip().getByLabelText("Rounds"), { target: { value: "26" } });
    expect(room.setRounds).not.toHaveBeenCalled();
    fireEvent.change(slip().getByLabelText("Rounds"), { target: { value: "25" } });
    expect(room.setRounds).toHaveBeenCalledWith(25);
  });

  it("asks a preview visitor to join Telegram and locks the slip", () => {
    renderSlip(makeRoom({ account: undefined }), "preview");
    expect(slip().getByText("Betting isn't open yet.")).toBeDefined();
    expect(slip().getByRole("link", { name: "Join on Telegram" }).getAttribute("href")).toBe(
      "https://t.me/arbigamefi"
    );
    expect(slip().getByLabelText("Stake").hasAttribute("disabled")).toBe(true);
    expect(slip().queryByText(/Connect a wallet/)).toBeNull();
  });

  it("connects a wallet first", () => {
    renderSlip(makeRoom({ account: undefined, balance: null }));
    fireEvent.click(slip().getByRole("button", { name: "Connect wallet" }));
    expect(requestWalletConnect).toHaveBeenCalledTimes(1);
  });

  it("switches a wallet on another network", () => {
    const room = makeRoom({ wrongNetwork: true });
    renderSlip(room);
    expect(slip().getByText("Your wallet is on another network.")).toBeDefined();
    fireEvent.click(slip().getByRole("button", { name: "Switch to Base Sepolia" }));
    expect(room.switchNetwork).toHaveBeenCalledTimes(1);
  });

  it("turns the main button into the fix when the stake is over the pool's limit", () => {
    const room = makeRoom({ perRound: 5_000_000n, poolMaxStake: 1_069_999n });
    renderSlip(room);
    expect(slip().getByText("Too high for the house pool.")).toBeDefined();
    expect(slip().getByText("At a 50% chance the most you can stake is 1.06 USDC.")).toBeDefined();
    fireEvent.click(slip().getByRole("button", { name: /Lower to 1\.06/ }));
    expect(room.setStake).toHaveBeenCalledWith("1.06");
  });

  it("raises a stake under a minimum off the quote's grid to one the pool accepts", () => {
    const room = makeRoom({ perRound: 100_000n, minStake: 123_456n });
    renderSlip(room);
    expect(slip().getByText("Bets start at 0.1235 USDC a round.")).toBeDefined();
    fireEvent.click(slip().getByRole("button", { name: /Raise to 0\.1235/ }));
    expect(room.setStake).toHaveBeenCalledWith("0.1235");
  });

  it("sets the stake from the chips, Max being the pool's limit or the balance", () => {
    const room = makeRoom();
    renderSlip(room);
    fireEvent.click(slip().getByRole("button", { name: "Max 4.05" }));
    expect(room.setStake).toHaveBeenLastCalledWith("4.05");
    fireEvent.click(slip().getByRole("button", { name: "Half" }));
    expect(room.setStake).toHaveBeenLastCalledWith("0.50");
    fireEvent.click(slip().getByRole("button", { name: "Double" }));
    expect(room.setStake).toHaveBeenLastCalledWith("2.00");
  });

  it("names each wallet step while signing and says it out loud", () => {
    renderSlip(
      makeRoom({
        busy: true,
        phase: "placing",
        placing: { status: "signing", stage: "approve" }
      })
    );
    const step = slip().getByRole("button", { name: /Approve USDC/ });
    expect(step.hasAttribute("disabled")).toBe(true);
    expect(step.textContent).toContain("In wallet, 1 of 2");
    expect(slip().getByLabelText("Stake").hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Confirm in your wallet.")).toBeDefined();
  });

  it("says why the last attempt failed", () => {
    renderSlip(
      makeRoom({
        placing: {
          status: "failed",
          error: { code: "USER_REJECTED", message: "", severity: "error" }
        }
      })
    );
    expect(slip().getByText("You cancelled in your wallet.")).toBeDefined();
    expect(slip().getByRole("button", { name: /Place bet/ })).toBeDefined();
  });

  it("prints the wait for randomness once the bet is placed", () => {
    renderSlip(placed());
    expect(slip().getByText("Bet 7")).toBeDefined();
    // The phone sheet's summary line says it too.
    expect(slip().getAllByText("Waiting for randomness")).toHaveLength(2);
    expect(screen.getByText("Bet placed. Waiting for randomness.")).toBeDefined();
  });

  it("offers the refund once the wait is over", () => {
    const room = placed({ phase: "refundable", refund: vi.fn() });
    renderSlip(room);
    expect(slip().getAllByText("No random number arrived")).toHaveLength(2);
    fireEvent.click(slip().getByRole("button", { name: "Refund 1.00 USDC" }));
    expect(room.refund).toHaveBeenCalledTimes(1);
  });

  it("offers to look for a bet whose number is not known yet", () => {
    const room = makeRoom({
      busy: true,
      phase: "placing",
      placing: { status: "mined", txHash: "0x01" },
      checkTransaction: vi.fn()
    });
    renderSlip(room);
    expect(slip().queryByRole("button", { name: /Place bet/ })).toBeNull();
    fireEvent.click(slip().getByRole("button", { name: "Check the transaction" }));
    expect(room.checkTransaction).toHaveBeenCalledTimes(1);
  });

  it("keeps a bet that cannot be booked yet in sight, with its page", () => {
    renderSlip(makeRoom({ unbooked: [9n] }));
    expect(slip().getByRole("link").getAttribute("href")).toBe("/portfolio/activity/9");
    expect(slip().getByRole("button", { name: /Place bet/ })).toBeDefined();
  });
});

describe("DiceReceipt", () => {
  afterEach(cleanup);

  const settled = makeRoom({
    busy: true,
    phase: "done",
    bet: { direction: "over", line: 5 },
    result: {
      kind: "settled",
      betId: 5n,
      requestId: 1782_0000_2627n,
      randomHash: "0xf1060000000000000000000000000000000000000000000000000000000e846",
      player: "0x5Ea1000000000000000000000000000000007C04",
      stake: 800_000n,
      settlement: {
        txHash: "0x897a0000000000000000000000000000000000000000000000000000000029cd",
        payoutGross: 842_105n,
        feeOnPayout: 16_842n,
        payoutNet: 825_263n,
        payment: { status: "transferred", amount: "825263" },
        refundAmount: 0n
      }
    } as never,
    outcome: {
      kind: "dice",
      direction: "over",
      target: 5,
      rolls: [{ value: 67, won: true }],
      payoutGross: 842_105n
    } as never
  });

  it("prints the settled bet exactly, with its proof and public page", () => {
    renderSlip(settled);
    const receipt = within(screen.getByRole("article", { name: "Receipt for bet 5" }));
    expect(receipt.getByText("Dice, win on 6–100")).toBeDefined();
    expect(receipt.getAllByText("Rolled 67.")).toHaveLength(2);
    expect(receipt.getAllByText("Paid to wallet")).toHaveLength(2);
    expect(receipt.getByText("House edge, 2%")).toBeDefined();
    expect(receipt.getByText("0.825263")).toBeDefined();
    expect(receipt.getByRole("link", { name: "On-chain proof" }).getAttribute("href")).toBe(
      "/casino/receipt/84532/5?hub=0x00000000000000000000000000000000000000aa"
    );
    expect(screen.getByText("Rolled 67. Net result +0.025263 USDC.")).toBeDefined();
  });

  it("shares your own receipt with you as the referrer", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const account = "0x5Ea1000000000000000000000000000000007C04";
    renderSlip({ ...settled, account } as never);
    const [button] = screen.getAllByRole("button", { name: "Share receipt" });
    fireEvent.click(button!);
    vi.unstubAllGlobals();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(/\/casino\/receipt\/84532\/5\?hub=0x0+aa&ref=0x5ea1/i)
    );
  });

  it("waits for the ball to stop before it prints", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DiceSlip
          room={settled}
          access="testnet"
          chainName="Base Sepolia"
          houseEdgeRate="2%"
          holdReceipt
          className=""
        />
      </NextIntlClientProvider>
    );
    expect(screen.queryByRole("article", { name: "Receipt for bet 5" })).toBeNull();
  });

  it("tears the receipt off for the next bet or a change", () => {
    renderSlip(settled);
    fireEvent.click(screen.getByRole("button", { name: "Bet again" }));
    expect(settled.playAgain).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Change bet" }));
    expect(settled.closeResult).toHaveBeenCalledTimes(1);
  });
});

describe("the phone sheet", () => {
  afterEach(cleanup);

  it("opens the full slip from its summary line", () => {
    renderSlip(makeRoom());
    const head = screen.getByRole("button", { name: "Dice, win on 1–50. Show the full slip" });
    expect(head.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(head);
    expect(
      screen
        .getByRole("button", { name: "Dice, win on 1–50. Show less" })
        .getAttribute("aria-expanded")
    ).toBe("true");
  });
});
