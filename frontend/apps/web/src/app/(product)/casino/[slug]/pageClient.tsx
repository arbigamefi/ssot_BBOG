"use client";

import * as React from "react";
import dynamic from "next/dynamic";

import type { GameSlug } from "../../../../features/casino/games";
import { useRoomSetup, type RoomSetup } from "../../../../features/casino/room/use-room-setup";
import { GameMissingState } from "../../../../features/casino/table/game-closed";

// Each room loads with its own game only, so one game's table never weighs on another's page.
const ROOMS: Record<GameSlug, React.ComponentType<{ setup: RoomSetup }>> = {
  dice: dynamic(() =>
    import("../../../../features/casino/dice/dice-room").then((mod) => mod.DiceRoom)
  ),
  roulette: dynamic(() =>
    import("../../../../features/casino/roulette/roulette-room").then((mod) => mod.RouletteRoom)
  ),
  slots: dynamic(() =>
    import("../../../../features/casino/slots/slots-room").then((mod) => mod.SlotsRoom)
  ),
  keno: dynamic(() =>
    import("../../../../features/casino/keno/keno-room").then((mod) => mod.KenoRoom)
  ),
  plinko: dynamic(() =>
    import("../../../../features/casino/plinko/plinko-room").then((mod) => mod.PlinkoRoom)
  ),
  "coin-toss": dynamic(() =>
    import("../../../../features/casino/coin-toss/coin-room").then((mod) => mod.CoinRoom)
  ),
  baccarat: dynamic(() =>
    import("../../../../features/casino/baccarat/baccarat-room").then((mod) => mod.BaccaratRoom)
  ),
  "sic-bo": dynamic(() =>
    import("../../../../features/casino/sic-bo/sicbo-room").then((mod) => mod.SicBoRoom)
  )
};

export function GamePageClient({ slug }: { slug: GameSlug }) {
  const setup = useRoomSetup(slug);
  if (!setup) return <GameMissingState />;
  const Room = ROOMS[slug];
  return <Room setup={setup} />;
}
