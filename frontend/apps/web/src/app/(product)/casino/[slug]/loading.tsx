import { getRequestI18n } from "../../../../i18n/request";

/** While a game's code loads: the carbon its table will stand on, and what is happening. */
export default async function Loading() {
  const { messages } = await getRequestI18n();
  return (
    <div className="min-h-[80vh] bg-carbon font-text text-body text-paper">
      <p
        role="status"
        className="mx-auto box-content max-w-page px-gutter pt-12 text-lede text-on-carbon-muted"
      >
        {messages.casino.room.loading}
      </p>
    </div>
  );
}
