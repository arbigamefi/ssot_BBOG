import type { Meta, StoryObj } from "@storybook/react";
import { ReadOnlyBanner } from "../components/protocol/read-only-banner";

const meta: Meta<typeof ReadOnlyBanner> = {
  title: "System/ReadOnlyBanner",
  component: ReadOnlyBanner,
  tags: ["autodocs"]
};

export default meta;
type Story = StoryObj<typeof ReadOnlyBanner>;

export const Default: Story = {
  args: {
    title: "Bets and deposits are off right now",
    reason: "You can still look around."
  }
};
